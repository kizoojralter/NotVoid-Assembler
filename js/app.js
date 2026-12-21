import { shipSvg, partSvg } from "./render.js";
import { calculate, maxima, fmt, STAT_ROWS } from "./stats.js";
import { TEXT, LANGS, fill } from "./i18n.js";
import { ICONS } from "./icons.js";
import { renderCard, downloadCard, shareDevice, shareKakao, copyText, copyImage, toBlob, SHARE_SITES } from "./share.js";
import { CONFIG } from "./config.js";

const SLOTS = ["body", "head", "wing", "generator"];
const PAINTED = ["body", "head", "wing"];
const $ = (sel, root = document) => root.querySelector(sel);

const data = await (await fetch("data/parts.json")).json();
const parts = data.parts;
const byId = Object.fromEntries(parts.map((p) => [p.id, p]));
const bySlot = Object.fromEntries(SLOTS.map((s) => [s, parts.filter((p) => p.cat === s)]));
const MAX = maxima(parts, data.flight);
const DEFAULT_PAIR = { primary: data.defaults.primary, secondary: data.defaults.secondary };

function stored(k) { try { return localStorage.getItem(k); } catch { return null; } }
function pickLang() {
  const q = new URLSearchParams(location.search).get("lang");
  for (const c of [q, stored("nv.lang"), ...(navigator.languages || [navigator.language || "ko"])]) {
    const two = (c || "").toLowerCase().slice(0, 2);
    if (TEXT[two]) return two;
  }
  return "en";
}
const state = {
  lang: pickLang(),
  build: { body: "bodies-03", head: "heads-03", wing: "wings-03", generator: "generators-01" },
  paint: Object.fromEntries(PAINTED.map((k) => [k, { ...DEFAULT_PAIR }])),
  paintTarget: "all", // all | body | head | wing
  name: "",
  slot: "body",
  filter: "all",
  baseline: null, // stats before the last change
  preview: null, // part id under the pointer
};
const t = () => TEXT[state.lang];
const resolve = (b) => Object.fromEntries(SLOTS.map((s) => [s, byId[b[s]]]));
const pairOf = (cat) => state.paint[cat] || DEFAULT_PAIR;

// ---------- URL state ----------
const HEX = /^[0-9a-f]{6}$/i;
function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  const b = (h.get("b") || "").split(",");
  SLOTS.forEach((s, i) => { if (byId[b[i]] && byId[b[i]].cat === s) state.build[s] = b[i]; });
  const c = (h.get("c") || "").split(",").filter((x) => HEX.test(x)).map((x) => "#" + x.toLowerCase());
  if (c.length >= 6) PAINTED.forEach((k, i) => { state.paint[k] = { primary: c[i * 2], secondary: c[i * 2 + 1] }; });
  else if (c.length >= 2) PAINTED.forEach((k) => { state.paint[k] = { primary: c[0], secondary: c[1] }; });
  if (h.get("n")) state.name = h.get("n").slice(0, 24);
}
function hash() {
  const colours = PAINTED.flatMap((k) => [state.paint[k].primary, state.paint[k].secondary]).map((c) => c.slice(1)).join(",");
  let h = "b=" + SLOTS.map((s) => state.build[s]).join(",") + "&c=" + colours;
  if (state.name) h += "&n=" + encodeURIComponent(state.name);
  return h;
}
const siteUrl = () => location.href.replace(/[#?].*$/, "");
const shareUrl = () => siteUrl() + "#" + hash();
// The result image as a PNG, made once per build and kept ready, so a share click can copy it at once.
let cardBlob = { key: "", promise: null, blob: null };
function cardPng() {
  const key = hash() + "|" + state.lang;
  if (cardBlob.key !== key) {
    const entry = { key, blob: null };
    entry.promise = card().then(toBlob).then((b) => (entry.blob = b));
    cardBlob = entry;
  }
  return cardBlob.promise;
}
// Draws the result image shortly after each change, so it's ready the moment a share button is pressed.
let prepareTimer = 0;
function prepareCard() {
  clearTimeout(prepareTimer);
  prepareTimer = setTimeout(() => cardPng().catch(() => {}), 500);
}
function writeHash() { history.replaceState(null, "", "#" + hash()); updateShareLinks(); prepareCard(); }

// Phones (touch screens with the share sheet) get the result image attached through the share sheet.
const touch = () => matchMedia("(any-pointer: coarse)").matches || navigator.maxTouchPoints > 0;
const sheetFiles = () => {
  try { return !!navigator.canShare?.({ files: [new File(["x"], "x.png", { type: "image/png" })] }); } catch { return false; }
};
const phoneSheet = () => !!navigator.share && touch() && sheetFiles();

// ---------- static text ----------
function applyText() {
  const T = t();
  document.documentElement.lang = LANGS.find((l) => l.code === state.lang).html || state.lang;
  document.title = "NotVoid " + T.titleRest;
  for (const n of document.querySelectorAll("[data-t]")) {
    const v = n.dataset.t.split(".").reduce((o, k) => o?.[k], T);
    if (typeof v === "string") n.textContent = v;
  }
  $("#ship-name").placeholder = T.namePlaceholder;
  $("#lang").value = state.lang;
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
    b.addEventListener("click", () => {
      state.slot = s;
      state.filter = "all";
      if (PAINTED.includes(s) && state.paintTarget !== "all") state.paintTarget = s;
      renderTabs(); renderFilters(); renderGrid(); renderDetail(); renderPaint();
    });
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
    const thumb = partSvg(p, pairOf(p.cat));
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
  renderGrid();
  renderShip();
  renderStats();
  renderDetail();
}
function randomBuild() {
  state.baseline = currentStats();
  for (const s of SLOTS) { const list = bySlot[s]; state.build[s] = list[Math.floor(Math.random() * list.length)].id; }
  const pal = data.palette;
  const pick = () => pal[Math.floor(Math.random() * pal.length)].hex;
  const primary = pick();
  let secondary;
  do { secondary = pick(); } while (secondary === primary);
  for (const k of PAINTED) state.paint[k] = { primary, secondary };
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
  const svg = shipSvg(build, state.paint, { pad: 4 });
  svg.classList.add("ship");
  svg.setAttribute("aria-label", state.name || t().defaultName);
  const holder = $("#ship");
  holder.replaceChildren(svg);
  shipEl = svg;
  holder.classList.toggle("is-preview", !!state.preview);
  const [, , w, h] = svg.getAttribute("viewBox").split(" ").map(Number);
  $("#dims").textContent = fill(t().lengthWidth, fmt(h - 8, state.lang), fmt(w - 8, state.lang));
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
}

function infoTip(key) {
  const wrap = document.createElement("span");
  wrap.className = "info";
  const id = "tip-" + key;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "info-btn";
  btn.textContent = "i";
  btn.setAttribute("aria-label", t().infoLabel);
  btn.setAttribute("aria-describedby", id);
  const tip = document.createElement("span");
  tip.className = "info-tip";
  tip.id = id;
  tip.role = "tooltip";
  tip.textContent = t().info[key];
  wrap.append(btn, tip);
  return wrap;
}

function statRow(row, shown, base) {
  const T = t();
  const v = shown[row.key];
  const el = document.createElement("div");
  el.className = "stat";
  const label = document.createElement("span");
  label.className = "stat-label";
  label.textContent = T.stats[row.key];
  if (T.info[row.key]) label.appendChild(infoTip(row.key));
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
    cap.className = "stat-limit";
    cap.textContent = fill(T.limit, fmt(lim, state.lang));
    el.appendChild(cap);
  }
  el.appendChild(bar);
  return el;
}

// ---------- paint ----------
const targetPair = () => pairOf(state.paintTarget === "all" ? "body" : state.paintTarget);
function renderPaint() {
  const tg = $("#paint-targets");
  tg.replaceChildren();
  for (const k of ["all", ...PAINTED]) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "seg";
    b.setAttribute("aria-pressed", state.paintTarget === k);
    const dot = document.createElement("span");
    dot.className = "seg-dot";
    const pair = k === "all" ? pairOf("body") : pairOf(k);
    dot.style.background = `linear-gradient(135deg, ${pair.primary} 50%, ${pair.secondary} 50%)`;
    if (k !== "all") b.appendChild(dot);
    b.append(k === "all" ? t().paintAll : t().slots[k]);
    b.addEventListener("click", () => { state.paintTarget = k; renderPaint(); });
    tg.appendChild(b);
  }
  const pair = targetPair();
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
      b.setAttribute("aria-pressed", pair[key] === s.hex);
      b.addEventListener("click", () => setColor(key, s.hex));
      grid.appendChild(b);
    }
    $(`#custom-${key}`).value = pair[key];
    $(`#current-${key}`).style.background = pair[key];
    const named = data.palette.find((s) => s.hex === pair[key]);
    $(`#current-${key}-name`).textContent = named ? named.name[state.lang] : pair[key];
  }
}
function setColor(key, hex) {
  const targets = state.paintTarget === "all" ? PAINTED : [state.paintTarget];
  for (const k of targets) state.paint[k] = { ...state.paint[k], [key]: hex.toLowerCase() };
  writeHash();
  renderPaint();
  renderShip();
  renderGrid();
}

// ---------- share ----------
let toastTimer = 0;
function toast(msg, ms = 3200) {
  const n = $("#toast");
  n.textContent = msg;
  n.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { n.hidden = true; }, ms);
}
const shipName = () => state.name.trim() || t().defaultName;
const shareText = () => fill(t().shareText, shipName());
async function card(withUrl = true) {
  const svg = shipSvg(resolve(state.build), state.paint, { pad: 4 });
  const build = resolve(state.build);
  const partIcons = Object.fromEntries(["body", "head", "wing", "generator"].filter((k) => build[k])
    .map((k) => [k, partSvg(build[k], state.paint[k] || DEFAULT_PAIR, { pad: 2 })]));
  return renderCard({ svg, partIcons, name: shipName(), build, stats: currentStats(), lang: state.lang, t: t(),
    url: withUrl ? (CONFIG.siteUrl || siteUrl()) : "" });
}
// Returns the share card as a PNG data URL (handy for checking the card from a script).
window.__renderCard = async (withUrl = true) => (await card(withUrl)).toDataURL("image/png");

function brandButton(site, tag = "a") {
  const n = document.createElement(tag);
  n.className = "brand";
  n.dataset.site = site.id;
  n.style.setProperty("--brand", site.bg);
  n.style.setProperty("--brand-ink", site.ink);
  if (tag === "a") { n.target = "_blank"; n.rel = "noopener noreferrer"; }
  else n.type = "button";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[site.id]);
  svg.appendChild(path);
  const label = document.createElement("span");
  label.className = "brand-name";
  n.append(svg, label);
  return n;
}

function renderShareRow() {
  const row = $("#share-sites");
  row.replaceChildren();
  row.appendChild(brandButton({ id: "kakaotalk", bg: "#FEE500", ink: "#191919" }, "button")).id = "btn-kakao";
  for (const site of SHARE_SITES) row.appendChild(brandButton(site));
  row.appendChild(brandButton({ id: "discord", bg: "#5865F2", ink: "#ffffff" }, "button")).id = "btn-discord";
  updateShareLinks();
  $("#btn-kakao").addEventListener("click", async () => {
    const T = t();
    const s = currentStats();
    const desc = PAINTED.map((k) => byId[state.build[k]].name[state.lang]).join(" + ");
    if (await shareKakao({ title: shipName(), description: `${desc} · ${T.stats.hp} ${fmt(s.hp, state.lang)}`, url: shareUrl(), buttonTitle: "NotVoid " + T.titleRest })) return;
    // Without a Kakao key: phones get the share sheet (it lists KakaoTalk); computers get the link copied,
    // since the computer's own share window doesn't reach KakaoTalk for PC.
    if (phoneSheet() && await shareDevice(cardBlob.blob || await cardPng(), { name: shipName(), text: shareText(), url: shareUrl() })) return;
    await copyText(shareText() + "\n" + shareUrl());
    toast(T.kakaoFallback);
  });
  // A link can't carry an image. Phones: the share sheet, with the image attached. Computers: the link opens
  // as usual, and the ready-made image is copied as the button is pressed (before the new tab takes focus).
  for (const a of row.querySelectorAll("a.brand")) {
    a.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || phoneSheet()) return;
      const ready = cardBlob.key === hash() + "|" + state.lang && cardBlob.blob;
      a.dataset.copy = "";
      copyImage(ready || cardPng()).then((ok) => { a.dataset.copy = ok ? "ok" : "fail"; });
    });
    a.addEventListener("click", async (e) => {
      if (phoneSheet()) {
        e.preventDefault();
        const ok = await shareDevice(cardBlob.blob || await cardPng(), { name: shipName(), text: shareText(), url: shareUrl() });
        if (!ok) window.open(a.href, "_blank");
        return;
      }
      setTimeout(() => toast(a.dataset.copy === "ok" ? t().pasteImage : t().pasteSave, 7000), 400);
    });
  }
  $("#btn-discord").addEventListener("click", async () => {
    const ok = await copyImage(cardPng());
    if (ok) toast(t().discordCopied);
    else { await downloadCard(await card(), shipName()); toast(t().discordSaved); }
  });
}
function updateShareLinks() {
  const T = t();
  for (const n of document.querySelectorAll("#share-sites .brand")) {
    const site = SHARE_SITES.find((s) => s.id === n.dataset.site);
    const name = n.dataset.site === "kakaotalk" ? T.sites.kakaotalk : n.dataset.site === "discord" ? T.sites.discord : site.name;
    n.querySelector(".brand-name").textContent = name;
    n.title = fill(T.shareTo, name);
    n.setAttribute("aria-label", fill(T.shareTo, name));
    if (site) n.href = site.url({ text: shareText(), url: shareUrl(), title: shipName() });
  }
}

function bindShare() {
  $("#ship-name").addEventListener("input", (e) => {
    state.name = e.target.value.slice(0, 24);
    writeHash();
    shipEl?.setAttribute("aria-label", shipName());
  });
  $("#btn-save").addEventListener("click", async () => { await downloadCard(await card(), shipName()); toast(t().saved); });
  $("#btn-device").addEventListener("click", async () => {
    const ok = await shareDevice(cardBlob.blob || await cardPng(), { name: shipName(), text: shareText(), url: shareUrl() });
    if (!ok) { await copyText(shareUrl()); toast(t().copied); }
  });
  $("#btn-copy").addEventListener("click", async () => { await copyText(shareUrl()); toast(t().copied); });
  // The device share sheet reaches SNS apps on phones; on a computer it opens the system's share window.
  $("#btn-device").hidden = !(navigator.share && touch());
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
  renderShareRow();
  $("#ship-name").value = state.name;
}

readHash();
for (const key of ["primary", "secondary"]) $(`#custom-${key}`).addEventListener("input", (e) => setColor(key, e.target.value));
$("#reset-colors").addEventListener("click", () => {
  for (const k of PAINTED) state.paint[k] = { ...DEFAULT_PAIR };
  writeHash(); renderPaint(); renderShip(); renderGrid();
});
$("#lang").replaceChildren(...LANGS.map((l) => Object.assign(document.createElement("option"), { value: l.code, textContent: l.label, lang: l.html || l.code })));
$("#lang").addEventListener("change", (e) => {
  state.lang = e.target.value;
  try { localStorage.setItem("nv.lang", state.lang); } catch {}
  renderAll();
});
$("#random").addEventListener("click", randomBuild);
window.addEventListener("hashchange", () => { readHash(); renderAll(); });
window.addEventListener("resize", () => renderShip());
bindShare();
renderAll();
writeHash();
document.body.classList.add("ready");
