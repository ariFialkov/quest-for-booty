// Procedural low-poly models: world, ships, pirates, deck assets. No external art needed.
import * as T from '../vendor/three.module.min.js';
import { Bk, shade, mix } from './build.js';

const mats = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!mats.has(key)) mats.set(key, new T.MeshLambertMaterial({ color, flatShading: true, ...opts }));
  return mats.get(key);
}
const geo = {
  box: new T.BoxGeometry(1, 1, 1),
  sph: new T.SphereGeometry(1, 10, 8),
  cyl: new T.CylinderGeometry(1, 1, 1, 10),
  cone: new T.ConeGeometry(1, 1, 8),
};
function m(g, color, sx, sy, sz, x = 0, y = 0, z = 0, parent) {
  const mesh = new T.Mesh(geo[g], typeof color === 'string' ? mat(color) : color);
  mesh.scale.set(sx, sy, sz); mesh.position.set(x, y, z);
  if (parent) parent.add(mesh);
  return mesh;
}
export const DECK_Y = 2.2;
export const WOOD = '#c98d4f', WOOD_D = '#8a5a2b', WOOD_L = '#e3b577', IRON = '#39424e', ROPE = '#d9c38c';

// ---------------- World ----------------
export function makeWorld() {
  const scene = new T.Scene();
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2f9bff'); gr.addColorStop(0.55, '#7fd3ff'); gr.addColorStop(1, '#d8f6ff');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const sky = new T.CanvasTexture(c); sky.colorSpace = T.SRGBColorSpace;
  scene.background = sky;
  scene.fog = new T.Fog('#c9f1ff', 90, 330);
  scene.add(new T.HemisphereLight('#ffffff', '#3fb6c9', 1.5));
  const sun = new T.DirectionalLight('#fff3d6', 2.0); sun.position.set(30, 60, 25); scene.add(sun);

  // ---- the sea: a sum of rolling swells, displaced on the GPU. The same waves are evaluated in JS (waveH)
  //      so ships can ride them, and the whole sea scrolls under the ships to show their speed. ----
  const WAVES = [[0.3, 29, 0.34, 1.1], [-0.55, 17, 0.2, 1.5], [1.25, 11, 0.1, 2.0], [-1.4, 47, 0.24, 0.8]].map(([a, wl, amp, sp]) => ({ dx: Math.cos(a), dz: Math.sin(a), k: 6.2832 / wl, amp, sp }));
  const uT = { value: 0 }, uOff = { value: new T.Vector2() }, fl = (n) => n.toFixed(4);
  const NS = 230, seaGeo = new T.PlaneGeometry(2, 2, NS, NS); seaGeo.rotateX(-Math.PI / 2);
  { const p = seaGeo.attributes.position, w = (v) => Math.sign(v) * Math.pow(Math.abs(v), 1.7) * 340; for (let i = 0; i < p.count; i++) { p.setX(i, w(p.getX(i))); p.setZ(i, w(p.getZ(i))); } }   // fine mesh near the ships, coarse toward the horizon
  const seaMat = new T.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
  seaMat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = uT; sh.uniforms.uOff = uOff;
    sh.vertexShader = 'uniform float uT; uniform vec2 uOff; varying float vH; varying vec2 vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
      vec2 wp = position.xz + uOff; float hh = 0.0; vec2 dd = vec2(0.0);
      ${WAVES.map(w => `{ float f = ${fl(w.k)} * (${fl(w.dx)} * wp.x + ${fl(w.dz)} * wp.y) - ${fl(w.sp)} * uT; hh += ${fl(w.amp)} * sin(f); dd += vec2(${fl(w.dx)}, ${fl(w.dz)}) * ${fl(w.amp * 0.8)} * cos(f); }`).join('\n')}
      transformed.y += hh; transformed.xz += dd; vH = hh; vW = wp + dd;`);
    sh.fragmentShader = 'uniform float uT; varying float vH; varying vec2 vW;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float hN = clamp(vH / 0.72 * 0.5 + 0.5, 0.0, 1.0);
      vec3 seaC = mix(vec3(0.004, 0.2, 0.4), vec3(0.01, 0.5, 0.62), smoothstep(0.0, 0.7, hN));
      seaC = mix(seaC, vec3(0.2, 0.78, 0.8), smoothstep(0.62, 1.0, hN));
      float nz = sin(vW.x * 1.7 + uT * 0.9) * sin(vW.y * 1.3 - uT * 0.7) + sin((vW.x + vW.y) * 0.6 + uT * 0.5) * 0.5;
      seaC = mix(seaC, vec3(1.0), smoothstep(0.8, 1.04, hN + nz * 0.09) * 0.8);                     // foam on the crests
      diffuseColor.rgb = seaC;`);
  };
  scene.add(new T.Mesh(seaGeo, seaMat));
  const deep = m('box', mat('#0b7fa6'), 700, 1, 700, 0, -2.8, 0, scene); deep.material.fog = true;
  let speed = 0, wantSpeed = 0, lastT = 0;
  /** Height of the sea surface at a point. The swells also push the water sideways (which is what sharpens the
   *  crests), so the surface above (x, z) comes from a slightly different patch of water: solve for it. */
  const waveH = (x, z, t = uT.value) => {
    const ox = x + uOff.value.x; let px = ox, pz = z, h = 0;
    for (let it = 0; it < 3; it++) {
      let ddx = 0, ddz = 0; h = 0;
      for (const w of WAVES) { const f = w.k * (w.dx * px + w.dz * pz) - w.sp * t, a = w.amp * 0.8 * Math.cos(f); h += w.amp * Math.sin(f); ddx += w.dx * a; ddz += w.dz * a; }
      if (it < 2) { px = ox - ddx; pz = z - ddz; }
    }
    return h;
  };
  /** Float a ship on the swell: heave, pitch and roll from the water under its bow, stern and beams. Bow is +x. */
  function ride(ship, L, B, k = 1, extraRoll = 0) {
    const c = Math.cos(ship.rotation.y), sn = Math.sin(ship.rotation.y), px = ship.position.x, pz = ship.position.z, a = L * 0.36, bb = B * 0.42;
    const hb = waveH(px + c * a, pz - sn * a), hs = waveH(px - c * a, pz + sn * a), hr = waveH(px + sn * bb, pz + c * bb), hl = waveH(px - sn * bb, pz - c * bb);
    ship.position.y = (hb + hs + hr + hl) / 4 * 0.7 * k;
    ship.rotation.z = Math.atan2(hb - hs, a * 2) * 0.9 * k; ship.rotation.x = Math.atan2(hr - hl, bb * 2) * 0.55 * k + extraRoll;
  }
  // foam and spray thrown up by moving hulls
  const foamG = new T.CircleGeometry(1, 12); foamG.rotateX(-Math.PI / 2); const sprayG = new T.SphereGeometry(1, 6, 4), live = [], pool = [];
  function emit(x, z, o) {
    let p = pool.pop();
    if (!p) { if (live.length > 420) return; p = { foam: new T.Mesh(foamG, new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false })), spray: null }; p.spray = new T.Mesh(sprayG, p.foam.material); scene.add(p.foam, p.spray); }
    Object.assign(p, { x, z, y: o.y || 0, vx: o.vx || 0, vz: o.vz || 0, vy: o.vy || 0, air: !!o.vy, life: o.life, max: o.life, size: o.size, grow: o.grow ?? 1.4 }); live.push(p);
  }
  // ---- wakes: each moving hull lays three foam ribbons on the water: a V that splits at the stem and spreads
  //      and thins as it trails aft, and a churned strip from the stern. Ribbons are anchored to the water, so
  //      they stream away behind the ship and bend when she turns. ----
  const NP = 60, COLS = 3, STRIPS = 3, wakes = new Set();
  const wakeMat = new T.ShaderMaterial({ uniforms: { uT, uOff }, transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: 'attribute float aA; varying float vA; varying vec2 vP; uniform vec2 uOff; void main() { vA = aA; vP = position.xz + uOff; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vA; varying vec2 vP; uniform float uT; void main() { float n = 0.5 + 0.27 * sin(vP.x * 1.9 + uT * 1.3) * sin(vP.y * 2.3 - uT * 1.1) + 0.23 * sin(vP.x * 0.8 - vP.y * 1.2 + uT * 0.7); float lace = smoothstep(0.42 - vA * 0.6, 0.86 - vA * 0.6, n); gl_FragColor = vec4(vec3(1.0), clamp(vA * lace * 1.15 + vA * vA * 0.45, 0.0, 1.0)); }' });
  function newWake() {
    const g = new T.BufferGeometry(), nv = STRIPS * NP * COLS, idx = [];
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(nv * 3), 3)); g.setAttribute('aA', new T.BufferAttribute(new Float32Array(nv), 1));
    for (let st = 0; st < STRIPS; st++) for (let i = 0; i < NP - 1; i++) for (let c = 0; c < COLS - 1; c++) { const a = (st * NP + i) * COLS + c, b = a + COLS; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    g.setIndex(idx);
    const mesh = new T.Mesh(g, wakeMat); mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh);
    const w = { mesh, tr: [[], [], []], last: 0, seen: 0, head: null }; wakes.add(w); return w;
  }
  /** Rebuild a wake's ribbons from its trail points (newest first). head = where the hull is right now. */
  function drawWake(w, now) {
    const pos = w.mesh.geometry.attributes.position.array, al = w.mesh.geometry.attributes.aA.array; let alive = false;
    for (let st = 0; st < STRIPS; st++) {
      const pts = w.head ? [w.head[st], ...w.tr[st]] : w.tr[st], stern = st === 2, life = stern ? 7.5 : 6;
      while (w.tr[st].length && now - w.tr[st][w.tr[st].length - 1].t > life) w.tr[st].pop();
      for (let i = 0; i < NP; i++) {
        const q = pts[Math.min(i, pts.length - 1)], o = ((st * NP + i) * COLS) * 3, oa = (st * NP + i) * COLS;
        if (!q || i >= pts.length) { for (let c = 0; c < COLS; c++) { al[oa + c] = 0; if (q) { pos[o + c * 3] = q.x - uOff.value.x; pos[o + c * 3 + 1] = 0; pos[o + c * 3 + 2] = q.z; } } continue; }
        alive = true;
        const age = Math.max(0, now - q.t), k = age / life, f = Math.pow(Math.max(0, 1 - k), stern ? 1.25 : 1.6);
        // the V arms drift outward as they age; every ribbon widens and thins
        const cx = q.x - uOff.value.x + q.nx * q.vs * age, cz = q.z + q.nz * q.vs * age, hw = stern ? q.w * (0.75 + Math.min(1, age * 2) * 0.25 + age * 0.14) : 0.14 + q.w * Math.min(1, age * 1.6) * (1 + age * 0.55);
        const a0 = Math.min(1, q.i * f * (stern ? 0.7 + 0.5 * Math.exp(-age * 0.8) : 0.8 + 0.6 * Math.exp(-age * 1.4)));
        for (let c = 0; c < COLS; c++) { const u = c - 1, x = cx + q.nx * hw * u, z = cz + q.nz * hw * u; pos[o + c * 3] = x; pos[o + c * 3 + 1] = waveH(x, z) + 0.1; pos[o + c * 3 + 2] = z; al[oa + c] = u === 0 ? a0 : stern ? a0 * 0.12 : (u > 0 ? a0 * 0.85 : 0); }   // the arms have a crisp outer edge and feather inward; the stern trail feathers both ways
      }
    }
    w.mesh.geometry.attributes.position.needsUpdate = true; w.mesh.geometry.attributes.aA.needsUpdate = true;
    return alive;
  }
  let frame = 0;
  /** Call every frame for a ship that is under way. extra = her own speed on top of the sea's flow. Bow is +x. */
  function wake(ship, L, B, dt, extra = 0) {
    const u = ship.userData, w = u.wakeObj || (u.wakeObj = newWake()), rel = speed + extra, now = uT.value, R = Math.random;
    const c = Math.cos(ship.rotation.y), sn = -Math.sin(ship.rotation.y), lx = -sn, lz = c, P = ship.position, sc = ship.scale.x;
    const inten = rel < 0.4 ? 0 : Math.min(1.15, 0.5 + rel / 9), bx = P.x + c * (L * 0.5 - 0.4) * sc, bz = P.z + sn * (L * 0.5 - 0.4) * sc, sx = P.x - c * L * 0.47 * sc, sz = P.z - sn * L * 0.47 * sc;
    const mk = (x, z, nx, nz, vs, ww) => ({ x: x + uOff.value.x, z, nx, nz, vs, w: ww, i: inten, t: now });
    // port arm, starboard arm (normals swept a little aft), stern strip
    const sw = 0.36, an = (sd) => { const nx = lx * sd - c * sw, nz = lz * sd - sn * sw, l = Math.hypot(nx, nz); return [nx / l, nz / l]; };
    const [pnx, pnz] = an(-1), [snx, snz] = an(1), vs = 0.5 + rel * 0.3;
    w.head = [mk(bx, bz, pnx, pnz, vs, 0.75 * sc), mk(bx, bz, snx, snz, vs, 0.75 * sc), mk(sx, sz, lx, lz, 0, B * 0.4 * sc)];
    if (now - w.last > 0.085) { w.last = now; for (let i = 0; i < 3; i++) { w.tr[i].unshift({ ...w.head[i] }); if (w.tr[i].length > NP - 1) w.tr[i].pop(); } }
    w.seen = frame; drawWake(w, now);
    // spray off the stem: a steady curl at speed, and a burst each time the bow drives into a crest
    const hb = waveH(bx, bz), up = hb > 0.22;
    let n = rel > 3 ? rel * rel * dt * 0.09 : 0; if (up && !u.bowUp && rel > 3) n += 5 + rel * 0.9; u.bowUp = up;
    u.spr = (u.spr || 0) + n;
    while (u.spr >= 1) { u.spr -= 1; const sd = R() < 0.5 ? 1 : -1, k = 0.6 + R() * 0.8;
      emit(bx + lx * sd * 0.25, bz + lz * sd * 0.25, { y: hb + 0.2, vy: (1.6 + R() * 2.6) * Math.min(1.3, rel / 7), vx: lx * sd * (1.2 + R() * 2.4) * k - c * 0.6, vz: lz * sd * (1.2 + R() * 2.4) * k - sn * 0.6, size: 0.05 + R() * 0.09, life: 0.9 + R() * 0.5, grow: 0 }); }
    // a little wash along the hull sides
    u.wk = (u.wk || 0) + rel * dt * 0.9;
    while (u.wk >= 1) { u.wk -= 1; const sd = R() < 0.5 ? 1 : -1, a = (R() - 0.5) * L * 0.8 * sc, b2 = sd * (B * 0.5 + 0.2) * sc; emit(P.x + c * a + lx * b2, P.z + sn * a + lz * b2, { vx: lx * sd * 0.5, vz: lz * sd * 0.5, size: 0.14 + R() * 0.16, life: 1 + R() * 0.8 }); }
  }
  // ---- the world sliding past: archipelagos of varied islands on both sides, flotsam close by, sails on the horizon ----
  const R = Math.random, pickOf = (a) => a[Math.floor(R() * a.length)];
  const SAND = '#ffe3a3', GRASS = ['#59c96b', '#3fae5a', '#7bd389', '#2f9e5b'], ROCK = ['#8d99ae', '#6c757d', '#a3acb9'], TRUNK = '#8a5a2b';
  /** Low-poly mound: stacked jittered rings. prof = [[radius 0..1, height 0..1], ...] from the waterline up. */
  function mound(b, cx, cz, Rr, H, col, prof, y0 = -1.6, n = 9, jit = 0.22) {
    const ang = Array.from({ length: n }, (_, i) => i / n * 6.2832 + R() * 0.3), rj = ang.map(() => 1 - jit / 2 + R() * jit);
    const ring = (k) => ang.map((a, i) => [cx + Math.cos(a) * Rr * prof[k][0] * rj[i], y0 + H * prof[k][1], cz + Math.sin(a) * Rr * prof[k][0] * rj[i]]);
    let prev = ring(0);
    for (let k = 1; k < prof.length; k++) { const cur = ring(k), cc = Array.isArray(col) ? col[Math.min(col.length - 1, k - 1)] : col; for (let i = 0; i < n; i++) { const j = (i + 1) % n; b.quad(prev[i], prev[j], cur[j], cur[i], cc, 0.1); } prev = cur; }
    const top = [cx, y0 + H * prof[prof.length - 1][1] + 0.02, cz]; for (let i = 0; i < n; i++) b.tri(prev[i], prev[(i + 1) % n], top, Array.isArray(col) ? col[col.length - 1] : col, 0.08);
  }
  const palm = (b, x, y, z, h) => { const lean = (R() - 0.5) * 0.8, lz = (R() - 0.5) * 0.8; let p = [x, y, z]; for (let i = 0; i < 3; i++) { const q = [p[0] + lean * h * 0.18 * (i + 1), p[1] + h / 3, p[2] + lz * h * 0.18 * (i + 1)]; b.strut(p, q, 0.22 - i * 0.04, 0.18 - i * 0.04, TRUNK, 5); p = q; }
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.2832 + R(), l = h * 0.5, mx = p[0] + Math.cos(a) * l * 0.55, mz = p[2] + Math.sin(a) * l * 0.55, ex = p[0] + Math.cos(a) * l, ez = p[2] + Math.sin(a) * l, px = -Math.sin(a) * 0.5, pz = Math.cos(a) * 0.5; b.tri(p, [mx + px, p[1] + 0.2, mz + pz], [mx - px, p[1] + 0.2, mz - pz], GRASS[i % 2]); b.tri([mx + px, p[1] + 0.2, mz + pz], [mx - px, p[1] + 0.2, mz - pz], [ex, p[1] - l * 0.45, ez], GRASS[(i + 1) % 2]); }
    for (let i = 0; i < 2; i++) b.ball(p[0] + 0.2 - i * 0.4, p[1] - 0.25, p[2] + 0.15, 0.2, 0.2, 0.2, '#6b4a2a', 5, 3); };
  const pine = (b, x, y, z, h, col) => { b.strut([x, y, z], [x, y + h * 0.3, z], 0.16, 0.14, TRUNK, 4); for (let i = 0; i < 3; i++) b.strut([x, y + h * (0.2 + i * 0.24), z], [x, y + h * (0.55 + i * 0.24), z], h * (0.3 - i * 0.07), 0, col, 6); };
  const hut = (b, x, y, z, s2) => { b.box(x, y + s2 * 0.5, z, s2 * 1.3, s2, s2 * 1.1, '#c98d4f', R() * 3); b.strut([x, y + s2, z], [x, y + s2 * 1.75, z], s2 * 1.05, 0, pickOf(['#e76f51', '#6d2e1f', '#d9c38c']), 4); };
  function makeIsle(kind, r) {
    const b = new Bk(), G = new T.Group();
    if (kind === 'cay') {                                       // sandbar with palms, maybe a shack and a jetty
      mound(b, 0, 0, r, 2.6, SAND, [[1.12, 0], [1, 0.62], [0.72, 0.9], [0.3, 1]], -1.6, 10, 0.3);
      for (let i = 0, n = 2 + Math.floor(R() * 4); i < n; i++) { const a = R() * 6.28, d = R() * r * 0.5; palm(b, Math.cos(a) * d, 0.8, Math.sin(a) * d, 4 + R() * 3); }
      if (R() < 0.5) hut(b, r * 0.2, 0.85, -r * 0.15, 1.6);
      if (R() < 0.45) { for (let i = 0; i < 5; i++) { b.box(r * 0.9 + i * 1.4, 0.75, r * 0.2, 1.3, 0.14, 1.6, '#b9793d'); if (i % 2) for (const z of [-0.7, 0.7]) b.strut([r * 0.9 + i * 1.4, -1.5, r * 0.2 + z], [r * 0.9 + i * 1.4, 1.1, r * 0.2 + z], 0.12, 0.12, TRUNK, 4); } }
      for (let i = 0; i < 3; i++) b.ball((R() - 0.5) * r * 1.5, 0.5, (R() - 0.5) * r * 1.5, 0.6 + R(), 0.5, 0.6 + R(), pickOf(ROCK), 5, 3);
    } else if (kind === 'hill') {                                // green island: beach, one to three hills, forest, sometimes a fort or village
      mound(b, 0, 0, r, 2.4, SAND, [[1.1, 0], [1, 0.7], [0.82, 1]], -1.6, 11, 0.25);
      const peaks = 1 + Math.floor(R() * 3), g0 = pickOf(GRASS);
      for (let k = 0; k < peaks; k++) { const a = R() * 6.28, d = k ? r * 0.35 : 0, pr = r * (0.75 - k * 0.15), ph = r * (0.45 + R() * 0.5) * (1 - k * 0.2), px = Math.cos(a) * d, pz = Math.sin(a) * d;
        mound(b, px, pz, pr, ph, [g0, shade(g0, 0.9), shade(g0, 1.08), ph > 14 ? '#a3acb9' : shade(g0, 0.85)], [[1, 0], [0.82, 0.3], [0.55, 0.66], [0.22, 0.93]], 0.6, 9, 0.3);
        for (let i = 0, n = 5 + Math.floor(R() * 7); i < n; i++) { const ta = R() * 6.28, td = (0.25 + R() * 0.55) * pr, hh = ph * (1 - td / pr) * 0.82; (R() < 0.6 ? pine : (bb, x, y, z, h) => palm(bb, x, y, z, h * 1.2))(b, px + Math.cos(ta) * td, 0.6 + hh, pz + Math.sin(ta) * td, 2.4 + R() * 2.2, pickOf(GRASS)); }
        if (k === 0 && R() < 0.4) { const ty = 0.6 + ph * 0.95; b.strut([px, ty, pz], [px, ty + 5, pz], 1.5, 1.3, '#9aa3ad', 8); for (let i = 0; i < 6; i++) { const a2 = i / 6 * 6.28; b.box(px + Math.cos(a2) * 1.25, ty + 5.3, pz + Math.sin(a2) * 1.25, 0.6, 0.6, 0.6, '#8d99ae', a2); } b.strut([px, ty + 5, pz], [px, ty + 8.5, pz], 0.08, 0.08, TRUNK, 4); b.quad([px, ty + 8.4, pz], [px + 1.6, ty + 8.1, pz], [px + 1.6, ty + 7.5, pz], [px, ty + 7.3, pz], '#e63946'); }
      }
      if (R() < 0.6) for (let i = 0, n = 2 + Math.floor(R() * 4); i < n; i++) hut(b, -r * 0.55 + i * 2.6, 0.9, r * 0.62 + (i % 2) * 1.5, 1.5 + R() * 0.6);
      for (let i = 0; i < 3; i++) palm(b, Math.cos(i * 2.1) * r * 0.8, 0.8, Math.sin(i * 2.1) * r * 0.8, 4 + R() * 2);
    } else if (kind === 'rocks') {                               // sea stacks, sometimes joined into an arch
      const n = 2 + Math.floor(R() * 4), tops = [];
      for (let i = 0; i < n; i++) { const a = R() * 6.28, d = R() * r * 0.8, h = r * (0.5 + R() * 1.1), x = Math.cos(a) * d, z = Math.sin(a) * d, rr = r * (0.16 + R() * 0.16); mound(b, x, z, rr, h + 2, [ROCK[1], ROCK[0], ROCK[2], '#5c6570'], [[1.25, 0], [1, 0.25], [0.8, 0.7], [0.5, 1]], -2, 6, 0.4); tops.push([x, h * 0.72, z, rr]); if (R() < 0.5) b.ball(x, h + 0.2, z, rr * 0.5, 0.25, rr * 0.5, '#7bd389', 5, 3); }
      if (n >= 2 && R() < 0.6) { const [a, c] = tops; b.strut([a[0], a[1], a[2]], [c[0], c[1], c[2]], a[3] * 0.6, c[3] * 0.6, ROCK[0], 5); }
      for (let i = 0; i < 4; i++) b.ball((R() - 0.5) * r * 2, 0.2, (R() - 0.5) * r * 2, 0.8 + R() * 1.2, 0.7, 0.8 + R() * 1.2, pickOf(ROCK), 5, 3);
    } else if (kind === 'volcano') {                             // dark cone, glowing crater, a column of smoke
      mound(b, 0, 0, r, 2.4, '#3d3a36', [[1.1, 0], [1, 0.7], [0.85, 1]], -1.6, 11, 0.2);
      mound(b, 0, 0, r * 0.82, r * 1.15, ['#4a443f', '#5a4a40', '#6b4a3a', '#7a3b2a'], [[1, 0], [0.7, 0.35], [0.42, 0.7], [0.2, 1]], 0.6, 10, 0.18);
      const ty = 0.6 + r * 1.15; b.disc(0, ty, 0, r * 0.15, 0.3, '#ff7a1a', 8); b.disc(0, ty + 0.2, 0, r * 0.09, 0.2, '#ffd60a', 6);
      for (let i = 0; i < 6; i++) { const q = 1.2 + i * 0.7; b.ball(Math.sin(i * 1.3) * i * 0.9 + i * 1.2, ty + 2 + i * 3.4, Math.cos(i * 1.7) * i * 0.6, q * 1.4, q, q * 1.3, i % 2 ? '#8a8f98' : '#70757d', 6, 4); }
      for (let i = 0; i < 4; i++) pine(b, Math.cos(i * 1.6) * r * 0.85, 0.8, Math.sin(i * 1.6) * r * 0.85, 3, GRASS[3]);
    } else if (kind === 'light') {                               // lighthouse on a rock
      mound(b, 0, 0, r, 5, [ROCK[1], ROCK[0], ROCK[2]], [[1.2, 0], [1, 0.45], [0.7, 1]], -2, 8, 0.35);
      const h = 9 + r * 0.4; b.strut([0, 3, 0], [0, 3 + h, 0], 1.5, 1.0, '#f8f5ec', 8); for (let i = 0; i < 3; i++) b.disc(0, 3 + h * (0.2 + i * 0.28), 0, 1.42 - i * 0.14, h * 0.1, '#e63946', 8);
      b.disc(0, 3 + h + 0.15, 0, 1.4, 0.3, '#2c3138', 8); b.disc(0, 3 + h + 0.9, 0, 0.8, 1.2, '#ffe28a', 8); b.strut([0, 3 + h + 1.5, 0], [0, 3 + h + 2.6, 0], 1.1, 0, '#e63946', 8); hut(b, r * 0.4, 2.9, 0.5, 1.4);
    } else {                                                     // wreck on a reef
      mound(b, 0, 0, r, 2.2, [SAND, '#e9d8a6'], [[1.2, 0], [1, 0.7], [0.5, 1]], -1.6, 9, 0.35);
      for (let i = 0; i < 5; i++) b.ball((R() - 0.5) * r * 1.6, 0.4, (R() - 0.5) * r * 1.6, 0.9 + R(), 0.8, 0.9 + R(), pickOf(ROCK), 5, 3);
      b.at(0, 1.4, 0, 0.35, R() * 3, 0.28, () => { b.box(0, 0, 0, 9, 2.2, 3, '#5b3a1a'); b.box(0, 1.2, 0, 9.2, 0.25, 3.2, '#8a5a2b'); for (let i = 0; i < 5; i++) b.box(-3.6 + i * 1.8, -0.2, 1.52, 0.5, 0.45, 0.06, '#1d1712'); b.strut([-1, 1, 0], [-1.6, 8, 0.4], 0.24, 0.14, '#6e4424', 6); b.strut([-2.9, 5, 0.25], [0.4, 5.4, 0.25], 0.1, 0.1, '#6e4424', 4); b.quad([-2.6, 5, 0.3], [0, 5.3, 0.3], [-0.3, 2.6, 0.5], [-2.2, 3, 0.4], '#d9cdb0'); });
    }
    G.add(b.mesh()); return G;
  }
  // an archipelago = a handful of islets scattered round a centre, off one side of the track
  const chains = [];
  function newChain(x) {
    const G = new T.Group(), sd = R() < 0.5 ? -1 : 1, near = R() < 0.45, cz = sd * (near ? 62 + R() * 30 : 120 + R() * 130), n = 2 + Math.floor(R() * 5), span = 30 + n * 12;
    const kinds = pickOf([['cay', 'cay', 'rocks', 'hill'], ['hill', 'hill', 'cay', 'light'], ['rocks', 'rocks', 'wreck', 'cay'], ['volcano', 'rocks', 'cay'], ['hill', 'cay', 'cay', 'rocks', 'wreck']]);
    for (let i = 0; i < n; i++) {
      const kind = i === 0 && kinds[0] === 'volcano' ? 'volcano' : pickOf(kinds.filter(k => k !== 'volcano')), big = kind === 'volcano' ? 22 + R() * 14 : kind === 'hill' ? 12 + R() * 20 : kind === 'cay' ? 7 + R() * 9 : kind === 'light' ? 5 + R() * 3 : 6 + R() * 8;
      const isle = makeIsle(kind, big * (near ? 0.75 : 1)); let px = (R() - 0.5) * span, pz = (R() - 0.5) * span * 0.7;
      if (Math.abs(cz + pz) < 52 + big) pz = sd * (52 + big) - cz;                                 // keep the fairway clear
      isle.position.set(px, 0, pz); isle.rotation.y = R() * 6.28; G.add(isle);
    }
    G.position.set(x, 0, cz); scene.add(G); return { G, span };
  }
  for (let x = -330; x < 340; x += 85 + R() * 40) chains.push(newChain(x));
  // flotsam drifting down the fairway edge: barrels, crates, buoys, driftwood
  const drift = [];
  function newDrift(x) {
    const b = new Bk(), kind = Math.floor(R() * 4), G = new T.Group();
    if (kind === 0) { b.strut([0, -0.3, 0], [0, 0.5, 0], 0.34, 0.34, '#a0672f', 7); b.disc(0, 0.2, 0, 0.36, 0.08, '#2c3138', 7); b.disc(0, -0.1, 0, 0.36, 0.08, '#2c3138', 7); }
    else if (kind === 1) { b.box(0, 0.15, 0, 0.9, 0.9, 0.9, '#dba865', 0.4); b.box(0, 0.15, 0, 0.96, 0.12, 0.96, '#6e4424', 0.4); }
    else if (kind === 2) { b.strut([0, -0.4, 0], [0, 0.5, 0], 0.5, 0.36, '#e63946', 8); b.disc(0, 0.1, 0, 0.47, 0.18, '#f8f5ec', 8); b.strut([0, 0.5, 0], [0, 2.2, 0], 0.05, 0.05, '#2c3138', 4); b.tri([0, 2.2, 0], [0, 1.6, 0], [0.7, 1.9, 0], '#ffd60a'); }
    else { b.strut([-1.4, 0, 0], [1.4, 0.05, 0.3], 0.16, 0.12, '#8a5a2b', 5); b.strut([0.2, 0, 0], [0.8, 0.5, -0.5], 0.07, 0.04, '#8a5a2b', 4); }
    G.add(b.mesh()); const sd = R() < 0.5 ? -1 : 1; G.position.set(x, 0, sd * (24 + R() * 50)); G.rotation.y = R() * 6.28; scene.add(G);
    return { G, ph: R() * 6, tilt: kind === 0 ? 1.2 : 0 };
  }
  for (let i = 0; i < 12; i++) drift.push(newDrift(-300 + R() * 600));
  // other vessels far off, making their own way (main.js supplies the models)
  const traffic = [];
  function addTraffic(ship, L, B) { const t2 = { ship, L, B, own: 2 + R() * 6 }; ship.position.set((R() - 0.5) * 500, 0, (R() < 0.5 ? -1 : 1) * (110 + R() * 120)); scene.add(ship); traffic.push(t2); }
  const clouds = [];
  for (let i = 0; i < 9; i++) {
    const G = new T.Group(), white = mat('#ffffff', { fog: false });
    for (let j = 0; j < 4; j++) m('sph', white, 7 + Math.random() * 6, 4 + Math.random() * 2, 6, j * 8 - 12, Math.random() * 2, Math.random() * 4, G);
    G.position.set((Math.random() - 0.5) * 420, 55 + Math.random() * 30, (Math.random() - 0.5) * 420);
    scene.add(G); clouds.push(G);
  }
  // gulls wheeling overhead
  const gulls = [];
  for (let i = 0; i < 6; i++) {
    const G = new T.Group(), w = mat('#ffffff'), tip = mat('#3b4250');
    m('sph', w, 0.22, 0.16, 0.5, 0, 0, 0, G); m('cone', mat('#ffb703'), 0.05, 0.16, 0.05, 0, 0, 0.56, G).rotation.x = Math.PI / 2;
    const wings = [-1, 1].map(sd => { const W = new T.Group(); m('box', w, 0.7, 0.03, 0.26, sd * 0.38, 0, 0, W); m('box', tip, 0.4, 0.025, 0.2, sd * 0.9, 0, -0.04, W); G.add(W); return W; });
    scene.add(G); gulls.push({ G, wings, r: 16 + Math.random() * 30, h: 13 + Math.random() * 10, sp: (0.12 + Math.random() * 0.12) * (i % 2 ? 1 : -1), ph: Math.random() * 6.3, cx: (Math.random() - 0.5) * 20, cz: (Math.random() - 0.5) * 20 });
  }
  function tick(t) {
    for (const g of gulls) {
      const a = g.ph + t * g.sp, glide = Math.sin(t * 0.5 + g.ph) > 0.2 ? 0.25 : 1, fl = Math.sin(t * 7 + g.ph) * 0.55 * glide;
      g.G.position.set(g.cx + Math.cos(a) * g.r, g.h + Math.sin(t * 0.4 + g.ph) * 1.5, g.cz + Math.sin(a) * g.r);
      g.G.rotation.set(0, -a + (g.sp > 0 ? 0 : Math.PI), Math.sign(g.sp) * -0.35);
      g.wings[0].rotation.z = -fl - 0.1; g.wings[1].rotation.z = fl + 0.1;
    }
    const dt = Math.min(0.1, Math.max(0, t - lastT)); lastT = t;
    speed += (wantSpeed - speed) * Math.min(1, dt * 0.9);
    uT.value = t; uOff.value.x += speed * dt;
    frame++;
    for (let i = 0; i < chains.length; i++) { const ch = chains[i]; ch.G.position.x -= speed * dt; if (ch.G.position.x < -350 - ch.span) { scene.remove(ch.G); ch.G.traverse(o => o.geometry?.dispose()); chains[i] = newChain(345 + R() * 30); } }   // a new archipelago rises ahead as one drops astern
    for (let i = 0; i < drift.length; i++) { const d = drift[i], P = d.G.position; P.x -= speed * dt; P.y = waveH(P.x, P.z) + 0.05; d.G.rotation.z = d.tilt + Math.sin(t * 1.3 + d.ph) * 0.18; d.G.rotation.x = Math.cos(t * 1.1 + d.ph) * 0.15; if (P.x < -320) { scene.remove(d.G); d.G.traverse(o => o.geometry?.dispose()); drift[i] = newDrift(320); } }
    for (const tr of traffic) { const P = tr.ship.position; P.x += (tr.own - speed) * dt; if (P.x < -340) { P.x = 340; P.z = (R() < 0.5 ? -1 : 1) * (110 + R() * 120); } else if (P.x > 340) { P.x = -340; P.z = (R() < 0.5 ? -1 : 1) * (110 + R() * 120); } ride(tr.ship, tr.L, tr.B, 1); wake(tr.ship, tr.L, tr.B, dt, tr.own - speed); }
    for (const w of wakes) if (w.seen < frame - 1) { w.head = null; if (!drawWake(w, t)) { scene.remove(w.mesh); w.mesh.geometry.dispose(); wakes.delete(w); } }   // a ship that has gone leaves her wake to fade
    for (let i = live.length - 1; i >= 0; i--) {
      const p = live[i]; p.life -= dt;
      p.x += (p.vx - speed) * dt; p.z += p.vz * dt;
      if (p.air) { p.y += p.vy * dt; p.vy -= 9 * dt; if (p.y < waveH(p.x, p.z)) { p.air = false; p.size *= 3; p.grow = 1.2; p.vx *= 0.2; p.vz *= 0.2; } } else p.y = waveH(p.x, p.z) + 0.07;
      const k = Math.max(0, p.life / p.max), m2 = p.air ? p.spray : p.foam; p.foam.visible = !p.air; p.spray.visible = p.air;
      m2.position.set(p.x, p.y, p.z); m2.scale.setScalar(p.size * (1 + p.grow * (1 - k))); p.foam.material.opacity = p.air ? 0.9 : k * 0.55;
      if (p.life <= 0) { p.foam.visible = p.spray.visible = false; live.splice(i, 1); pool.push(p); }
    }
    for (const cl of clouds) { cl.position.x += 0.02; if (cl.position.x > 230) cl.position.x = -230; }
  }
  return { scene, tick, waveH, ride, wake, addTraffic, setSpeed: (v) => { wantSpeed = v; }, get speed() { return speed; } };
}

// Pirates and deck assets have their own detailed builders.
export { makePirate } from './pirates3d.js';
export { makeAsset, makeRubble } from './assets3d.js';
export { T };
