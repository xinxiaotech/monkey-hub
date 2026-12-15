// Server-rendered HTML. Every user-supplied value goes through esc().
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const REPO = "https://github.com/xinxiaotech/monkey";
const KIND_LABEL = { style: "CSS", script: "Script", scriptMain: "Script (CSP-safe)", net: "Network", overlay: "Overlay" };

function layout(title, body, { wide = false } = {}) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Monkey</title>
<link rel="stylesheet" href="/style.css">
<script src="/app.js" defer></script>
</head>
<body>
<header class="top">
  <a class="brand" href="/">🐒 Monkey</a>
  <nav><a href="/patches">Patches</a><a href="/#install">Install</a><a href="${REPO}">GitHub</a><a href="/publish" class="btn small">Publish</a></nav>
</header>
<main${wide ? ' class="wide"' : ""}>${body}</main>
<footer>Monkey is open source (MIT): <a href="${REPO}">extension</a> · <a href="https://github.com/xinxiaotech/monkey-hub">this site</a>. Patches are written by anyone and run code on the sites they target. Read a patch before you install it.</footer>
</body>
</html>`;
}

const host = (origin) => origin.replace(/^https?:\/\//, "");
const ago = (t) => {
  const s = Math.max(1, Math.round((Date.now() - t) / 1000));
  for (const [n, u] of [[86400, "d"], [3600, "h"], [60, "m"]]) if (s >= n) return Math.floor(s / n) + u + " ago";
  return s + "s ago";
};

const card = (r) => `
      <a class="card" href="/p/${esc(r.id)}">
        <div class="card-top"><span class="origin">${esc(host(r.origin))}</span><span class="kind">${esc(KIND_LABEL[r.kind] || r.kind)}</span></div>
        <div class="desc">${esc(r.description)}</div>
        <div class="meta">${ago(r.created_at)} · ${r.installs} install${r.installs === 1 ? "" : "s"}</div>
      </a>`;

export function listPage({ rows, query }) {
  const items = rows.length
    ? rows.map(card).join("")
    : `<p class="empty">${query ? "No patches match that search." : "No patches yet. Be the first to publish one."}</p>`;
  return layout("Patches", `
    <h1>Patches</h1>
    <p class="lede">Made with Monkey by people fixing the sites they use: CSS and scripts that rewrite a site. Install one in a click, or publish your own (up to 10 KB).</p>
    <form class="search" action="/patches" method="get">
      <input type="search" name="q" value="${esc(query)}" placeholder="Search by site or description, e.g. github.com">
      <button class="btn">Search</button>
    </form>
    <div class="cards">${items}</div>`);
}

export function detailPage({ row, hidden }) {
  const body = row.kind === "style" ? row.css : row.code;
  return layout(row.description, `
    ${hidden ? '<p class="warn">This patch was reported by several people and is hidden from listings.</p>' : ""}
    <p class="crumbs"><a href="/patches?q=${encodeURIComponent(host(row.origin))}">${esc(host(row.origin))}</a></p>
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
  return layout("Not found", '<h1>Not found</h1><p><a href="/patches">Back to all patches</a></p>');
}

export function homePage({ recent }) {
  const latest = recent.length
    ? `<div class="cards">${recent.map(card).join("")}</div><p><a href="/patches">See all patches →</a></p>`
    : `<p class="empty">No shared patches yet. Make one and click Publish in the side panel.</p>`;
  return layout("Rewrite any website with an AI agent", `
  <section class="hero">
    <p class="eyebrow">Open-source Chrome extension</p>
    <h1 class="display">Rewrite any website<br>with an AI agent.</h1>
    <p class="lede big">Tell Monkey what you want changed. Hide the clutter, add the missing button, rebuild a page around how you work. The agent reads the live page, writes a patch, checks it worked, and Monkey reapplies it every time you come back.</p>
    <div class="actions">
      <a class="btn primary" href="#install">Install Monkey</a>
      <a class="btn" href="/patches">Browse shared patches</a>
      <a class="btn" href="${REPO}">View source</a>
    </div>
    <div class="chat" aria-hidden="true">
      <div class="bubble you">On news.ycombinator.com, hide job posts and show comment counts in orange.</div>
      <div class="bubble agent"><span class="tool">inspect_dom</span> <span class="tool">save_patch · style</span> <span class="tool">verify_patch ✓</span> <span class="tool">screenshot</span><br>Done. Job posts are hidden and comment counts are orange. This applies on every visit.</div>
    </div>
  </section>

  <section>
    <h2>How it works</h2>
    <ol class="steps">
      <li><strong>Ask in the side panel.</strong> Open Monkey on any site and say what you want, in plain words.</li>
      <li><strong>The agent works on the real page.</strong> It reads the DOM and network traffic, tries a change, takes a screenshot to see the result, and fixes what's off.</li>
      <li><strong>The patch sticks.</strong> It is saved for that site and applied before the page shows, so you never see the old version.</li>
    </ol>
  </section>

  <section class="grid">
    <div><h3>Four kinds of patch</h3><p>CSS for looks, scripts for new behaviour (including on strict sites like GitHub and x.com), network hooks to change the site's API calls, and full-page overlays that replace the UI entirely.</p></div>
    <div><h3>Bring your own model</h3><p>Paste an Anthropic API key, or run the local companion to use Claude Code, Codex, Cursor or pi (Anthropic, OpenAI, Google, OpenRouter and more) on the plan you already pay for.</p></div>
    <div><h3>Control Chrome from any agent</h3><p>Monkey is also an MCP server: Claude Code, Cursor, Codex and other clients get 26 tools to drive your real browser and save patches.</p></div>
    <div><h3>Share what you made</h3><p>Click Publish on a patch to share it here. Others install it in one click, after reading the code in a review page inside the extension.</p></div>
  </section>

  <section id="install">
    <h2>Install</h2>
    <p class="lede">Monkey isn't in the Chrome Web Store yet. It takes a minute to load from source:</p>
    <ol class="steps">
      <li>Download the code: <a href="${REPO}/archive/refs/heads/main.zip">monkey-main.zip</a> (and unzip it), or <code>git clone ${REPO}.git</code></li>
      <li>Open <code>chrome://extensions</code>, turn on <strong>Developer mode</strong>, click <strong>Load unpacked</strong> and pick the folder.</li>
      <li>On the Monkey card, turn on <strong>Allow User Scripts</strong>. Scripts on strict sites need it.</li>
      <li>Open Monkey's <strong>Options</strong> and add an Anthropic API key, or set up the <a href="${REPO}/tree/main/companion">local companion</a>.</li>
      <li>Go to any site, click the Monkey icon, and ask.</li>
    </ol>
  </section>

  <section>
    <h2>Latest shared patches</h2>
    ${latest}
  </section>`, { wide: true });
}
