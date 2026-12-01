// Ship classes: specs, deck grid, and the procedural high-detail ship builder.
// A ship is the player's "town hall": upgrading it adds deck areas (more grid cells), masts and attachments,
// and unlocks new assets and crew. Rival ships use the same classes.
import { T, DECK_Y, makeAsset } from './models.js';
import { Bk, shade, mix, SOLID, SAIL, LINE, windify } from './build.js';
import { ASSET } from './data.js';

const H_Q = 1.1, H_P = 2.1, H_F = 0.75;
// L, B = length / beam. qd, poop, fc = lengths of quarterdeck, poop deck and forecastle. masts: t = position along hull.
const RAW = [
  { tier: 1, name: 'Sloop', L: 18, B: 6.8, qd: 4, poop: 0, fc: 0, masts: [{ t: 0.55, h: 9.5, s: 2 }], cost: 0,
    adds: ['Main deck', 'Mainmast', "Captain's bridge"] },
  { tier: 2, name: 'Brigantine', L: 20, B: 8.0, qd: 4, poop: 0, fc: 3, masts: [{ t: 0.46, h: 10.5, s: 3 }, { t: 0.7, h: 9, s: 2 }], cost: 2000, secs: 30,
    adds: ['Forecastle deck', 'Foremast', 'Davits & rowboat', 'Gun deck'] },
  { tier: 3, name: 'Frigate', L: 24, B: 8.6, qd: 6, poop: 2, fc: 4, masts: [{ t: 0.47, h: 12, s: 3 }, { t: 0.7, h: 10.5, s: 3 }, { t: 0.3, h: 9.5, s: 2, spanker: true }], cost: 6000, secs: 45,
    adds: ['Poop deck', 'Mizzenmast', 'Stern gallery', 'Capstan'] },
  { tier: 4, name: 'Galleon', L: 26, B: 9.2, qd: 7, poop: 3, fc: 4, masts: [{ t: 0.48, h: 13.5, s: 3, tower: true }, { t: 0.7, h: 11.5, s: 3 }, { t: 0.31, h: 10.5, s: 2, spanker: true }], cost: 15000, secs: 60,
    adds: ['Extended poop deck', 'Observation tower', 'Quarter galleries', 'Stern lanterns'] },
  { tier: 5, name: "Man-o'-War", L: 30, B: 9.6, qd: 8, poop: 3, fc: 5, wing: [-2, 4, 1.6], masts: [{ t: 0.49, h: 15, s: 4, tower: true }, { t: 0.7, h: 13, s: 3 }, { t: 0.31, h: 11.5, s: 3, spanker: true }], cost: 35000, secs: 75,
    adds: ['Wing decks', 'Observation prow', 'Second gun deck'] },
  { tier: 6, name: 'Leviathan', L: 32, B: 10.2, qd: 9, poop: 4, fc: 5, wing: [-3, 5, 1.8], tower: true, masts: [{ t: 0.5, h: 16.5, s: 4, tower: true }, { t: 0.7, h: 14, s: 3 }, { t: 0.33, h: 12.5, s: 3 }, { t: 0.19, h: 9.5, s: 2, spanker: true }], cost: 80000, secs: 90,
    adds: ['Aft tower', 'Floating bow deck', 'Bonaventure mast', 'Gilded trim'] },
];
export const MAX_TIER = RAW.length;

function finalize(s) {
  s.x0 = -s.L / 2; s.x1 = s.L / 2;
  s.qdX = s.x0 + s.qd; s.poopX = s.poop ? s.x0 + s.poop : null;
  s.fcX = s.fc ? Math.round(s.x0 + s.L * 0.9) - s.fc : null;
  const prof = (x) => {                       // half-beam of the hull at deck level, 0..1
    const t = (x - s.x0) / s.L;
    if (t <= 0 || t >= 1) return t <= 0 ? 0.74 : 0.04;
    if (t < 0.4) return 0.74 + 0.26 * Math.sin(t / 0.4 * Math.PI / 2);
    if (t < 0.58) return 1;
    return Math.max(0.04, 1 - Math.pow((t - 0.58) / 0.42, 2.5));
  };
  s.hwHull = (x) => s.B / 2 * prof(x);
  s.inWing = (x) => !!s.wing && x >= s.wing[0] && x <= s.wing[1];
  s.hw = (x) => s.hwHull(x) + (s.inWing(x) ? s.wing[2] : 0);
  const lerp = (a, b, k) => a + (b - a) * Math.min(1, Math.max(0, k));
  s.deckH = (x) => {                          // deck height above the main deck; ramps are one unit long
    if (s.poopX != null) { if (x < s.poopX) return H_P; if (x < s.poopX + 1) return lerp(H_P, H_Q, x - s.poopX); }
    if (x < s.qdX) return H_Q;
    if (x < s.qdX + 1) return lerp(H_Q, 0, x - s.qdX);
    if (s.fcX != null) { if (x >= s.fcX) return H_F; if (x >= s.fcX - 1) return lerp(0, H_F, x - (s.fcX - 1)); }
    return 0;
  };
  s.areaOf = (x) => {
    if (s.poopX != null) { if (x < s.poopX) return 'poop'; if (x < s.poopX + 1) return null; }
    if (x < s.qdX) return 'quarter';
    if (x < s.qdX + 1) return null;
    if (s.fcX != null) { if (x >= s.fcX) return 'fore'; if (x >= s.fcX - 1) return null; }
    return 'main';
  };
  s.mastPos = s.masts.map(m => ({ ...m, x: Math.round(s.x0 + s.L * m.t - 0.5) + 0.5 }));
  s.bridge = { x: ((s.poopX != null ? s.poopX + 1 : s.x0) + s.qdX) / 2 - 0.2, z: 0 };
  s.hatch = { x: Math.round(s.mastPos[0].x + 2) + 0.5, z: 0 };
  s.capstan = s.tier >= 3 ? { x: s.qdX + 2.5, z: 0 } : null;
  // grid
  s.cells = new Map();
  for (let cx = Math.ceil(s.x0); cx < s.x1; cx++) {
    const area = s.areaOf(cx + 0.5); if (!area) continue;
    const lim = Math.min(s.hw(cx + 0.02), s.hw(cx + 0.98)) - 0.32, x = cx + 0.5;
    for (let cz = -8; cz < 8; cz++) {
      if (Math.max(Math.abs(cz), Math.abs(cz + 1)) > lim) continue;
      const z = cz + 0.5;
      const res = (x - s.bridge.x > -1.9 && x - s.bridge.x < 2.9 && Math.abs(z) < 2) || s.mastPos.some(m => Math.abs(m.x - x) < 0.1 && Math.abs(z) < 1) ||
        (Math.abs(s.hatch.x - x) < 0.1 && Math.abs(z) < 1) || (s.capstan && Math.abs(s.capstan.x - x) < 0.1 && Math.abs(z) < 1);
      s.cells.set(cx + ',' + cz, { cx, cz, x, z, y: DECK_Y + s.deckH(x), area, res, edge: Math.max(Math.abs(cz), Math.abs(cz + 1)) + 1 > lim });
    }
  }
  s.free = [...s.cells.values()].filter(c => !c.res).length;
  // walkable extent for crews in battle
  const xs = [...s.cells.values()].map(c => c.cx);
  s.wx0 = Math.min(...xs) + 0.3; s.wx1 = Math.max(...xs) + 0.7;
  return s;
}
export const SHIPS = RAW.map(finalize);
export const shipSpec = (tier) => SHIPS[Math.min(MAX_TIER, Math.max(1, tier)) - 1];
/** Clamp a point to the walkable deck of a ship (ship-local coords). */
export function clampDeck(s, p) {
  p.x = Math.min(s.wx1, Math.max(s.wx0, p.x));
  const lim = Math.max(0.3, s.hw(p.x) - 0.55);
  p.z = Math.min(lim, Math.max(-lim, p.z));
  return p;
}

// ---------------- layout helpers (grid placement) ----------------
export const sizeOf = (id) => ASSET[id]?.size || 1;
export function entryPos(s, e) {
  const n = sizeOf(e.id), c = s.cells.get(e.cx + ',' + e.cz);
  return { x: e.cx + n / 2, z: e.cz + n / 2, y: c ? c.y : DECK_Y };
}
export function fits(s, layout, id, cx, cz, ignore) {
  const n = sizeOf(id); let area = null;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const c = s.cells.get((cx + i) + ',' + (cz + j));
    if (!c || c.res || (area && c.area !== area)) return false;
    area = c.area;
  }
  for (const e of layout) {
    if (e === ignore) continue;
    const m = sizeOf(e.id);
    if (cx < e.cx + m && e.cx < cx + n && cz < e.cz + m && e.cz < cz + n) return false;
  }
  return true;
}
/** Finds a free spot. Guns like the rails, everything else the middle of the deck. */
export function findSpot(s, layout, id, rnd = Math.random) {
  const gun = ASSET[id].kind === 'gun', out = [];
  for (const c of s.cells.values()) if (fits(s, layout, id, c.cx, c.cz)) out.push({ c, score: (gun ? -Math.abs(c.z) : Math.abs(c.z)) + (c.area === 'main' ? 0 : 0.8) + rnd() * 1.5 });
  if (!out.length) return null;
  out.sort((a, b) => a.score - b.score);
  return { cx: out[0].c.cx, cz: out[0].c.cz };
}
export function autoLayout(tier, ids) {
  const s = shipSpec(tier), layout = [];
  for (const id of [...ids].sort((a, b) => sizeOf(b) - sizeOf(a))) { const p = findSpot(s, layout, id); if (p) layout.push({ u: layout.length + 1, id, ...p }); }
  return layout;
}

// ---------------- ship builder (geometry helpers live in build.js) ----------------
const WOOD = '#d9a55f', WOOD2 = '#cf9850', DARK = '#3a2a1c', IRON = '#2c3138', GLASS = '#ffe28a', GOLD = '#ffc93c';

function buildMast(pal, s, m, tier, mode, mats) {
  // every sail is built both set and furled; setSails() shows one or the other. sail = pennant only.
  const G = new T.Group(), b = new Bk(), sail = new Bk(), sLow = new Bk(), sUp = new Bk(), fLow = new Bk(), fUp = new Bk(), h = m.h, wood = '#7a5230';
  b.strut([0, 0, 0], [0, h * 0.62, 0], 0.26, 0.19, wood, 8); b.strut([0, h * 0.6, 0], [0, h, 0], 0.16, 0.08, wood, 6);
  b.disc(0, 0.25, 0, 0.42, 0.5, pal.trim, 8); b.disc(0, 0.55, 0, 0.36, 0.1, IRON, 8);
  const topY = h * 0.6;
  b.disc(0, topY, 0, m.tower ? 0.95 : 0.6, 0.12, WOOD2, 10);
  if (m.tower) { for (let i = 0; i < 8; i++) { const g = i / 8 * Math.PI * 2; b.strut([Math.cos(g) * 0.88, topY, Math.sin(g) * 0.88], [Math.cos(g) * 0.88, topY + 0.55, Math.sin(g) * 0.88], 0.035, 0.035, wood, 4); } b.disc(0, topY + 0.55, 0, 0.93, 0.07, pal.trim, 10); }
  let y = 2.9; const pts = [];
  for (let i = 0; i < m.s; i++) {
    const w = (s.B * 1.12 - i * s.B * 0.17), sh = (h - 3.6) / m.s * (1 - i * 0.06);
    b.strut([0.12, y + sh, -w / 2 - 0.3], [0.12, y + sh, w / 2 + 0.3], 0.075, 0.075, wood, 5);
    { const fb = i === 0 ? fLow : fUp; fb.strut([0.12, y + sh - 0.2, -w * 0.46], [0.12, y + sh - 0.2, w * 0.46], 0.17, 0.17, mix(pal.sail, '#cfc3a8', 0.3), 6); for (let k = -2; k <= 2; k++) fb.box(0.12, y + sh - 0.2, k * w * 0.2, 0.4, 0.4, 0.06, '#7a5230'); }
    b.strut([0.12, y + 0.08, -w * 0.47], [0.12, y + 0.08, w * 0.47], 0.05, 0.05, wood, 5);
    const nx = 6, ny = 4, P = (ix, iy) => { const u = ix / nx - 0.5, v = iy / ny; return [0.2 + Math.cos(u * Math.PI) * (0.55 + s.B * 0.03) * Math.sin(v * Math.PI * 0.85 + 0.25), y + 0.1 + v * (sh - 0.1), u * w * (0.93 + 0.07 * v)]; };
    for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++) {
      const stripe = pal.stripe && (ix === 1 || ix === 4), emblem = i === 0 && iy >= 1 && iy <= 2 && (ix === 2 || ix === 3);
      (i === 0 ? sLow : sUp).quad(P(ix, iy), P(ix + 1, iy), P(ix + 1, iy + 1), P(ix, iy + 1), emblem ? mix(pal.sail, pal.flag, 0.75) : stripe ? mix(pal.sail, pal.stripe, 0.8) : pal.sail, 0.05);
    }
    y += sh + 0.25;
  }
  if (m.spanker) { const c = mix(pal.sail, '#d8c9a8', 0.4); b.strut([0, 2.2, 0], [-s.B * 0.62, 2.5, 0], 0.07, 0.05, wood, 5); b.strut([0, h * 0.56, 0], [-s.B * 0.45, h * 0.72, 0], 0.06, 0.04, wood, 5);
    sLow.quad([-0.15, 2.4, 0], [-s.B * 0.6, 2.6, 0.12], [-s.B * 0.44, h * 0.7, 0.12], [-0.15, h * 0.55, 0], c); }
  // pennant
  { const L = 1.6 + tier * 0.14, n = 6; for (let i = 0; i < n; i++) { const a = i / n, c = (i + 1) / n, ya = 0.25 * (1 - a), yc = 0.25 * (1 - c); sail.quad([-a * L, h - 0.3 + ya, 0], [-c * L, h - 0.3 + yc, 0], [-c * L, h - 0.3 - yc, 0], [-a * L, h - 0.3 - ya, 0], i % 2 ? shade(pal.flag, 0.9) : pal.flag); } }
  // shrouds + ratlines
  const hw = s.hwHull(m.x) * 0.96;
  for (const sd of [-1, 1]) {
    const a = [0, topY, sd * 0.3], feet = [-0.9, -0.3, 0.3, 0.9].map(dx => [dx, 0.55, sd * hw]);
    for (const f of feet) pts.push(...a, ...f);
    for (let k = 1; k <= 5; k++) { const q = k / 6, L = (f) => [a[0] + (f[0] - a[0]) * q, a[1] + (f[1] - a[1]) * q, a[2] + (f[2] - a[2]) * q]; pts.push(...L(feet[0]), ...L(feet[3])); }
  }
  const lines = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pts, 3)), LINE);
  const M = { sLow: sLow.mesh(mats.sail), sUp: sUp.mesh(mats.sail), fLow: fLow.mesh(mats.solid), fUp: fUp.mesh(mats.solid) };
  lines.material = mats.line; G.add(b.mesh(mats.solid), sail.mesh(mats.sail), lines, M.sLow, M.sUp, M.fLow, M.fUp);
  /** 'set' = all sails drawing, 'low' = courses furled (clear view of the deck, topsails still pulling), 'furled' = bare poles. */
  G.userData.setSails = (md) => { M.sLow.visible = md === 'set'; M.fLow.visible = md !== 'set'; M.sUp.visible = md !== 'furled'; M.fUp.visible = md === 'furled'; };
  G.userData.setSails(mode);
  return G;
}

/** Builds a ship of the given class in the given palette. Origin at the waterline amidships; bow toward +x. */
export function buildShip(pal, tier, { furled = false, sails = null, mastOpacity = 1 } = {}) {
  const mode = sails || (furled ? 'furled' : 'set');
  const s = shipSpec(tier), G = new T.Group(), b = new Bk();
  pal = { stripe: null, ...pal };
  const hullD = shade(pal.hull, 0.72), castle = mix(pal.hull, pal.trim, 0.22), bottom = '#6e3327', boot = '#f1e7cf', gilt = tier >= 6 ? GOLD : pal.trim;
  const step = 0.5, N = Math.round(s.L / step);
  const topY = (x) => { const t = (x - s.x0) / s.L; return s.inWing(x) ? DECK_Y + 0.06 : DECK_Y + s.deckH(x) + 0.58 + 0.3 * Math.pow(Math.abs(t - 0.5) * 2, 2.2); };
  const ring = (x) => {
    const t = (x - s.x0) / s.L, hw = s.hwHull(x), top = topY(x);
    const fb = t > 0.8 ? Math.pow((t - 0.8) / 0.2, 2) : 0, fs = t < 0.1 ? Math.pow((0.1 - t) / 0.1, 2) : 0;
    const Y = (y, bowK = 1, sternK = 0) => { let v = y + (DECK_Y - 0.45 - y) * fb * bowK; return v + (0.7 - v) * fs * sternK; };
    return [[top, hw * 1.0], [Math.min(top, DECK_Y + 0.5), hw * 1.0], [DECK_Y - 0.12, hw * 1.035], [DECK_Y - 0.5, hw * 1.045], [Y(0.95), hw * 1.0], [Y(0.2, 1, 0.5), hw * 0.9],
      [Y(-0.35, 1, 1), hw * 0.72], [Y(-1.0, 1, 1), hw * 0.32], [Y(-1.35, 1, 1), 0]].map(([y, z]) => [x, y, z]);
  };
  const bands = [castle, pal.hull, gilt, pal.hull, hullD, boot, bottom, bottom];
  let prev = ring(s.x0);
  for (let i = 1; i <= N; i++) {
    const x = s.x0 + i * step, cur = ring(x);
    for (let j = 0; j < 8; j++) for (const sd of [1, -1]) {
      const m = (p) => [p[0], p[1], p[2] * sd];
      b.quad(m(prev[j]), m(cur[j]), m(cur[j + 1]), m(prev[j + 1]), bands[j], j === 1 || j === 3 || j === 4 ? 0.07 : 0.03);
    }
    // inner bulwark + cap rail
    if (!s.inWing(x - step / 2)) for (const sd of [1, -1]) {
      const xa = x - step, da = DECK_Y + s.deckH(xa), db = DECK_Y + s.deckH(x), za = s.hwHull(xa), zb = s.hwHull(x), ta = topY(xa), tb = topY(x);
      b.quad([xa, da, za * 0.93 * sd], [x, db, zb * 0.93 * sd], [x, tb, zb * 0.93 * sd], [xa, ta, za * 0.93 * sd], shade(WOOD2, 0.82));
      b.quad([xa, ta + 0.02, za * 0.9 * sd], [x, tb + 0.02, zb * 0.9 * sd], [x, tb + 0.02, zb * 1.03 * sd], [xa, ta + 0.02, za * 1.03 * sd], gilt);
    }
    prev = cur;
  }
  // transom
  const st = ring(s.x0), tw = s.hwHull(s.x0), tt = topY(s.x0);
  for (let j = 0; j < 8; j++) b.quad(st[j], [st[j][0], st[j][1], -st[j][2]], [st[j + 1][0], st[j + 1][1], -st[j + 1][2]], st[j + 1], j === 2 ? gilt : j < 4 ? castle : j < 5 ? hullD : bottom);
  b.quad([s.x0 + 0.12, DECK_Y + s.deckH(s.x0), -tw * 0.93], [s.x0 + 0.12, DECK_Y + s.deckH(s.x0), tw * 0.93], [s.x0 + 0.12, tt, tw * 0.93], [s.x0 + 0.12, tt, -tw * 0.93], shade(WOOD2, 0.82));
  b.box(s.x0 + 0.06, tt + 0.03, 0, 0.3, 0.08, tw * 2.08, gilt);
  const rows = tier >= 3 ? 2 : 1, nWin = Math.max(2, Math.floor(tw * 2 / 0.75));
  for (let r = 0; r < rows; r++) for (let i = 0; i < nWin; i++) {
    const z = (i - (nWin - 1) / 2) * (tw * 1.7 / nWin), y = DECK_Y + 0.45 + r * 0.95 - (rows - 1) * 0.3;
    b.box(s.x0 - 0.04, y, z, 0.08, 0.5, tw * 1.7 / nWin * 0.62, GLASS); b.box(s.x0 - 0.02, y, z, 0.06, 0.6, tw * 1.7 / nWin * 0.8, gilt);
  }
  b.box(s.x0 - 0.2, 0.1, 0, 0.5, 2.2, 0.14, hullD);                                           // rudder
  const nLan = tier >= 4 ? 3 : tier >= 2 ? 1 : 0;
  for (let i = 0; i < nLan; i++) { const z = (i - (nLan - 1) / 2) * tw * 0.75; b.strut([s.x0, tt, z], [s.x0 - 0.25, tt + 0.6, z], 0.04, 0.04, IRON, 4); b.box(s.x0 - 0.25, tt + 0.8, z, 0.26, 0.34, 0.26, GLASS); b.box(s.x0 - 0.25, tt + 1.02, z, 0.32, 0.08, 0.32, gilt); }
  if (tier >= 4) for (const sd of [1, -1]) { const z = s.hwHull(s.x0 + 1.2) * 1.06 * sd; b.box(s.x0 + 1.3, DECK_Y + 0.5, z, 2.2, 1.3, 0.5, castle); b.box(s.x0 + 1.3, DECK_Y + 1.2, z, 2.4, 0.12, 0.62, gilt); for (const dx of [-0.6, 0, 0.6]) b.box(s.x0 + 1.3 + dx, DECK_Y + 0.6, z + 0.26 * sd, 0.36, 0.5, 0.05, GLASS); }

  // decks (planked) + wing decks
  for (let i = 0; i < N; i++) {
    const xa = s.x0 + i * step, xb = xa + step, ya = DECK_Y + s.deckH(xa), yb = DECK_Y + s.deckH(xb), wa = s.hwHull(xa) * 0.93, wb = s.hwHull(xb) * 0.93;
    const raised = s.deckH(xa + 0.25) > 0.05, wmax = Math.max(wa, wb), ramp = Math.abs(ya - yb) > 0.01;
    for (let k = -Math.ceil(wmax / 0.5); k < Math.ceil(wmax / 0.5); k++) {
      const z0 = k * 0.5, z1 = z0 + 0.5, c = (a, w) => Math.max(-w, Math.min(w, a));
      if (Math.min(Math.abs(z0), Math.abs(z1)) > wmax) continue;
      const tone = ramp ? shade(WOOD2, (i % 2 ? 0.8 : 0.9)) : ((k & 1) ? WOOD : WOOD2);
      b.quad([xa, ya, c(z0, wa)], [xb, yb, c(z0, wb)], [xb, yb, c(z1, wb)], [xa, ya, c(z1, wa)], raised && !ramp ? mix(tone, '#e9c389', 0.35) : tone, 0.05);
    }
    if (ramp) b.box(xa + step / 2, (ya + yb) / 2 + 0.06, 0, 0.12, 0.1, Math.min(wa, wb) * 1.9, shade(WOOD2, 0.7));   // stair nosing
  }
  if (s.wing) for (const sd of [1, -1]) {
    const [w0, w1, ww] = s.wing, zi = s.hwHull((w0 + w1) / 2) * 0.9, zo = s.hwHull(w0) + ww;
    for (let x = w0; x < w1; x += 0.5) b.quad([x, DECK_Y, zi * sd], [x + 0.5, DECK_Y, zi * sd], [x + 0.5, DECK_Y, zo * sd], [x, DECK_Y, zo * sd], Math.round(x * 2) & 1 ? WOOD : WOOD2, 0.05);
    b.box((w0 + w1) / 2, DECK_Y - 0.16, (zi + zo) / 2 * sd + 0.25 * sd, w1 - w0, 0.3, zo - zi, shade(pal.hull, 0.9));
    b.box((w0 + w1) / 2, DECK_Y + 0.5, zo * sd, w1 - w0 + 0.1, 0.08, 0.12, gilt);
    for (let x = w0; x <= w1 + 0.01; x += 1) { b.box(x, DECK_Y + 0.25, zo * sd, 0.09, 0.5, 0.09, DARK); b.strut([x, DECK_Y - 0.3, zo * sd * 0.98], [x, DECK_Y - 1.3, s.hwHull(x) * 1.02 * sd], 0.07, 0.07, DARK, 4); }
    for (const x of [w0, w1]) b.box(x, DECK_Y + 0.28, (zo + s.hwHull(x)) / 2 * sd, 0.1, 0.5, zo - s.hwHull(x), gilt);
  }
  // gun decks: ports, lids and muzzles
  const hullZ = (x, y) => { const r = ring(x); for (let j = 0; j < 8; j++) if (y <= r[j][1] && y >= r[j + 1][1]) { const k = (r[j][1] - y) / (r[j][1] - r[j + 1][1] || 1); return r[j][2] + (r[j + 1][2] - r[j][2]) * k; } return r[4][2]; };
  for (let row = 0; row < (tier >= 5 ? 2 : 1); row++) for (let x = s.qdX - 1.5 + row; x < s.x0 + s.L * 0.8; x += 2) for (const sd of [1, -1]) {
    const y = DECK_Y - 1.0 - row * 0.85, z = hullZ(x, y) * sd;
    b.box(x, y, z, 0.6, 0.48, 0.1, '#1d1712'); b.box(x, y + 0.36, z + 0.12 * sd, 0.66, 0.08, 0.3, gilt);
    if (tier >= 2) b.strut([x, y, z], [x, y, z + 0.5 * sd], 0.12, 0.14, IRON, 6);
  }
  // bow: stem, bowsprit, figurehead, beak
  const bowTop = topY(s.x1 - 0.5), spr0 = [s.x1 - 1.6, bowTop + 0.1, 0], spr1 = [s.x1 + s.L * 0.2, bowTop + 1.9 + tier * 0.12, 0];
  b.strut([s.x1 - 0.9, -0.6, 0], [s.x1 + 0.35, bowTop + 0.2, 0], 0.16, 0.14, hullD, 5);
  b.strut(spr0, spr1, 0.2, 0.09, '#7a5230', 6);
  b.box(s.x1 + 0.55, bowTop + 0.05, 0, 0.5, 0.6, 0.4, GOLD); b.box(s.x1 + 0.8, bowTop + 0.5, 0, 0.36, 0.36, 0.36, GOLD); if (tier >= 3) b.strut([s.x1 + 0.9, bowTop + 0.5, 0], [s.x1 + 1.6, bowTop + 0.95, 0], 0.12, 0.02, GOLD, 5);
  if (tier >= 3) for (const sd of [1, -1]) b.strut([s.x1 - 2.2, bowTop, s.hwHull(s.x1 - 2.2) * sd], [s.x1 + 1.2, bowTop + 0.75, 0.1 * sd], 0.06, 0.05, gilt, 4);
  if (tier >= 5) { const px = s.x1 - 0.2, py = bowTop + 0.5; b.box(px, py, 0, 1.8, 0.1, 1.5, WOOD2); for (const z of [-0.75, 0.75]) { b.box(px, py + 0.3, z, 1.8, 0.07, 0.07, gilt); b.box(px + 0.85, py + 0.15, z, 0.07, 0.3, 0.07, DARK); } b.box(px + 0.9, py + 0.3, 0, 0.07, 0.07, 1.5, gilt); }
  if (tier >= 6) { const px = s.x1 + 2.6; b.box(px, DECK_Y - 0.2, 0, 2.6, 0.16, 2.2, WOOD2); b.box(px, DECK_Y - 0.5, 0, 2.2, 0.5, 1.6, hullD); for (const z of [-1.1, 1.1]) b.box(px, DECK_Y + 0.2, z, 2.6, 0.07, 0.07, GOLD); b.strut([px - 1.2, DECK_Y - 0.3, 0], [s.x1 - 0.5, DECK_Y - 0.6, 0], 0.1, 0.1, IRON, 4); }
  for (const sd of [1, -1]) { const ax = s.x1 - s.L * 0.13, az = hullZ(ax, DECK_Y - 0.6) * sd + 0.08 * sd; b.strut([ax, DECK_Y - 0.2, az], [ax, DECK_Y - 1.1, az], 0.05, 0.05, IRON, 4); b.strut([ax - 0.3, DECK_Y - 1.05, az], [ax + 0.3, DECK_Y - 1.05, az], 0.05, 0.05, IRON, 4); }   // anchors
  // deck fittings: hatch grating, capstan, belfry
  const hy = DECK_Y + s.deckH(s.hatch.x);
  b.box(s.hatch.x, hy + 0.06, 0, 0.95, 0.12, 1.9, DARK); for (let i = -3; i <= 3; i++) b.box(s.hatch.x, hy + 0.14, i * 0.26, 0.85, 0.04, 0.07, shade(WOOD2, 0.75));
  if (s.capstan) { b.disc(s.capstan.x, DECK_Y + 0.35, 0, 0.3, 0.7, '#7a5230', 8); b.disc(s.capstan.x, DECK_Y + 0.72, 0, 0.4, 0.1, gilt, 8); for (let i = 0; i < 4; i++) { const g = i * Math.PI / 2; b.strut([s.capstan.x, DECK_Y + 0.55, 0], [s.capstan.x + Math.cos(g) * 0.85, DECK_Y + 0.55, Math.sin(g) * 0.85], 0.04, 0.04, DARK, 4); } }
  // davits & rowboat
  if (tier >= 2) { const sd = -1, x = s.x0 + 2.2, z = s.hwHull(x) * 1.06 * sd, y = DECK_Y + H_Q; for (const dx of [-0.8, 0.8]) { b.strut([x + dx, y, z * 0.95], [x + dx, y + 1.0, z], 0.05, 0.05, IRON, 4); b.strut([x + dx, y + 1.0, z], [x + dx, y + 0.9, z + 0.8 * sd], 0.05, 0.05, IRON, 4); }
    b.strut([x - 1.3, y + 0.2, z + 0.8 * sd], [x + 1.3, y + 0.2, z + 0.8 * sd], 0.34, 0.2, mix(pal.hull, '#ffffff', 0.25), 6); b.box(x, y + 0.42, z + 0.8 * sd, 2.2, 0.06, 0.5, WOOD2); }
  // jibs
  const sail = new Bk(), fm = s.mastPos.reduce((a, m) => m.x > a.x ? m : a);
  const fy = DECK_Y + s.deckH(fm.x);
  for (let i = 0; i < (tier >= 3 ? 2 : 1); i++) { const k = 1 - i * 0.3; sail.tri([spr0[0] + (spr1[0] - spr0[0]) * k, spr0[1] + (spr1[1] - spr0[1]) * k + 0.1, 0], [fm.x + 0.3, fy + fm.h * (0.82 - i * 0.2), 0], [fm.x + 0.8, fy + 2.6, 0.02], mix(pal.sail, '#d8c9a8', 0.25 + i * 0.2)); }
  const jib = sail.mesh(SAIL); G.add(b.mesh(), jib);
  const stay = [...spr1, fm.x, fy + fm.h * 0.95, 0]; for (let i = 0; i < s.mastPos.length - 1; i++) { const a = s.mastPos[i], c = s.mastPos[i + 1]; stay.push(a.x, DECK_Y + s.deckH(a.x) + a.h * 0.95, 0, c.x, DECK_Y + s.deckH(c.x) + c.h * 0.95, 0); }
  G.add(new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(stay, 3)), LINE));
  // ghosted rigging keeps the deck readable in battle
  const ghost = (m, o) => { const c = m.clone(); c.transparent = true; c.opacity = o; c.depthWrite = false; return m === SAIL ? windify(c) : c; };
  const mats = mastOpacity < 1 ? { solid: ghost(SOLID, mastOpacity), sail: ghost(SAIL, mastOpacity), line: ghost(LINE, mastOpacity * 0.6) } : { solid: SOLID, sail: SAIL, line: LINE };
  const masts = s.mastPos.map(m => { const g = buildMast(pal, s, m, tier, mode, mats); g.position.set(m.x, DECK_Y + s.deckH(m.x), 0); G.add(g); return g; });
  const setSails = (md) => { masts.forEach(g => g.userData.setSails(md)); jib.visible = md === 'set'; };
  setSails(mode);
  G.userData = { spec: s, masts, setSails, mastMats: mastOpacity < 1 ? mats : null };
  return G;
}

/** Bridge model, scaled to the class (becomes the aft tower on the top class). */
export function makeBridge(pal, tier) {
  const s = shipSpec(tier), g = makeAsset('bridge', pal), k = Math.min(1.25, 0.8 + s.B * 0.045);
  g.scale.set(k, s.tower ? k * 1.7 : k, k);
  g.position.set(s.bridge.x, DECK_Y + s.deckH(s.bridge.x) + 0.02, 0);
  return g;
}
/** A ship with its bridge and laid-out assets, for the harbour and scouting views. */
export function dressShip(pal, tier, layout, { traps = true, furled = false, sails = null } = {}) {
  const ship = buildShip(pal, tier, { furled, sails }), s = ship.userData.spec, meshes = new Map();
  ship.userData.bridge = makeBridge(pal, tier); ship.add(ship.userData.bridge);
  for (const e of layout) {
    const a = ASSET[e.id]; if (!a || (a.kind === 'trap' && !traps)) continue;
    const p = entryPos(s, e), m = makeAsset(a.model, pal); m.position.set(p.x, p.y + 0.02, p.z);
    m.scale.setScalar(sizeOf(e.id) > 1 ? 1.7 : 1); m.rotation.y = faceOut(p.z);
    ship.add(m); meshes.set(e.u, m);
  }
  ship.userData.assetMeshes = meshes;
  return ship;
}
/** Round colliders for a ship's fixed fittings (bridge, helm, masts, capstan), in ship-local coordinates. */
export function fixedObstacles(s) {
  const k = Math.min(1.25, 0.8 + s.B * 0.045), o = [];
  for (const z of [-0.78, 0.78]) o.push({ x: s.bridge.x, z: z * k, r: 1.05 * k });
  o.push({ x: s.bridge.x + 2.1 * k, z: 0, r: 0.3 });
  for (const m of s.mastPos) o.push({ x: m.x, z: 0, r: 0.34 });
  if (s.capstan) o.push({ x: s.capstan.x, z: 0, r: 0.4 });
  return o;
}
export const bridgeScale = (s) => Math.min(1.25, 0.8 + s.B * 0.045);
export const faceOut = (z) => z > 0.6 ? 0 : z < -0.6 ? Math.PI : Math.PI / 2;
/** Flat overlay of deck cells (placement grid, capture zones). */
export function cellsMesh(cells, hex, opacity = 0.3, inset = 0.05) {
  const p = [];
  for (const c of cells) { const y = c.y + 0.09, a = c.cx + inset, b2 = c.cx + 1 - inset, d = c.cz + inset, e = c.cz + 1 - inset; p.push(a, y, d, b2, y, d, b2, y, e, a, y, d, b2, y, e, a, y, e); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  return new T.Mesh(g, new T.MeshBasicMaterial({ color: hex, transparent: true, opacity, depthWrite: false, side: T.DoubleSide }));
}
