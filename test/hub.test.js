import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../server.js";

async function start() {
  const server = createServer({ dbFile: ":memory:", trustProxy: false });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const call = async (method, path, body, token) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  return { server, call };
}

const patch = { origin: "https://example.com/some/page", kind: "style", description: "Hide ads", css: ".ad{display:none}" };

test("publish, fetch, list by origin round-trips", async () => {
  const { server, call } = await start();
  try {
    const pub = await call("POST", "/api/patches", patch);
    assert.equal(pub.status, 201);
    assert.ok(pub.data.token);
    const got = await call("GET", "/api/patches/" + pub.data.id);
    assert.equal(got.data.origin, "https://example.com");
    assert.equal(got.data.css, patch.css);
    assert.equal(got.data.token, undefined);
    const list = await call("GET", "/api/patches?origin=https://example.com");
    assert.deepEqual(list.data.patches.map((p) => p.id), [pub.data.id]);
  } finally { server.close(); }
});

test("patches over 10 KB (UTF-8 bytes) and oversized bodies are refused", async () => {
  const { server, call } = await start();
  try {
    // 3,500 three-byte characters: under 10,240 chars, over 10,240 bytes.
    const big = await call("POST", "/api/patches", { ...patch, css: "€".repeat(3500) });
    assert.equal(big.status, 400);
    const huge = await call("POST", "/api/patches", JSON.stringify({ ...patch, css: "x".repeat(100_000) }));
    assert.equal(huge.status, 413);
    const fits = await call("POST", "/api/patches", { ...patch, css: "x".repeat(10 * 1024 - 8) });
    assert.equal(fits.status, 201);
  } finally { server.close(); }
});

test("only the publisher token can update or delete", async () => {
  const { server, call } = await start();
  try {
    const { data } = await call("POST", "/api/patches", patch);
    assert.equal((await call("PUT", "/api/patches/" + data.id, { ...patch, css: "body{}" }, "wrong")).status, 403);
    assert.equal((await call("DELETE", "/api/patches/" + data.id)).status, 403);
    assert.equal((await call("GET", "/api/patches/" + data.id)).data.css, patch.css);
    assert.equal((await call("PUT", "/api/patches/" + data.id, { ...patch, css: "body{}" }, data.token)).status, 200);
    assert.equal((await call("DELETE", "/api/patches/" + data.id, undefined, data.token)).status, 200);
    assert.equal((await call("GET", "/api/patches/" + data.id)).status, 404);
  } finally { server.close(); }
});
