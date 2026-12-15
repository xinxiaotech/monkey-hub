// Server-rendered HTML. Every user-supplied value goes through esc().
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const KIND_LABEL = { style: "CSS", script: "Script", scriptMain: "Script (CSP-safe)", net: "Network", overlay: "Overlay" };

function layout(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Monkey Patches</title>
<link rel="stylesheet" href="/style.css">
<script src="/app.js" defer></script>
</head>
<body>
<header class="top">
  <a class="brand" href="/">🐒 Monkey Patches</a>
  <nav><a href="/">Browse</a><a href="/publish" class="btn small">Publish</a></nav>
</header>
<main>${body}</main>
<footer>Patches are written by anyone and run code on the sites they target. Read a patch before you install it.</footer>
</body>
</html>`;
}

const host = (origin) => origin.replace(/^https?:\/\//, "");
const ago = (t) => {
  const s = Math.max(1, Math.round((Date.now() - t) / 1000));
  for (const [n, u] of [[86400, "d"], [3600, "h"], [60, "m"]]) if (s >= n) return Math.floor(s / n) + u + " ago";
  return s + "s ago";
};

export function listPage({ rows, query }) {
  const items = rows.length
    ? rows.map((r) => `
      <a class="card" href="/p/${esc(r.id)}">
        <div class="card-top"><span class="origin">${esc(host(r.origin))}</span><span class="kind">${esc(KIND_LABEL[r.kind] || r.kind)}</span></div>
        <div class="desc">${esc(r.description)}</div>
        <div class="meta">${ago(r.created_at)} · ${r.installs} install${r.installs === 1 ? "" : "s"}</div>
      </a>`).join("")
    : `<p class="empty">${query ? "No patches match that search." : "No patches yet. Be the first to publish one."}</p>`;
  return layout("Browse", `
    <h1>Share how you fixed the web</h1>
    <p class="lede">Patches made with the Monkey extension: CSS and scripts that rewrite a site. Install one in a click, or publish your own (up to 10 KB).</p>
    <form class="search" action="/" method="get">
      <input type="search" name="q" value="${esc(query)}" placeholder="Search by site or description, e.g. github.com">
      <button class="btn">Search</button>
    </form>
    <div class="cards">${items}</div>`);
}

export function detailPage({ row, hidden }) {
  const body = row.kind === "style" ? row.css : row.code;
  return layout(row.description, `
    ${hidden ? '<p class="warn">This patch was reported by several people and is hidden from listings.</p>' : ""}
    <p class="crumbs"><a href="/?q=${encodeURIComponent(host(row.origin))}">${esc(host(row.origin))}</a></p>
    <h1>${esc(row.description)}</h1>
    <p class="meta">${esc(KIND_LABEL[row.kind] || row.kind)} patch for <strong>${esc(row.origin)}</strong> · published ${ago(row.created_at)} · ${row.installs} install${row.installs === 1 ? "" : "s"}</p>
    <div class="actions">
      <button class="btn primary" id="install" data-monkey-install="${esc(row.id)}">Install in Monkey</button>
      <button class="btn" id="copy-json" data-id="${esc(row.id)}">Copy JSON</button>
      <span id="install-note" class="note"></span>
    </div>
    <pre class="code"><code>${esc(body)}</code></pre>
    <details class="manage">
      <summary>Report or delete</summary>
      <p><button class="btn small" id="report" data-id="${esc(row.id)}">Report this patch</button> <span id="report-note" class="note"></span></p>
      <form id="delete-form" data-id="${esc(row.id)}">
        <label>Publisher token <input name="token" type="password" autocomplete="off" required></label>
        <button class="btn small danger">Delete</button> <span id="delete-note" class="note"></span>
      </form>
    </details>`);
}

export function publishPage({ maxBytes }) {
  return layout("Publish", `
    <h1>Publish a patch</h1>
    <p class="lede">The easiest way is the <strong>Publish</strong> button on a patch in the Monkey side panel. You can also paste one here. Description, code and CSS together must fit in ${Math.round(maxBytes / 1024)} KB. Everything you publish is public.</p>
    <form id="publish-form" class="publish" data-max="${maxBytes}">
      <label>Site <input name="origin" placeholder="https://example.com" required></label>
      <label>Kind
        <select name="kind">
          <option value="style">CSS (style)</option>
          <option value="scriptMain">Script, CSP-safe (scriptMain)</option>
          <option value="script">Script (script)</option>
          <option value="net">Network (net)</option>
          <option value="overlay">Overlay (overlay)</option>
        </select>
      </label>
      <label>Description <input name="description" maxlength="300" placeholder="Hide the trending sidebar" required></label>
      <label>Code or CSS <textarea name="body" rows="14" spellcheck="false" required></textarea></label>
      <div class="row"><span id="size" class="note"></span><button class="btn primary">Publish</button></div>
      <p id="publish-error" class="error"></p>
    </form>
    <div id="published" class="published" hidden>
      <h2>Published</h2>
      <p>Link: <a id="pub-link"></a></p>
      <p>Your token, to update or delete this patch later. It is shown once; save it now:</p>
      <pre class="code"><code id="pub-token"></code></pre>
    </div>`);
}

export function notFoundPage() {
  return layout("Not found", '<h1>Not found</h1><p><a href="/">Back to all patches</a></p>');
}
