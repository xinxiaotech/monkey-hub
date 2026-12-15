import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { openDb } from "./db.js";
import { validatePatch, normalizeOrigin, MAX_PATCH_BYTES } from "./patch.js";
import { homePage, listPage, detailPage, publishPage, notFoundPage } from "./pages.js";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const MAX_BODY_BYTES = 16 * 1024; // hard cap before JSON.parse; patches themselves cap at 10 KB
const PUBLISH_LIMIT = 10; // per IP per hour
const HOUR = 60 * 60 * 1000;

const STATIC = {
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/style.css": ["style.css", "text/css; charset=utf-8"],
};

const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
const newId = () => crypto.randomBytes(6).toString("base64url");
const newToken = () => crypto.randomBytes(24).toString("base64url");

function tokenMatches(given, hash) {
  if (!given) return false;
  const a = Buffer.from(sha256(given), "hex");
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Behind cloudhost's proxy the socket is the proxy. The proxy appends the real
// client address as the LAST X-Forwarded-For entry; earlier entries are client-supplied.
function clientIp(req, trustProxy) {
  if (trustProxy) {
    const xff = String(req.headers["x-forwarded-for"] || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (xff.length) return xff[xff.length - 1];
  }
  return req.socket.remoteAddress || "unknown";
}

function publicPatch(row, base) {
  return {
    id: row.id,
    origin: row.origin,
    kind: row.kind,
    description: row.description,
    code: row.code,
    css: row.css,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    installs: row.installs,
    url: base + "/p/" + row.id,
  };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        // Stop reading; the handler answers 413 and then closes the socket.
        req.pause();
        req.removeAllListeners("data");
        reject(Object.assign(new Error("Request body too large."), { status: 413 }));
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function readJson(req) {
  const text = await readBody(req);
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error("Body must be valid JSON."), { status: 400 });
  }
}

export function createServer({ dbFile = "data/hub.db", publicUrl = process.env.PUBLIC_URL, trustProxy = true } = {}) {
  const db = openDb(dbFile);
  const hubOrigin = publicUrl ? normalizeOrigin(publicUrl) : null;
  const publishLog = new Map(); // ip -> [timestamps]

  const q = {
    insert: db.prepare(
      "INSERT INTO patches (id, origin, kind, description, code, css, token_hash, created_at, updated_at) VALUES (@id, @origin, @kind, @description, @code, @css, @token_hash, @now, @now)"
    ),
    get: db.prepare("SELECT * FROM patches WHERE id = ?"),
    update: db.prepare(
      "UPDATE patches SET origin=@origin, kind=@kind, description=@description, code=@code, css=@css, updated_at=@now WHERE id=@id"
    ),
    del: db.prepare("DELETE FROM patches WHERE id = ?"),
    delReports: db.prepare("DELETE FROM reports WHERE patch_id = ?"),
    delInstalls: db.prepare("DELETE FROM installs WHERE patch_id = ?"),
    report: db.prepare("INSERT OR IGNORE INTO reports (patch_id, ip) VALUES (?, ?)"),
    bumpReports: db.prepare("UPDATE patches SET reports = reports + 1 WHERE id = ?"),
    install: db.prepare("INSERT OR IGNORE INTO installs (patch_id, ip) VALUES (?, ?)"),
    bumpInstalls: db.prepare("UPDATE patches SET installs = installs + 1 WHERE id = ?"),
  };
  const HIDDEN_AT = 3; // reports from distinct IPs before a patch drops out of listings

  function search({ origin, text, limit = 50 }) {
    const where = ["reports < " + HIDDEN_AT];
    const params = [];
    if (origin) { where.push("origin = ?"); params.push(origin); }
    if (text) { where.push("(origin LIKE ? OR description LIKE ?)"); params.push("%" + text + "%", "%" + text + "%"); }
    return db.prepare(`SELECT * FROM patches WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT ?`).all(...params, limit);
  }

  function allowPublish(ip) {
    const now = Date.now();
    const recent = (publishLog.get(ip) || []).filter((t) => now - t < HOUR);
    if (recent.length >= PUBLISH_LIMIT) { publishLog.set(ip, recent); return false; }
    recent.push(now);
    publishLog.set(ip, recent);
    return true;
  }

  const server = http.createServer(async (req, res) => {
    const base = publicUrl ? publicUrl.replace(/\/$/, "") :
      (req.headers["x-forwarded-proto"] || "http") + "://" + (req.headers.host || "localhost");
    const send = (status, body, type = "application/json; charset=utf-8", extra = {}) => {
      res.writeHead(status, { "Content-Type": type, ...SECURITY_HEADERS, ...extra });
      res.end(typeof body === "string" ? body : JSON.stringify(body));
    };
    const json = (status, body) => send(status, body, "application/json; charset=utf-8", { "Access-Control-Allow-Origin": "*" });
    const html = (status, body) => send(status, body, "text/html; charset=utf-8");

    try {
      const url = new URL(req.url, "http://x");
      const p = url.pathname;
      const m = p.match(/^\/api\/patches\/([A-Za-z0-9_-]{1,32})(\/(report|install))?$/);
      const ip = clientIp(req, trustProxy);
      const bearer = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");

      if (req.method === "GET" && p === "/health") return send(200, "ok", "text/plain");
      if (req.method === "GET" && STATIC[p]) {
        const [f, type] = STATIC[p];
        return send(200, fs.readFileSync(path.join(DIR, "public", f), "utf8"), type, { "Cache-Control": "public, max-age=300" });
      }
      if (req.method === "GET" && p === "/") {
        if (url.searchParams.has("q")) {
          res.writeHead(301, { Location: "/patches?q=" + encodeURIComponent(url.searchParams.get("q")) });
          return res.end();
        }
        return html(200, homePage({ recent: search({ limit: 6 }) }));
      }
      if (req.method === "GET" && p === "/patches") {
        const text = (url.searchParams.get("q") || "").trim().slice(0, 200);
        return html(200, listPage({ rows: search({ text }), query: text }));
      }
      if (req.method === "GET" && p === "/publish") return html(200, publishPage({ maxBytes: MAX_PATCH_BYTES }));
      const dm = p.match(/^\/p\/([A-Za-z0-9_-]{1,32})$/);
      if (req.method === "GET" && dm) {
        const row = q.get.get(dm[1]);
        if (!row) return html(404, notFoundPage());
        return html(200, detailPage({ row, hidden: row.reports >= HIDDEN_AT }));
      }

      if (req.method === "GET" && p === "/api/patches") {
        const origin = url.searchParams.get("origin");
        const rows = search({
          origin: origin ? normalizeOrigin(origin) || "-" : null,
          text: (url.searchParams.get("q") || "").trim().slice(0, 200),
        });
        return json(200, { patches: rows.map((r) => publicPatch(r, base)) });
      }
      if (req.method === "POST" && p === "/api/patches") {
        const input = await readJson(req);
        const v = validatePatch(input, { hubOrigin });
        if (v.error) return json(400, { error: v.error });
        if (!allowPublish(ip)) return json(429, { error: `At most ${PUBLISH_LIMIT} publishes per hour.` });
        const id = newId();
        const token = newToken();
        q.insert.run({ ...v.patch, id, token_hash: sha256(token), now: Date.now() });
        return json(201, { ...publicPatch(q.get.get(id), base), token });
      }
      if (m && !m[2]) {
        const row = q.get.get(m[1]);
        if (!row) return json(404, { error: "No such patch." });
        if (req.method === "GET") return json(200, publicPatch(row, base));
        if (req.method === "PUT" || req.method === "DELETE") {
          if (!tokenMatches(bearer, row.token_hash)) return json(403, { error: "Wrong or missing token." });
          if (req.method === "DELETE") {
            db.transaction(() => { q.del.run(row.id); q.delReports.run(row.id); q.delInstalls.run(row.id); })();
            return json(200, { deleted: row.id });
          }
          const v = validatePatch(await readJson(req), { hubOrigin });
          if (v.error) return json(400, { error: v.error });
          q.update.run({ ...v.patch, id: row.id, now: Date.now() });
          return json(200, publicPatch(q.get.get(row.id), base));
        }
      }
      if (m && m[2] && req.method === "POST") {
        const row = q.get.get(m[1]);
        if (!row) return json(404, { error: "No such patch." });
        if (m[3] === "report") {
          if (q.report.run(row.id, ip).changes) q.bumpReports.run(row.id);
        } else if (q.install.run(row.id, ip).changes) {
          q.bumpInstalls.run(row.id);
        }
        return json(200, { ok: true });
      }
      if (p.startsWith("/api/")) return json(404, { error: "Not found." });
      return html(404, notFoundPage());
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      if (res.headersSent) return;
      if (status === 413) {
        res.writeHead(413, { "Content-Type": "application/json; charset=utf-8", Connection: "close", ...SECURITY_HEADERS });
        res.end(JSON.stringify({ error: e.message }), () => req.destroy());
        return;
      }
      json(status, { error: status === 500 ? "Server error." : e.message });
    }
  });
  server.on("close", () => db.close());
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8787;
  createServer({ dbFile: process.env.DB_FILE || path.join(DIR, "data", "hub.db") }).listen(port, () => {
    console.log("monkey-hub listening on :" + port);
  });
}
