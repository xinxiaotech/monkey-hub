// Hub page behaviour. The Monkey extension's content script marks <html data-monkey-hub="1">
// and handles clicks on [data-monkey-install]; it opens its own install page to confirm.
const $ = (id) => document.getElementById(id);
const bytes = (s) => new TextEncoder().encode(s).length;

async function api(method, path, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const r = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Request failed (" + r.status + ")");
  return data;
}

const install = $("install");
if (install) {
  setTimeout(() => {
    if (document.documentElement.dataset.monkeyHub !== "1") {
      $("install-note").textContent = "Install the Monkey extension (and reload) to install in one click, or use Copy JSON.";
    }
  }, 600);
  install.addEventListener("click", () => {
    if (document.documentElement.dataset.monkeyHub === "1") $("install-note").textContent = "Review and confirm in the Monkey tab that opened.";
  });
}

const copy = $("copy-json");
if (copy) copy.addEventListener("click", async () => {
  const p = await api("GET", "/api/patches/" + copy.dataset.id);
  const out = { origin: p.origin, kind: p.kind, description: p.description };
  if (p.code) out.code = p.code;
  if (p.css) out.css = p.css;
  await navigator.clipboard.writeText(JSON.stringify(out, null, 2));
  copy.textContent = "Copied";
});

const report = $("report");
if (report) report.addEventListener("click", async () => {
  await api("POST", "/api/patches/" + report.dataset.id + "/report");
  $("report-note").textContent = "Thanks, reported.";
  report.disabled = true;
});

const del = $("delete-form");
if (del) del.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await api("DELETE", "/api/patches/" + del.dataset.id, null, del.token.value.trim());
    location.href = "/patches";
  } catch (err) {
    $("delete-note").textContent = err.message;
  }
});

const pub = $("publish-form");
if (pub) {
  const max = Number(pub.dataset.max);
  const update = () => {
    const n = bytes(pub.description.value) + bytes(pub.body.value);
    $("size").textContent = n + " / " + max + " bytes";
    $("size").classList.toggle("over", n > max);
  };
  pub.addEventListener("input", update);
  update();
  pub.addEventListener("submit", async (e) => {
    e.preventDefault();
    $("publish-error").textContent = "";
    const kind = pub.kind.value;
    const body = { origin: pub.origin.value.trim(), kind, description: pub.description.value.trim() };
    body[kind === "style" ? "css" : "code"] = pub.body.value;
    try {
      const r = await api("POST", "/api/patches", body);
      pub.hidden = true;
      $("published").hidden = false;
      $("pub-link").href = r.url;
      $("pub-link").textContent = r.url;
      $("pub-token").textContent = r.token;
    } catch (err) {
      $("publish-error").textContent = err.message;
    }
  });
}
