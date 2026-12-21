// Draws NotVoid ship parts as SVG, following the game's ShipGeometry.DrawHull / ShipPainter.DrawPart.
// Lines are like the game's VectorBatch.Polyline: flat ends, mitred corners (miter limit 10).
//
// part outline filled with the primary colour, decoration layers in order (faces in their role colour,
// detail lines in the outline/primary mix), face outlines, then the dark hull outline.
// Ship-local space: +x forward, y down. The assembled ship is turned so the nose points up.

const NS = "http://www.w3.org/2000/svg";
const AXIS_TOL = 0.01;

export const STYLE = {
  outline: "#0e1a20",
  outlineWidth: 1.6,
  faceWidth: 0.75,
  faceAlpha: 0.7,
  decorLineMix: 0.55,
  tones: ["#bfcbd2", "#8394a0", "#4f616c", "#2b373f"],
  defaultPrimary: "#34545f",
  defaultSecondary: "#537785",
};

// ---------- colour helpers ----------
function hexToRgb(hex) {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgbToHex([r, g, b]) {
  return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}
export function lerpColor(a, b, t) {
  const x = hexToRgb(a), y = hexToRgb(b);
  return rgbToHex(x.map((v, i) => v + (y[i] - v) * t));
}
function shade(hex, amount) {
  return amount >= 0 ? lerpColor(hex, "#ffffff", amount) : lerpColor(hex, "#000000", -amount);
}

// ---------- geometry (port of ShipPainter.Faces / Strokes) ----------
function closed(points, mirror) {
  const poly = points.slice();
  if (mirror) for (let i = points.length - 1; i >= 0; i--) poly.push([points[i][0], -points[i][1]]);
  const clean = [];
  for (const p of poly) {
    const q = clean[clean.length - 1];
    if (!q || Math.abs(q[0] - p[0]) > 1e-9 || Math.abs(q[1] - p[1]) > 1e-9) clean.push(p);
  }
  if (clean.length > 1) {
    const a = clean[0], b = clean[clean.length - 1];
    if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) clean.pop();
  }
  return clean;
}
function outlineOf(layer) {
  if (!layer.circle) return layer.points || [];
  const { cx, cy, r, seg } = layer.circle;
  const n = Math.max(8, Math.min(96, seg || 32));
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i * Math.PI * 2) / n;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}
const onAxis = (l, p) => Math.abs(l.axis === "v" ? p[0] : p[1]) <= AXIS_TOL;
const mirrored = (l, p) => (l.axis === "v" ? [-p[0], p[1]] : [p[0], -p[1]]);
const joins = (l, pts) => l.join === "join" || (l.join === "auto" && onAxis(l, pts[0]) && onAxis(l, pts[pts.length - 1]));

function turned(layer, shapes) {
  const turns = layer.turns || 1;
  if (turns <= 1) return shapes;
  const count = shapes.length;
  for (let k = 1; k < turns; k++) {
    const a = (k * Math.PI * 2) / turns, c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < count; i++) shapes.push(shapes[i].map(([x, y]) => [x * c - y * s, x * s + y * c]));
  }
  return shapes;
}

export function faces(layer) {
  const pts = outlineOf(layer);
  if (pts.length < 3) return [];
  let result;
  if (!layer.mirror) result = [closed(pts, false)];
  else if (!layer.circle && joins(layer, pts)) {
    const poly = pts.slice();
    for (let i = pts.length - 1; i >= 0; i--) poly.push(mirrored(layer, pts[i]));
    result = [closed(poly, false)];
  } else result = [closed(pts, false), closed(pts.map((p) => mirrored(layer, p)), false)];
  return turned(layer, result.filter((f) => f.length >= 3));
}

export function strokes(layer) {
  const pts = outlineOf(layer);
  if (pts.length < 2) return [];
  const closedLine = layer.closed || !!layer.circle;
  let result;
  if (!layer.mirror) result = [{ points: pts, closed: closedLine }];
  else {
    const mir = pts.map((p) => mirrored(layer, p));
    const first = onAxis(layer, pts[0]), last = onAxis(layer, pts[pts.length - 1]);
    if (closedLine || layer.join === "separate" || (!first && !last && layer.join === "auto"))
      result = [{ points: pts, closed: closedLine }, { points: mir, closed: closedLine }];
    else if ((first && last) || (layer.join === "join" && !first && !last)) {
      const loop = pts.slice();
      for (let i = mir.length - 1; i >= 0; i--) loop.push(mir[i]);
      result = [{ points: closed(loop, false), closed: true }];
    } else {
      const joined = [];
      if (last) { joined.push(...pts); for (let i = mir.length - 1; i >= 0; i--) joined.push(mir[i]); }
      else { for (let i = mir.length - 1; i >= 0; i--) joined.push(mir[i]); joined.push(...pts); }
      result = [{ points: closed(joined, false), closed: false }];
    }
  }
  if ((layer.turns || 1) <= 1) return result;
  const shapes = turned(layer, result.map((r) => r.points));
  return shapes.map((points, i) => ({ points, closed: result[i % result.length].closed }));
}


// ---------- face outlines (port of ShipPainter.FaceOutline / Uncovered) ----------
const HULL_EDGE_TOL = 0.05;
function distToSeg([px, py], [ax, ay], [bx, by]) {
  const abx = bx - ax, aby = by - ay, len = abx * abx + aby * aby;
  const t = len < 1e-12 ? 0 : Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / len));
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}
function onHullEdge(a, b, hull) {
  for (let i = 0; i < hull.length; i++) {
    const p = hull[i], q = hull[(i + 1) % hull.length];
    if (distToSeg(a, p, q) <= HULL_EDGE_TOL && distToSeg(b, p, q) <= HULL_EDGE_TOL) return true;
  }
  return false;
}
/** The parts of a face's outline not already drawn by the hull outline, as chains (one closed loop if it touches no hull edge). */
function faceOutline(face, hull) {
  const n = face.length;
  if (n < 2) return [];
  const on = face.map((p, i) => onHullEdge(p, face[(i + 1) % n], hull));
  if (!on.some(Boolean)) return [{ points: face.slice(), closed: true }];
  const result = [];
  const first = on.indexOf(true);
  let chain = null;
  for (let k = 1; k <= n; k++) {
    const i = (first + k) % n;
    if (on[i]) { if (chain) result.push({ points: chain, closed: false }); chain = null; continue; }
    if (!chain) chain = [face[i]];
    chain.push(face[(i + 1) % n]);
  }
  if (chain) result.push({ points: chain, closed: false });
  return result;
}
function crossing(a, b, c, d) {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const qx = c[0] - a[0], qy = c[1] - a[1];
  const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
  return t > 1e-9 && t < 1 - 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? t : null;
}
function strictlyInside(poly, p) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (distToSeg(p, a, b) < 1e-4) return false;
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
const lerpPt = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const samePt = (a, b) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7;
/** The parts of `lines` outside every polygon in `covers`. */
function uncovered(lines, covers) {
  if (!covers.length) return lines;
  const result = [];
  for (const { points, closed: isClosed } of lines) {
    const n = points.length;
    if (n < 2) continue;
    const segs = isClosed ? n : n - 1;
    const kept = [];
    let any = false;
    for (let i = 0; i < segs; i++) {
      const a = points[i], b = points[(i + 1) % n];
      const cuts = [0, 1];
      for (const cover of covers)
        for (let k = 0; k < cover.length; k++) {
          const t = crossing(a, b, cover[k], cover[(k + 1) % cover.length]);
          if (t !== null) cuts.push(t);
        }
      cuts.sort((x, y) => x - y);
      for (let c = 0; c + 1 < cuts.length; c++) {
        const t0 = cuts[c], t1 = cuts[c + 1];
        if (t1 - t0 < 1e-9) continue;
        const mid = lerpPt(a, b, (t0 + t1) / 2);
        if (covers.some((cv) => strictlyInside(cv, mid))) { any = true; continue; }
        kept.push([lerpPt(a, b, t0), lerpPt(a, b, t1)]);
      }
    }
    if (!any) { result.push({ points, closed: isClosed }); continue; }
    const runs = [];
    for (const [a, b] of kept) {
      const run = runs[runs.length - 1];
      if (run && samePt(run[run.length - 1], a)) run.push(b);
      else runs.push([a, b]);
    }
    if (isClosed && runs.length > 1 && samePt(runs[runs.length - 1][runs[runs.length - 1].length - 1], runs[0][0])) {
      const last = runs.pop();
      runs[0] = last.concat(runs[0].slice(1));
    }
    for (const run of runs) result.push({ points: run, closed: false });
  }
  return result;
}

// ---------- SVG building ----------
let uid = 0;
function el(name, attrs = {}, parent) {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}
const f = (v) => +v.toFixed(3);
const pathD = (pts, close = true) => "M" + pts.map((p) => f(p[0]) + " " + f(p[1])).join("L") + (close ? "Z" : "");

function layerColor(layer, colors, lineColor) {
  if (layer.kind === "line" && layer.lineAuto) return { color: lineColor, alpha: layer.opacity };
  let c;
  if (layer.role === "primary") c = colors.primary;
  else if (layer.role === "secondary") c = colors.secondary;
  else if (layer.role.startsWith("tone")) c = STYLE.tones[+layer.role.slice(4)];
  else c = layer.fixed || "#8a9399";
  return { color: shade(c, (layer.bright || 0) * 0.6), alpha: layer.opacity };
}

// Linear part of the transform from part space to screen space, so face shadows fall the same way on every part.
function inverseOffset(m, sx, sy) {
  const [a, b, c, d] = m; // screen = [a c; b d] * local
  const det = a * d - b * c;
  return [(d * sx - c * sy) / det, (-b * sx + a * sy) / det];
}

/**
 * One part into `g`. `m` = linear map [a,b,c,d] from this part's space to the screen (for shadow direction).
 * opts: { mirror, outline points, layers, colors, head, shadows }
 */
function drawPart(g, { points, mirror, layers, colors, matrix, shadows = true, outlineWidth = STYLE.outlineWidth }) {
  const poly = closed(points, mirror);
  const lineColor = lerpColor(STYLE.outline, colors.primary, STYLE.decorLineMix);
  let clipId = null;
  if (poly.length >= 3) {
    el("path", { d: pathD(poly), fill: colors.primary }, g);
    clipId = "c" + ++uid;
    const cp = el("clipPath", { id: clipId }, g);
    el("path", { d: pathD(poly) }, cp);
  }
  const shadowOff = matrix ? inverseOffset(matrix, 0.5, 0.75) : [0, 0];
  for (const layer of layers) {
    const { color, alpha } = layerColor(layer, colors, lineColor);
    if (layer.kind === "fill") {
      const fs = faces(layer);
      if (shadows && layer.height > 0.01 && clipId) {
        const sg = el("g", { "clip-path": `url(#${clipId})`, transform: `translate(${f(shadowOff[0])} ${f(shadowOff[1])})` }, g);
        for (const face of fs) el("path", { d: pathD(face), fill: "#000", "fill-opacity": 0.22 * alpha }, sg);
      }
      for (const face of fs) el("path", { d: pathD(face), fill: color, "fill-opacity": alpha < 1 ? alpha : undefined }, g);
    } else {
      const w = layer.lineWidth || 1;
      for (const s of strokes(layer))
        if (s.points.length >= 2)
          el("path", { d: pathD(s.points, s.closed), fill: "none", stroke: color, "stroke-opacity": alpha < 1 ? alpha : undefined,
            "stroke-width": w, "stroke-linecap": "butt", "stroke-linejoin": "miter", "stroke-miterlimit": 10 }, g);
    }
  }
  // Face outlines go on after every fill and line, as one network with the hull outline: edges on the hull are left
  // to it, and a face's outline is cut where a later opaque face covers it (ShipPainter.DrawPart).
  const faceSets = layers.map((l) => (l.kind === "fill" ? faces(l) : null));
  const d = [];
  layers.forEach((layer, i) => {
    if (layer.kind !== "fill" || !layer.outline) return;
    const covers = [];
    for (let j = i + 1; j < layers.length; j++) if (faceSets[j] && layers[j].opacity >= 0.99) covers.push(...faceSets[j]);
    for (const face of faceSets[i])
      for (const c of uncovered(faceOutline(face, poly), covers)) if (c.points.length >= 2) d.push(pathD(c.points, c.closed));
  });
  if (d.length)
    el("path", { d: d.join(""), fill: "none", stroke: STYLE.outline, "stroke-opacity": STYLE.faceAlpha,
      "stroke-width": STYLE.faceWidth, "stroke-linejoin": "miter", "stroke-linecap": "butt", "stroke-miterlimit": 10 }, g);
  if (poly.length >= 3 && outlineWidth > 0)
    el("path", { d: pathD(poly), fill: "none", stroke: STYLE.outline, "stroke-width": outlineWidth, "stroke-linejoin": "miter", "stroke-miterlimit": 10 }, g);
  return poly;
}

function bounds(polys) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of polys) for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
}
const apply = (m, t, [x, y]) => [m[0] * x + m[2] * y + t[0], m[1] * x + m[3] * y + t[1]];

/**
 * Assembled ship (nose up). build = { body, head, wing } part records; paint = { body, head, wing }, each
 * { primary, secondary } (one { primary, secondary } paints every part). Returns an <svg> sized to the ship with `pad` metres around it.
 */
export function shipSvg(build, paint, { pad = 6, shadows = true, idPrefix = "" } = {}) {
  const slot = (k) => (paint && paint[k]) || paint;
  const svg = el("svg", { xmlns: NS, role: "img" });
  const body = build.body;
  if (!body) return svg;
  const defs = el("defs", {}, svg);
  const filterId = "ds" + idPrefix + ++uid;
  const filter = el("filter", { id: filterId, x: "-20%", y: "-20%", width: "140%", height: "140%" }, defs);
  el("feDropShadow", { dx: 0.9, dy: 1.4, stdDeviation: 0.9, "flood-color": "#000", "flood-opacity": 0.55 }, filter);
  // Screen = rotate(-90°) of ship space: (x, y) -> (y, -x).
  const R = [0, -1, 1, 0];
  const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3]];
  const screenPolys = [];
  const layerGroup = () => el("g", { transform: "rotate(-90)" }, el("g", { filter: shadows ? `url(#${filterId})` : undefined }, svg));

  const b = body.shape;
  const wing = build.wing, head = build.head;
  if (wing && wing.shape) {
    const wg = layerGroup();
    for (const side of [-1, 1]) {
      // translate(wingX, side*wingY) scale(1, -side) translate(-anchorX, -anchorY)
      const s = wing.shape;
      const g = el("g", { transform: `translate(${b.wingX} ${side * b.wingY}) scale(1 ${-side}) translate(${-s.anchorX} ${-s.anchorY})` }, wg);
      const local = [1, 0, 0, -side];
      const poly = drawPart(g, { points: s.points, mirror: false, layers: wing.layers, colors: slot("wing"), matrix: mul(R, local), shadows });
      screenPolys.push(poly.map((p) => apply(R, [0, 0], [b.wingX + p[0] - s.anchorX, side * b.wingY - side * (p[1] - s.anchorY)])));
    }
  }
  {
    const bg = layerGroup();
    const poly = drawPart(bg, { points: b.points, mirror: b.mirror, layers: body.layers, colors: slot("body"), matrix: R, shadows });
    screenPolys.push(poly.map((p) => apply(R, [0, 0], p)));
  }
  if (head && head.shape) {
    const hs = head.shape;
    const hg = el("g", { transform: `translate(${b.headX - hs.anchorX} 0)` }, layerGroup());
    const poly = drawPart(hg, { points: hs.points, mirror: hs.mirror, layers: head.layers, colors: slot("head"), matrix: R, shadows });
    screenPolys.push(poly.map((p) => apply(R, [0, 0], [p[0] + b.headX - hs.anchorX, p[1]])));
  }
  const bb = bounds(screenPolys);
  const w = bb.x1 - bb.x0 + pad * 2, h = bb.y1 - bb.y0 + pad * 2;
  svg.setAttribute("viewBox", `${f(bb.x0 - pad)} ${f(bb.y0 - pad)} ${f(w)} ${f(h)}`);
  svg.dataset.width = w;
  svg.dataset.height = h;
  return svg;
}

/** One part on its own for the part lists: wings as authored (pointing right), bodies/heads mirrored, generators front-on. */
export function partSvg(part, colors, { pad = 3 } = {}) {
  const svg = el("svg", { xmlns: NS, "aria-hidden": "true" });
  const g = el("g", { transform: part.cat === "generator" ? undefined : "rotate(-90)" }, svg);
  let poly = [];
  const R = part.cat === "generator" ? [1, 0, 0, 1] : [0, -1, 1, 0];
  if (part.cat === "body") poly = drawPart(g, { points: part.shape.points, mirror: part.shape.mirror, layers: part.layers, colors, matrix: R, outlineWidth: 1.2 });
  else if (part.cat === "head") poly = drawPart(g, { points: part.shape.points, mirror: part.shape.mirror, layers: part.layers, colors, matrix: R, outlineWidth: 1 });
  else if (part.cat === "wing") poly = drawPart(g, { points: part.shape.points, mirror: false, layers: part.layers, colors, matrix: R, outlineWidth: 1 });
  else drawPart(g, { points: [], mirror: false, layers: part.layers, colors, matrix: R, outlineWidth: 0 });
  // Bounds: outline, or every face for a generator.
  let polys = poly.length ? [poly] : part.layers.flatMap((l) => (l.kind === "fill" ? faces(l) : strokes(l).map((s) => s.points)));
  polys = polys.map((p) => p.map((q) => apply(R, [0, 0], q)));
  const bb = bounds(polys);
  const size = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0) + pad * 2;
  const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
  svg.setAttribute("viewBox", `${f(cx - size / 2)} ${f(cy - size / 2)} ${f(size)} ${f(size)}`);
  return svg;
}
