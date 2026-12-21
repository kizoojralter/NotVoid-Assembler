// Share card (PNG) and the share actions: device share sheet, X, KakaoTalk, link copy, image download.
import { CONFIG } from "./config.js";
import { fmt } from "./stats.js";
import { fill } from "./i18n.js";

const W = 1200, H = 675;

function svgToImage(svg, boxW, boxH) {
  const clone = svg.cloneNode(true);
  const vb = clone.getAttribute("viewBox").split(" ").map(Number);
  const scale = Math.min(boxW / vb[2], boxH / vb[3]);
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

// Card palette: the site's bay colours.
const C = {
  ink: "#eef4f6", text: "#d8e2e6", muted: "#7d939b", faint: "#4f666f",
  rule: "rgba(138,183,199,0.22)", rowFill: "rgba(20,44,53,0.72)", rowEdge: "rgba(138,183,199,0.16)",
  bar: "rgba(138,183,199,0.14)", accent: "#7ac4c8",
};

function fitFont(ctx, text, weight, max, min, width, font) {
  let size = max;
  ctx.font = `${weight} ${size}px ${font}`;
  while (size > min && ctx.measureText(text).width > width) { size -= 2; ctx.font = `${weight} ${size}px ${font}`; }
  return size;
}

function ellipsize(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + "…").width > width) s = s.slice(0, -1);
  return s + "…";
}

/** Section header bar with a small label, as in an assembly screen. */
function sectionBar(ctx, x, y, w, label, font) {
  ctx.fillStyle = "rgba(138,183,199,0.13)";
  ctx.fillRect(x, y, w, 18);
  ctx.fillStyle = C.accent;
  ctx.fillRect(x, y, 3, 18);
  ctx.fillStyle = C.muted;
  ctx.font = `600 11.5px ${font}`;
  ctx.fillText(label, x + 11, y + 13.5);
}

/** Draws the share card for the current build and returns a canvas. */
export async function renderCard({ svg, partIcons, name, build, stats, lang, t, url }) {
  await document.fonts.ready;
  const c = document.createElement("canvas");
  c.width = W * 2;
  c.height = H * 2;
  const ctx = c.getContext("2d");
  ctx.scale(2, 2);
  const font = getComputedStyle(document.documentElement).getPropertyValue("--font").trim() || "system-ui, sans-serif";
  ctx.textBaseline = "alphabetic";

  // Background: one dark bay, lit behind the ship, with the metre grid and edge ticks.
  ctx.fillStyle = "#0a161b";
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(790, 300, 30, 790, 300, 560);
  glow.addColorStop(0, "#1d3a45");
  glow.addColorStop(1, "rgba(10,22,27,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(138,183,199,0.05)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 24) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += 24) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke(); }
  ctx.strokeStyle = "rgba(138,183,199,0.25)";
  for (let y = 60; y < H - 40; y += 12) { ctx.beginPath(); ctx.moveTo(12, y + 0.5); ctx.lineTo(y % 60 ? 16 : 22, y + 0.5); ctx.stroke(); }
  for (let y = 60; y < H - 40; y += 12) { ctx.beginPath(); ctx.moveTo(W - 12, y + 0.5); ctx.lineTo(W - (y % 60 ? 16 : 22), y + 0.5); ctx.stroke(); }

  // Ship, large, right of centre.
  const { img, w, h } = await svgToImage(svg, 620, 450);
  ctx.drawImage(img, 790 - w / 2, 255 - h / 2, w, h);

  // Header: the game's title logo, the site name, then the ship's name in large type.
  const X = 40, LW = 380;
  const logo = await loadImage("logo.svg").catch(() => null);
  let y = 36;
  if (logo) {
    const lh = 44, lw = (logo.naturalWidth / logo.naturalHeight) * lh;
    ctx.drawImage(logo, X - 4, y, lw, lh);
    ctx.fillStyle = C.muted;
    ctx.font = `600 20px ${font}`;
    ctx.fillText(t.titleRest, X - 4 + lw + 10, y + 38);
  } else {
    ctx.fillStyle = C.ink;
    ctx.font = `800 34px ${font}`;
    ctx.fillText("NotVoid " + t.titleRest, X, y + 36);
  }
  y += 64;
  ctx.fillStyle = C.accent;
  ctx.fillRect(X, y, 28, 2);
  ctx.fillStyle = C.rule;
  ctx.fillRect(X + 32, y, LW - 32, 1);
  y += 14;
  ctx.fillStyle = C.ink;
  const size = fitFont(ctx, name, 800, 50, 34, LW, font);
  const lines = wrapText(ctx, name, LW).slice(0, 2);
  y += size;
  for (const line of lines) { ctx.fillText(line, X, y); y += size * 1.16; }
  y += 10;

  // Assembly list: frame (body, head, wing) and inner (generator), each row with its part drawn small.
  const rowH = 50, gap = 4;
  const groups = [[t.cardFrame, ["head", "body", "wing"]], [t.cardInner, ["generator"]]];
  for (const [label, cats] of groups) {
    sectionBar(ctx, X, y, LW, label, font);
    y += 18 + gap + 2;
    for (const cat of cats) {
      const p = build[cat];
      ctx.fillStyle = C.rowFill;
      ctx.fillRect(X, y, LW, rowH);
      ctx.strokeStyle = C.rowEdge;
      ctx.strokeRect(X + 0.5, y + 0.5, LW - 1, rowH - 1);
      const icon = partIcons?.[cat];
      if (icon) {
        const im = await svgToImage(icon, 56, 40);
        ctx.drawImage(im.img, X + 34 - im.w / 2, y + rowH / 2 - im.h / 2, im.w, im.h);
      }
      ctx.fillStyle = C.rule;
      ctx.fillRect(X + 70, y + 9, 1, rowH - 18);
      ctx.fillStyle = C.muted;
      ctx.font = `500 11.5px ${font}`;
      ctx.fillText(t.slots[cat], X + 84, y + 19);
      ctx.fillStyle = C.ink;
      ctx.font = `600 19px ${font}`;
      ctx.fillText(ellipsize(ctx, p ? p.name[lang] : "-", LW - 100), X + 84, y + 41);
      y += rowH + gap;
    }
    y += 10;
  }

  // Two small spec panels, bottom right: hull and mobility, energy and mass.
  const PW = 252, RH = 21, PG = 12;
  const panels = [
    [t.cardHull, ["hp", "physical", "elemental", "speed", "turn"]],
    [t.cardEnergy, ["energy", "recharge", ["mass", "capacity"], ["equipment", "equipmentCap"]]],
  ];
  const PH = 30 + Math.max(...panels.map(([, r]) => r.length)) * (RH + 3) + 7;
  const PY = H - 36 - PH;
  panels.forEach(([title, rows], i) => {
    const PX = W - 36 - (panels.length - i) * PW - (panels.length - 1 - i) * PG;
    ctx.fillStyle = "rgba(10,22,27,0.84)";
    ctx.fillRect(PX, PY, PW, PH);
    ctx.strokeStyle = C.rowEdge;
    ctx.strokeRect(PX + 0.5, PY + 0.5, PW - 1, PH - 1);
    ctx.fillStyle = C.accent;
    ctx.fillRect(PX + 12, PY + 12, 5, 5);
    ctx.fillStyle = C.muted;
    ctx.font = `600 11px ${font}`;
    ctx.fillText(title, PX + 23, PY + 18);
    let ry = PY + 29;
    for (const r of rows) {
      const [k, cap] = Array.isArray(r) ? r : [r];
      ctx.fillStyle = C.rowFill;
      ctx.fillRect(PX + 8, ry, PW - 16, RH);
      ctx.fillStyle = C.text;
      ctx.font = `500 12.5px ${font}`;
      ctx.fillText(ellipsize(ctx, t.cardShort?.[k] || t.stats[k], PW - 128), PX + 16, ry + 15);
      if (cap) {
        const bx = PX + PW - 104, bw = 88, by = ry + 11;
        const max = Math.max(stats[cap] || 0, stats[k] || 0) * 1.25 || 1;
        ctx.fillStyle = C.bar;
        ctx.fillRect(bx, by - 1, bw, 3);
        ctx.fillStyle = C.ink;
        ctx.fillRect(bx, by - 1, bw * Math.min(1, (stats[k] || 0) / max), 3);
        const lx = bx + bw * Math.min(1, (stats[cap] || 0) / max);
        ctx.fillStyle = C.accent;
        ctx.beginPath(); ctx.moveTo(lx - 4, by - 7); ctx.lineTo(lx + 4, by - 7); ctx.lineTo(lx, by - 2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = C.faint;
        ctx.fillRect(bx, by - 4, 1, 9);
        ctx.fillRect(bx + bw - 1, by - 4, 1, 9);
      } else {
        ctx.fillStyle = C.faint;
        ctx.font = `600 12px ${font}`;
        ctx.fillText("»", PX + PW - 106, ry + 15);
        const v = fmt(stats[k], lang);
        ctx.fillStyle = C.ink;
        ctx.font = `700 15px ${font}`;
        ctx.textAlign = "right";
        ctx.fillText(t.units[k] ? fill(t.units[k], v) : v, PX + PW - 16, ry + 15.5);
        ctx.textAlign = "left";
      }
      ry += RH + 3;
    }
  });

  if (url) {
    ctx.fillStyle = C.faint;
    ctx.font = `400 13px ${font}`;
    ctx.fillText(url.replace(/^https?:\/\//, "").replace(/#.*$/, ""), X, H - 30);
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

/** Copies the card image to the clipboard (for pasting into a post or chat). Takes the canvas or a promise of it,
 * so the clipboard write starts inside the click (Safari needs that). */
export async function copyImage(canvasOrPromise) {
  try {
    if (!navigator.clipboard || !window.ClipboardItem) return false;
    const blob = Promise.resolve(canvasOrPromise).then(toBlob);
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return true;
  } catch {
    return false;
  }
}

/** Site-intro picture for link previews (og.png): the logo, the site name and a few ships side by side. */
export async function renderIntro({ svgs, t, lead }) {
  await document.fonts.ready;
  const c = document.createElement("canvas");
  c.width = W * 2;
  c.height = H * 2;
  const ctx = c.getContext("2d");
  ctx.scale(2, 2);
  const font = getComputedStyle(document.documentElement).getPropertyValue("--font").trim() || "system-ui, sans-serif";
  ctx.fillStyle = "#0a161b";
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, 430, 30, W / 2, 430, 620);
  glow.addColorStop(0, "#1d3a45");
  glow.addColorStop(1, "rgba(10,22,27,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(138,183,199,0.05)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 24) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += 24) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke(); }
  const logo = await loadImage("logo.svg").catch(() => null);
  ctx.textAlign = "center";
  if (logo) {
    const lh = 76, lw = (logo.naturalWidth / logo.naturalHeight) * lh;
    ctx.font = `700 40px ${font}`;
    const rest = ctx.measureText(t.titleRest).width;
    const x = (W - lw - 18 - rest) / 2;
    ctx.drawImage(logo, x, 54, lw, lh);
    ctx.textAlign = "left";
    ctx.fillStyle = "#c9d6db";
    ctx.fillText(t.titleRest, x + lw + 18, 122);
    ctx.textAlign = "center";
  }
  ctx.fillStyle = "#8ea3ab";
  ctx.font = `500 22px ${font}`;
  ctx.fillText(lead, W / 2, 178);
  const slotW = (W - 120) / svgs.length;
  for (let i = 0; i < svgs.length; i++) {
    const { img, w, h } = await svgToImage(svgs[i], slotW - 40, 400);
    ctx.drawImage(img, 60 + slotW * i + slotW / 2 - w / 2, 430 - h / 2, w, h);
  }
  ctx.textAlign = "left";
  return c;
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
