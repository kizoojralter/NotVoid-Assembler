// NotVoid Assembly Bay link previews.
//
//   GET  /s?b=…&c=…&n=…&l=…   A page with link-preview tags for that build; people are sent on to the site.
//   GET  /i?b=…&c=…&n=…&l=…   The build's result image, as uploaded by the site (404 until then).
//   POST /up?b=…&c=…&n=…&l=…  The site uploads the result image it drew (JPEG, 1200 × 675).
//
// Images are stored in KV under a hash of the share id and build fields, kept for a year, and never overwritten.
import { calculate, fmt } from "../../js/stats.js";
import { TEXT, fill } from "../../js/i18n.js";

const CARD_W = 1200, CARD_H = 675;
const MAX_BYTES = 600 * 1024;
const KEEP_SECONDS = 365 * 24 * 3600;
const SLOTS = ["body", "head", "wing", "generator"];

/** The build fields as they appear in shared links, in a fixed form. */
function fields(url) {
  const q = url.searchParams;
  const lang = TEXT[q.get("l")] ? q.get("l") : "en";
  return {
    b: (q.get("b") || "").slice(0, 120),
    c: (q.get("c") || "").slice(0, 60),
    n: (q.get("n") || "").slice(0, 24),
    l: lang,
    // A random id the site adds to each share, so an image belongs to one share and no one else's link.
    k: /^[a-z0-9]{8,16}$/.test(q.get("k") || "") ? q.get("k") : "",
  };
}

/** The site link that opens the same build. */
function siteLink(env, f) {
  let h = "b=" + f.b + "&c=" + f.c;
  if (f.n) h += "&n=" + encodeURIComponent(f.n);
  return env.SITE + "#" + h;
}

async function keyOf(f) {
  const bytes = new TextEncoder().encode([f.k, f.b, f.c, f.n, f.l].join("\n"));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return "card:v1:" + [...digest].map((x) => x.toString(16).padStart(2, "0")).join("");
}

let partsCache = null;
async function parts(env) {
  if (partsCache && Date.now() - partsCache.at < 10 * 60 * 1000) return partsCache.data;
  const res = await fetch(env.SITE + "data/parts.json", { cf: { cacheTtl: 600, cacheEverything: true } });
  if (!res.ok) return partsCache?.data || null;
  partsCache = { at: Date.now(), data: await res.json() };
  return partsCache.data;
}

/** Ship name and a one-line summary (parts and two key stats) for the preview text. */
async function summary(env, f) {
  const t = TEXT[f.l];
  const title = (f.n || t.defaultName) + " · NotVoid " + t.titleRest;
  const data = await parts(env);
  if (!data) return { title, description: t.lead };
  const byId = Object.fromEntries(data.parts.map((p) => [p.id, p]));
  const ids = f.b.split(",");
  const build = {};
  SLOTS.forEach((s, i) => { if (byId[ids[i]]?.cat === s) build[s] = byId[ids[i]]; });
  if (!build.body || !build.head || !build.wing || !build.generator) return { title, description: t.lead };
  const stats = calculate(build, data.flight);
  const v = (k) => { const n = fmt(stats[k], f.l); return t.units[k] ? fill(t.units[k], n) : n; };
  const names = ["head", "body", "wing", "generator"].map((s) => build[s].name[f.l]).join(" + ");
  return { title, description: `${names} · ${t.stats.hp} ${v("hp")} · ${t.stats.speed} ${v("speed")}` };
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function sharePage(env, url, f) {
  const { title, description } = await summary(env, f);
  const target = siteLink(env, f);
  const image = url.origin + "/i" + url.search;
  const html = `<!doctype html>
<html lang="${f.l}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="NotVoid">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url.href)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="${CARD_W}">
<meta property="og:image:height" content="${CARD_H}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<link rel="canonical" href="${esc(url.href)}">
<script>location.replace(${JSON.stringify(target).replace(/</g, "\\u003c")});</script>
</head><body style="background:#0a161b;color:#d8e2e6;font-family:system-ui,sans-serif">
<p><a href="${esc(target)}" style="color:#7ac4c8">${esc(title)}</a></p>
</body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" } });
}

async function image(env, f) {
  if (!f.k) return new Response("Not found", { status: 404 });
  const body = await env.CARDS.get(await keyOf(f), "arrayBuffer");
  if (!body) return new Response("Not found", { status: 404, headers: { "cache-control": "public, max-age=30" } });
  return new Response(body, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } });
}

/** Width and height of a baseline or progressive JPEG, or null if the bytes aren't one. */
function jpegSize(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { h: (bytes[i + 5] << 8) | bytes[i + 6], w: (bytes[i + 7] << 8) | bytes[i + 8] };
    }
    i += 2 + len;
  }
  return null;
}

function cors(env, req) {
  const origin = req.headers.get("origin") || "";
  const allowed = env.ALLOWED_ORIGINS.split(",").map((s) => s.trim());
  if (!allowed.includes(origin)) return null;
  return { "access-control-allow-origin": origin, "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type", "access-control-max-age": "86400", vary: "origin" };
}

async function upload(env, req, f) {
  const headers = cors(env, req);
  if (!headers) return new Response("Forbidden", { status: 403 });
  if (!f.k || !/^[a-z0-9-]+(,[a-z0-9-]+){3}$/.test(f.b)) return new Response("Bad build", { status: 400, headers });
  const length = Number(req.headers.get("content-length") || 0);
  if (length > MAX_BYTES) return new Response("Too large", { status: 413, headers });
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > MAX_BYTES) return new Response("Too large", { status: 413, headers });
  const size = jpegSize(bytes);
  if (!size || size.w !== CARD_W || size.h !== CARD_H) return new Response("Expected a 1200x675 JPEG", { status: 415, headers });
  const key = await keyOf(f);
  // First upload wins: the same build link always shows the same picture.
  const existing = await env.CARDS.get(key, "stream");
  if (existing) { await existing.cancel(); return new Response("Exists", { status: 200, headers }); }
  await env.CARDS.put(key, bytes, { expirationTtl: KEEP_SECONDS });
  return new Response("Stored", { status: 201, headers });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const f = fields(url);
    try {
      if (url.pathname === "/s" && req.method === "GET") return await sharePage(env, url, f);
      if (url.pathname === "/i" && req.method === "GET") return await image(env, f);
      if (url.pathname === "/up" && req.method === "OPTIONS") {
        const headers = cors(env, req);
        return new Response(null, { status: headers ? 204 : 403, headers: headers || {} });
      }
      if (url.pathname === "/up" && req.method === "POST") {
        if (Number(req.headers.get("content-length") || 0) > MAX_BYTES) return new Response("Too large", { status: 413 });
        return await upload(env, req, f);
      }
      if (url.pathname === "/") return Response.redirect(env.SITE, 302);
      return new Response("Not found", { status: 404 });
    } catch (e) {
      return new Response("Error", { status: 500 });
    }
  },
};
