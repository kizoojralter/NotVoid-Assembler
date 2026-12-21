import { shipSvg, partSvg } from "./render.js";
import { calculate, maxima, fmt, STAT_ROWS } from "./stats.js";
import { TEXT, fill } from "./i18n.js";
import { renderCard, downloadCard, shareDevice, shareX, shareKakao, copyText } from "./share.js";

const SLOTS = ["body", "head", "wing", "generator"];
const $ = (sel, root = document) => root.querySelector(sel);

const data = await (await fetch("data/parts.json")).json();
const parts = data.parts;
const byId = Object.fromEntries(parts.map((p) => [p.id, p]));
const bySlot = Object.fromEntries(SLOTS.map((s) => [s, parts.filter((p) => p.cat === s)]));
const MAX = maxima(parts, data.flight);

function stored(k) { try { return localStorage.getItem(k); } catch { return null; } }
const state = {
  lang: (stored("nv.lang") || (navigator.language || "ko").slice(0, 2)) === "ko" ? "ko" : "en",
  build: { body: "bodies-03", head: "heads-03", wing: "wings-03", generator: "generators-01" },
  primary: data.defaults.primary,
  secondary: data.defaults.secondary,
  name: "",
  slot: "body",
  filter: "all",
  baseline: null, // stats before the last change
  preview: null, // part id under the pointer
};
const t = () => TEXT[state.lang];
const colors = () => ({ primary: state.primary, secondary: state.secondary });
const resolve = (b) => Object.fromEntries(SLOTS.map((s) => [s, byId[b[s]]]));

// ---------- URL state ----------
function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  const b = (h.get("b") || "").split(",");
  SLOTS.forEach((s, i) => { if (byId[b[i]] && byId[b[i]].cat === s) state.build[s] = b[i]; });
  const c = (h.get("c") || "").split(",");
  if (/^[0-9a-f]{6}$/i.test(c[0] || "")) state.primary = "#" + c[0].toLowerCase();
  if (/^[0-9a-f]{6}$/i.test(c[1] || "")) state.secondary = "#" + c[1].toLowerCase();
  if (h.get("n")) state.name = h.get("n").slice(0, 24);
}
function hash() {
  let h = "b=" + SLOTS.map((s) => state.build[s]).join(",") + "&c=" + [state.primary, state.secondary].map((c) => c.slice(1)).join(",");
  if (state.name) h += "&n=" + encodeURIComponent(state.name);
  return h;
}
const shareUrl = () => location.href.replace(/#.*$/, "") + "#" + hash();
function writeHash() { history.replaceState(null, "", "#" + hash()); }

// ---------- static text ----------
function applyText() {
  const T = t();
  document.documentElement.lang = state.lang;
  document.title = T.title;
  for (const n of document.querySelectorAll("[data-t]")) {
    const v = n.dataset.t.split(".").reduce((o, k) => o?.[k], T);
    if (typeof v === "string") n.textContent = v;
  }
  $("#ship-name").placeholder = T.namePlaceholder;
  $("#lang").textContent = T.lang;
}

// ---------- slot tabs & part grid ----------
function renderTabs() {
  const tabs = $("#slot-tabs");
  tabs.replaceChildren();
  for (const s of SLOTS) {
    const b = document.createElement("button");
    b.type = "button";
    b.role = "tab";
    b.className = "tab";
    b.id = "tab-" + s;
    b.setAttribute("aria-selected", s === state.slot);
    b.setAttribute("aria-controls", "part-grid");
    b.innerHTML = `<span class="tab-slot"></span><span class="tab-part"></span>`;
    b.querySelector(".tab-slot").textContent = t().slots[s];
    b.querySelector(".tab-part").textContent = byId[state.build[s]].name[state.lang];
    b.addEventListener("click", () => { state.slot = s; state.filter = "all"; renderTabs(); renderFilters(); renderGrid(); renderDetail(); });
    tabs.appendChild(b);
  }
}

function renderFilters() {
  const wrap = $("#filters");
  wrap.replaceChildren();
  const groups = ["all", ...new Set(bySlot[state.slot].map((p) => p.group))];
  if (groups.length <= 2) return;
  for (const g of groups) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.setAttribute("aria-pressed", g === state.filter);
    b.textContent = t().groups[g];
    b.addEventListener("click", () => { state.filter = g; renderFilters(); renderGrid(); });
    wrap.appendChild(b);
  }
}

function renderGrid() {
  const grid = $("#part-grid");
  grid.replaceChildren();
  grid.setAttribute("aria-labelledby", "tab-" + state.slot);
  for (const p of bySlot[state.slot]) {
    if (state.filter !== "all" && p.group !== state.filter) continue;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "part";
    b.setAttribute("aria-pressed", state.build[state.slot] === p.id);
    const thumb = partSvg(p, colors());
    thumb.classList.add("part-art");
    b.appendChild(thumb);
    const name = document.createElement("span");
    name.className = "part-name";
    name.textContent = p.name[state.lang];
    b.appendChild(name);
    const meta = document.createElement("span");
    meta.className = "part-meta";
    const badge = t().groupBadge[p.group];
    meta.textContent = p.code + (badge ? " " + badge : "");
    if (p.special) b.classList.add("has-special");
    b.appendChild(meta);
    b.addEventListener("pointerenter", () => setPreview(p.id));
    b.addEventListener("pointerleave", () => setPreview(null));
    b.addEventListener("focus", () => setPreview(p.id));
    b.addEventListener("blur", () => setPreview(null));
    b.addEventListener("click", () => choose(p.id));
    grid.appendChild(b);
  }
}

function renderDetail() {
  const p = byId[state.preview] || byId[state.build[state.slot]];
  $("#detail-name").textContent = p.name[state.lang];
  $("#detail-code").textContent = p.code;
  $("#detail-lore").textContent = p.lore[state.lang] || "";
  const sp = $("#detail-special");
  if (p.special) {
    sp.hidden = false;
    $("#detail-special-text").textContent = p.special.kind === "ram" ? t().ramSpecial : p.special.text[state.lang];
  } else sp.hidden = true;
}

// ---------- choosing ----------
function currentStats() { return calculate(resolve(state.build), data.flight); }
function setPreview(id) {
  if (state.preview === id) return;
  state.preview = id;
  renderShip();
  renderStats();
  renderDetail();
}
function choose(id) {
  const p = byId[id];
  if (state.build[p.cat] === id) return;
  state.baseline = currentStats();
  state.build[p.cat] = id;
  state.preview = null;
  writeHash();
  renderTabs();
  for (const b of document.querySelectorAll("#part-grid .part")) b.setAttribute("aria-pressed", "false");
  renderGrid();
  renderShip();
  renderStats();
  renderDetail();
}
function randomBuild() {
  state.baseline = currentStats();
  for (const s of SLOTS) { const list = bySlot[s]; state.build[s] = list[Math.floor(Math.random() * list.length)].id; }
  const pal = data.palette;
  state.primary = pal[Math.floor(Math.random() * pal.length)].hex;
  do { state.secondary = pal[Math.floor(Math.random() * pal.length)].hex; } while (state.secondary === state.primary);
  writeHash();
  renderAll();
}

// ---------- ship view ----------
let shipEl = null;
function previewBuild() {
  const b = { ...state.build };
  if (state.preview) b[byId[state.preview].cat] = state.preview;
  return b;
}
function renderShip() {
  const build = resolve(previewBuild());
  const svg = shipSvg(build, colors(), { pad: 4 });
  svg.classList.add("ship");
  svg.setAttribute("aria-label", state.name || t().defaultName);
  const holder = $("#ship");
  holder.replaceChildren(svg);
  shipEl = svg;
  holder.classList.toggle("is-preview", !!state.preview);
  // Dimensions: the drawn ship's extent in metres (viewBox minus the padding).
  const [, , w, h] = svg.getAttribute("viewBox").split(" ").map(Number);
  $("#dims").textContent = fill(t().lengthWidth, fmt(h - 8, state.lang), fmt(w - 8, state.lang));
  // 10 m scale bar.
  requestAnimationFrame(() => {
    const px = svg.getBoundingClientRect();
    const perM = Math.min(px.width / w, px.height / h);
    $("#scale-bar").style.width = Math.round(perM * 10) + "px";
  });
}

// ---------- stats ----------
function renderStats() {
  const cur = currentStats();
  let other = null, mode = "";
  if (state.preview) { other = calculate(resolve(previewBuild()), data.flight); mode = "hover"; }
  else if (state.baseline) { other = state.baseline; mode = "last"; }
  // value shown = preview (hover) or current; compared against current (hover) or the previous build.
  const shown = mode === "hover" ? other : cur;
  const base = mode === "hover" ? cur : other;
  $("#compare-mode").textContent = mode === "hover" ? t().compareHover : mode === "last" ? t().compareLast : "";
  const wrap = $("#stat-groups");
  wrap.replaceChildren();
  for (const group of STAT_ROWS) {
    const sec = document.createElement("section");
    sec.className = "stat-group";
    const h = document.createElement("h3");
    h.textContent = t().statGroups[group.group];
    sec.appendChild(h);
    for (const row of group.rows) sec.appendChild(statRow(row, shown, base));
    wrap.appendChild(sec);
  }
  const warn = $("#over-warning");
  const msgs = [];
  if (shown.overweight) msgs.push(t().over.mass);
  if (shown.overEquipment) msgs.push(t().over.equipment);
  warn.textContent = msgs.join(" ");
  warn.hidden = !msgs.length;
}

function statRow(row, shown, base) {
  const T = t();
  const v = shown[row.key];
  const el = document.createElement("div");
  el.className = "stat";
  const label = document.createElement("span");
  label.className = "stat-label";
  label.textContent = T.stats[row.key];
  const value = document.createElement("span");
  value.className = "stat-value";
  const num = fmt(v, state.lang);
  value.textContent = T.units[row.key] ? fill(T.units[row.key], num) : num;
  el.append(label, value);
  const delta = document.createElement("span");
  delta.className = "stat-delta";
  if (base) {
    const d = v - base[row.key];
    if (Math.abs(d) > 1e-8) {
      const better = row.lower ? d < 0 : d > 0;
      delta.classList.add(better ? "better" : "worse");
      const n = (d > 0 ? "+" : "") + fmt(d, state.lang);
      delta.textContent = T.units[row.key] ? fill(T.units[row.key], n) : n;
    }
  }
  el.appendChild(delta);
  const bar = document.createElement("div");
  bar.className = "bar";
  const max = MAX[row.key] || 1;
  const pct = (x) => Math.max(0, Math.min(100, (x / max) * 100));
  const fillEl = document.createElement("div");
  fillEl.className = "bar-fill";
  fillEl.style.width = pct(v) + "%";
  bar.appendChild(fillEl);
  if (base && Math.abs(v - base[row.key]) > 1e-8) {
    const lo = Math.min(pct(v), pct(base[row.key])), hi = Math.max(pct(v), pct(base[row.key]));
    const dEl = document.createElement("div");
    const better = row.lower ? v < base[row.key] : v > base[row.key];
    dEl.className = "bar-delta " + (better ? "better" : "worse");
    dEl.style.left = lo + "%";
    dEl.style.width = hi - lo + "%";
    bar.appendChild(dEl);
    const tick = document.createElement("div");
    tick.className = "bar-tick";
    tick.style.left = pct(base[row.key]) + "%";
    bar.appendChild(tick);
  }
  if (row.limit) {
    const lim = shown[row.limit];
    const limEl = document.createElement("div");
    limEl.className = "bar-limit";
    limEl.style.left = pct(lim) + "%";
    bar.appendChild(limEl);
    const cap = document.createElement("span");
    cap.className = "stat-limit" + (v > lim + 1e-9 ? " over" : "");
    cap.textContent = fill(T.limit[row.limit], fmt(lim, state.lang));
    el.appendChild(cap);
    if (v > lim + 1e-9) fillEl.classList.add("over");
  }
  el.appendChild(bar);
  return el;
}

// ---------- paint ----------
function renderPaint() {
  for (const key of ["primary", "secondary"]) {
    const grid = $(`#palette-${key}`);
    grid.replaceChildren();
    grid.style.setProperty("--rows", data.paletteRows);
    for (const s of data.palette) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "swatch";
      b.style.background = s.hex;
      b.title = s.name[state.lang];
      b.setAttribute("aria-label", `${t()[key]}: ${s.name[state.lang]}`);
      b.setAttribute("aria-pressed", state[key] === s.hex);
      b.addEventListener("click", () => setColor(key, s.hex));
      grid.appendChild(b);
    }
    $(`#custom-${key}`).value = state[key];
    $(`#current-${key}`).style.background = state[key];
    const named = data.palette.find((s) => s.hex === state[key]);
    $(`#current-${key}-name`).textContent = named ? named.name[state.lang] : state[key];
  }
}
function setColor(key, hex) {
  state[key] = hex.toLowerCase();
  writeHash();
  renderPaint();
  renderShip();
  renderGrid();
}

// ---------- share ----------
let toastTimer = 0;
function toast(msg) {
  const n = $("#toast");
  n.textContent = msg;
  n.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { n.hidden = true; }, 3200);
}
const shipName = () => state.name.trim() || t().defaultName;
async function card(withUrl = true) {
  const svg = shipSvg(resolve(state.build), colors(), { pad: 4 });
  return renderCard({ svg, name: shipName(), build: resolve(state.build), stats: currentStats(), lang: state.lang, t: t(), colors: colors(), url: withUrl ? shareUrl() : "" });
}
// Used by tools/make_og.py to draw og.png.
window.__renderCard = async (withUrl = true) => (await card(withUrl)).toDataURL("image/png");

function bindShare() {
  $("#ship-name").addEventListener("input", (e) => {
    state.name = e.target.value.slice(0, 24);
    writeHash();
    shipEl?.setAttribute("aria-label", shipName());
  });
  $("#btn-save").addEventListener("click", async () => { await downloadCard(await card(), shipName()); toast(t().saved); });
  $("#btn-device").addEventListener("click", async () => {
    const ok = await shareDevice(await card(), { name: shipName(), text: fill(t().shareText, shipName()), url: shareUrl() });
    if (!ok) { await copyText(shareUrl()); toast(t().copied); }
  });
  $("#btn-x").addEventListener("click", () => shareX({ text: fill(t().shareText, shipName()), url: shareUrl() }));
  $("#btn-kakao").addEventListener("click", async () => {
    const T = t();
    const s = currentStats();
    const desc = SLOTS.slice(0, 3).map((k) => byId[state.build[k]].name[state.lang]).join(" + ");
    if (await shareKakao({ title: shipName(), description: `${desc} · ${T.stats.hp} ${fmt(s.hp, state.lang)}`, url: shareUrl(), buttonTitle: T.title })) return;
    if (await shareDevice(await card(), { name: shipName(), text: fill(T.shareText, shipName()), url: shareUrl() })) return;
    await copyText(shareUrl());
    toast(T.kakaoFallback);
  });
  $("#btn-copy").addEventListener("click", async () => { await copyText(shareUrl()); toast(t().copied); });
  if (!navigator.share) $("#btn-device").hidden = true;
}

// ---------- boot ----------
function renderAll() {
  applyText();
  renderTabs();
  renderFilters();
  renderGrid();
  renderDetail();
  renderShip();
  renderStats();
  renderPaint();
  $("#ship-name").value = state.name;
}

readHash();
for (const key of ["primary", "secondary"]) $(`#custom-${key}`).addEventListener("input", (e) => setColor(key, e.target.value));
$("#reset-colors").addEventListener("click", () => { state.primary = data.defaults.primary; state.secondary = data.defaults.secondary; writeHash(); renderPaint(); renderShip(); renderGrid(); });
$("#lang").addEventListener("click", () => { state.lang = state.lang === "ko" ? "en" : "ko"; try { localStorage.setItem("nv.lang", state.lang); } catch {} renderAll(); });
$("#random").addEventListener("click", randomBuild);
window.addEventListener("hashchange", () => { readHash(); renderAll(); });
window.addEventListener("resize", () => renderShip());
bindShare();
renderAll();
writeHash();
document.body.classList.add("ready");
