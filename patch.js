// Validation shared by publish and update. Size rule: description + code + css
// together must fit in MAX_PATCH_BYTES (UTF-8 bytes).
export const MAX_PATCH_BYTES = 10 * 1024;
export const KINDS = ["style", "script", "scriptMain", "net", "overlay"];

const enc = new TextEncoder();
export const byteLength = (s) => enc.encode(s || "").length;

export function normalizeOrigin(raw) {
  try {
    const u = new URL(String(raw));
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.origin;
  } catch {
    return null;
  }
}

// Returns { patch } or { error }.
export function validatePatch(input, { hubOrigin } = {}) {
  if (!input || typeof input !== "object") return { error: "Body must be a JSON object." };
  const origin = normalizeOrigin(input.origin);
  if (!origin) return { error: "origin must be an http(s) URL, like https://example.com." };
  if (hubOrigin && origin === hubOrigin) return { error: "Patches for the hub itself are not allowed." };
  if (!KINDS.includes(input.kind)) return { error: "kind must be one of: " + KINDS.join(", ") + "." };
  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (!description) return { error: "description is required." };
  if (description.length > 300) return { error: "description must be at most 300 characters." };
  const code = typeof input.code === "string" ? input.code : "";
  const css = typeof input.css === "string" ? input.css : "";
  if (input.kind === "style" ? !css.trim() : !code.trim()) {
    return { error: input.kind === "style" ? "css is required for style patches." : "code is required." };
  }
  const size = byteLength(description) + byteLength(code) + byteLength(css);
  if (size > MAX_PATCH_BYTES) {
    return { error: `Patch is ${size} bytes; the limit is ${MAX_PATCH_BYTES} bytes (description + code + css).`, size };
  }
  return { patch: { origin, kind: input.kind, description, code, css }, size };
}
