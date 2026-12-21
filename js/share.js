// Share card (PNG) and the share actions: device share sheet, X, KakaoTalk, link copy, image download.
import { CONFIG } from "./config.js";
import { fmt } from "./stats.js";
import { fill } from "./i18n.js";

const W = 1200, H = 675;

function svgToImage(svg) {
  const clone = svg.cloneNode(true);
  const vb = clone.getAttribute("viewBox").split(" ").map(Number);
  const scale = Math.min(620 / vb[2], 560 / vb[3]);
  clone.setAttribute("width", Math.round(vb[2] * scale * 2));
  clone.setAttribute("height", Math.round(vb[3] * scale * 2));
  const xml = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml" }));
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve({ img, w: vb[2] * scale, h: vb[3] * scale }); };
    img.onerror = reject;
    img.src = url;
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function wrapText(ctx, text, maxWidth) {
  // Break between words; a word too long for one line breaks between characters.
  const words = text.split(/(\s+)/).flatMap((w) => (ctx.measureText(w).width > maxWidth ? [...w] : [w]));
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line + w;
    if (ctx.measureText(test).width > maxWidth && line.trim()) { lines.push(line.trim()); line = w.trimStart(); }
    else line = test;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

/** Draws the share card for the current build and returns a canvas. */
export async function renderCard({ svg, name, build, stats, lang, t, colors, url }) {
  await document.fonts.ready;
  const c = document.createElement("canvas");
  c.width = W * 2;
  c.height = H * 2;
  const ctx = c.getContext("2d");
  ctx.scale(2, 2);
  // Background: deep space with the bay's metre grid.
  const bg = ctx.createRadialGradient(360, 330, 40, 360, 330, 620);
  bg.addColorStop(0, "#173039");
  bg.addColorStop(1, "#0a161b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(138,183,199,0.07)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= 720; x += 24) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += 24) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(720, y + 0.5); ctx.stroke(); }
  // Ship
  const { img, w, h } = await svgToImage(svg);
  ctx.drawImage(img, 360 - w / 2, 337 - h / 2, w, h);
  // Panel
  ctx.fillStyle = "#0f2128";
  ctx.fillRect(720, 0, W - 720, H);
  ctx.fillStyle = colors.primary;
  ctx.fillRect(720, 0, 6, H);
  ctx.fillStyle = colors.secondary;
  ctx.fillRect(726, 0, 3, H);
  const font = getComputedStyle(document.documentElement).getPropertyValue("--font").trim() || "system-ui, sans-serif";
  const x0 = 770;
  ctx.textBaseline = "alphabetic";
  // The game's title logo, then the rest of the site name.
  const logo = await loadImage("logo.svg").catch(() => null);
  ctx.font = `600 20px ${font}`;
  if (logo) {
    const lh = 30, lw = (logo.naturalWidth / logo.naturalHeight) * lh;
    ctx.drawImage(logo, x0, 40, lw, lh);
    ctx.fillStyle = "#8ea3ab";
    ctx.fillText(t.titleRest, x0 + lw + 10, 66);
  } else {
    ctx.fillStyle = "#8ea3ab";
    ctx.fillText("NotVoid " + t.titleRest, x0, 64);
  }
  ctx.fillStyle = "#eef4f6";
  ctx.font = `800 44px ${font}`;
  let y = 124;
  for (const line of wrapText(ctx, name, W - x0 - 50).slice(0, 2)) { ctx.fillText(line, x0, y); y += 52; }
  // Parts
  y += 6;
  ctx.font = `500 19px ${font}`;
  const labelW = Math.max(118, ...Object.values(t.slots).map((l) => ctx.measureText(l).width + 24));
  for (const cat of ["body", "head", "wing", "generator"]) {
    const p = build[cat];
    if (!p) continue;
    ctx.fillStyle = "#6f8790";
    ctx.fillText(t.slots[cat], x0, y);
    ctx.fillStyle = "#d8e2e6";
    ctx.fillText(p.name[lang], x0 + labelW, y);
    y += 31;
  }
  // Key stats
  const keys = ["hp", "speed", "turn", "energy"];
  const top = H - 190;
  ctx.strokeStyle = "rgba(138,183,199,0.18)";
  ctx.beginPath(); ctx.moveTo(x0, top - 30); ctx.lineTo(W - 50, top - 30); ctx.stroke();
  keys.forEach((k, i) => {
    const cx = x0 + (i % 2) * 190, cy = top + Math.floor(i / 2) * 78;
    ctx.fillStyle = "#6f8790";
    ctx.font = `500 16px ${font}`;
    ctx.fillText(t.stats[k], cx, cy);
    ctx.fillStyle = "#eef4f6";
    ctx.font = `700 30px ${font}`;
    const v = fmt(stats[k], lang);
    ctx.fillText(t.units[k] ? fill(t.units[k], v) : v, cx, cy + 36);
  });
  if (url) {
    ctx.fillStyle = "#56707a";
    ctx.font = `400 14px ${font}`;
    ctx.fillText(url.replace(/^https?:\/\//, "").replace(/#.*$/, ""), x0, H - 26);
  }
  return c;
}

const toBlob = (canvas) => new Promise((r) => canvas.toBlob(r, "image/png"));
const fileName = (name) => (name.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "NotVoid ship") + ".png";

export async function downloadCard(canvas, name) {
  const blob = await toBlob(canvas);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName(name);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** The system share sheet with the card image (phones show KakaoTalk, X, etc. there). Returns false if unsupported. */
export async function shareDevice(canvas, { name, text, url }) {
  if (!navigator.share) return false;
  const blob = await toBlob(canvas);
  const file = new File([blob], fileName(name), { type: "image/png" });
  const data = { title: name, text: `${text}\n${url}` };
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ ...data, files: [file] });
    else await navigator.share({ ...data, url });
  } catch (e) {
    if (e.name !== "AbortError") return false;
  }
  return true;
}

/** Sites opened with a prefilled post (official share / intent URLs). */
const enc = encodeURIComponent;
export const SHARE_SITES = [
  { id: "x", name: "X", bg: "#000000", ink: "#ffffff",
    url: ({ text, url }) => `https://x.com/intent/tweet?text=${enc(text)}&url=${enc(url)}&hashtags=NotVoid` },
  { id: "threads", name: "Threads", bg: "#000000", ink: "#ffffff",
    url: ({ text, url }) => `https://www.threads.com/intent/post?text=${enc(text)}&url=${enc(url)}` },
  { id: "bluesky", name: "Bluesky", bg: "#1185FE", ink: "#ffffff",
    url: ({ text, url }) => `https://bsky.app/intent/compose?text=${enc(text + " " + url)}` },
  { id: "facebook", name: "Facebook", bg: "#0866FF", ink: "#ffffff",
    url: ({ url }) => `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
  { id: "reddit", name: "Reddit", bg: "#FF4500", ink: "#ffffff",
    url: ({ title, url }) => `https://www.reddit.com/submit?url=${enc(url)}&title=${enc(title)}` },
  { id: "line", name: "LINE", bg: "#06C755", ink: "#ffffff",
    url: ({ url }) => `https://social-plugins.line.me/lineit/share?url=${enc(url)}` },
  { id: "telegram", name: "Telegram", bg: "#26A5E4", ink: "#ffffff",
    url: ({ text, url }) => `https://t.me/share/url?url=${enc(url)}&text=${enc(text)}` },
];

/** Copies the card image to the clipboard (for pasting into Discord and other chats). */
export async function copyImage(canvas) {
  try {
    if (!navigator.clipboard || !window.ClipboardItem) return false;
    await navigator.clipboard.write([new ClipboardItem({ "image/png": toBlob(canvas) })]);
    return true;
  } catch {
    return false;
  }
}

let kakaoReady = null;
function loadKakao() {
  if (kakaoReady) return kakaoReady;
  kakaoReady = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js";
    s.crossOrigin = "anonymous";
    s.onload = () => {
      try { if (!window.Kakao.isInitialized()) window.Kakao.init(CONFIG.kakaoJsKey); resolve(window.Kakao); }
      catch (e) { reject(e); }
    };
    s.onerror = reject;
    document.head.appendChild(s);
  });
  return kakaoReady;
}

/** KakaoTalk share via the Kakao SDK when a JavaScript key is configured; returns false otherwise. */
export async function shareKakao({ title, description, url, buttonTitle }) {
  if (!CONFIG.kakaoJsKey) return false;
  try {
    const Kakao = await loadKakao();
    const base = CONFIG.siteUrl || location.href.replace(/[#?].*$/, "").replace(/[^/]*$/, "");
    Kakao.Share.sendDefault({
      objectType: "feed",
      content: { title, description, imageUrl: base + "og.png", link: { mobileWebUrl: url, webUrl: url } },
      buttons: [{ title: buttonTitle, link: { mobileWebUrl: url, webUrl: url } }],
    });
    return true;
  } catch (e) {
    console.warn("Kakao share failed", e);
    return false;
  }
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}
