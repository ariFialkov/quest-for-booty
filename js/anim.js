// Procedural animation.
//  - animatePirate: drives the pirate skeleton (see pirates3d.js) from a small state object. Poses are generated
//    from gait / action functions and blended, so transitions between walking, fighting, boarding etc. are smooth.
//  - animateAsset: moving mechanical parts on deck assets (recoil, throwing arms, spin-up, swinging loads).
const PI = Math.PI, sin = Math.sin, cos = Math.cos, max = Math.max, min = Math.min, abs = Math.abs;
const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = (x) => min(1, max(0, x));
const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };          // smoothstep
const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const easeIn = (x) => Math.pow(clamp01(x), 2.4);
const seg = (q, a, b) => clamp01((q - a) / (b - a));

// ---------------- attack timing by weapon ----------------
const KIND = { cutlass: 'slash', bluecutlass: 'slash', axe: 'chop', mallet: 'chop', cleaver: 'slash', scope: 'slash', dagger: 'thrust', hook: 'thrust', knuckles: 'thrust', claw: 'thrust', none: 'thrust', bag: 'thrust', beak: 'thrust',
  pistol: 'shoot', musket: 'shoot2', blunderbuss: 'shoot2', harpoon: 'shoot2', keg: 'throw', lance: 'throw', cannon: 'cannon' };
const TIMING = { slash: [0.62, 0.42], chop: [0.8, 0.5], thrust: [0.46, 0.42], shoot: [0.7, 0.36], shoot2: [0.85, 0.42], throw: [0.78, 0.5], cannon: [1.0, 0.38] };
/** How a held weapon attacks: animation kind, duration (s) and the fraction of it at which the blow lands / shot fires. */
export function attackInfo(held = 'none') { const kind = KIND[held] || 'thrust', [dur, hit] = TIMING[kind]; return { kind, dur, hit }; }

// ---------------- pose library ----------------
const ZERO = { hipY: 0, hipRoll: 0, hipYaw: 0, tp: 0, ty: 0, tr: 0, hp: 0, hyaw: 0, aRx: 0, aRz: 0, eR: 0, aLx: 0, aLz: 0, eL: 0, lLx: 0, lLz: 0, kL: 0, lRx: 0, lRz: 0, kR: 0, rp: 0, rr: 0, rY: 0 };
const P = () => ({ ...ZERO });

function idle(p, t, seed, armed) {
  p.tp = 0.03 + sin(t * 1.7 + seed) * 0.018; p.hipRoll = sin(t * 0.6 + seed) * 0.03; p.tr = -p.hipRoll * 0.6;
  p.lLx = -0.04; p.lRx = 0.03; p.lLz = -0.04; p.lRz = 0.04;
  p.aLx = sin(t * 1.1 + seed) * 0.05; p.eL = -0.18; p.aLz = -0.06;
  p.aRx = armed ? -0.3 : -p.aLx; p.eR = armed ? -0.55 : -0.18; p.aRz = 0.06;
  p.hyaw = sin(t * 0.43 + seed * 3) * 0.4 * ease(sin(t * 0.21 + seed) * 0.5 + 0.5); p.hp = sin(t * 0.9 + seed) * 0.04;
}
function guard(p, t, seed) {                      // combat stance: knees soft, weapon up, weight shifting
  const b = sin(t * 3.1 + seed) * 0.012;
  p.hipY = -0.035 + b; p.kL = 0.3; p.kR = 0.26; p.lLx = -0.26; p.lRx = 0.16; p.tp = 0.12; p.ty = 0.22; p.hyaw = -0.2;
  p.aRx = -0.95 + sin(t * 2.3 + seed) * 0.05; p.eR = -0.95; p.aRz = 0.1; p.aLx = -0.5; p.eL = -0.9; p.aLz = -0.12;
}
function gait(p, ph, amp, armed, lean = 0) {      // one full stride per 2π of phase; phase advances with distance travelled
  const s = sin(ph), c = cos(ph);
  p.lLx = -s * 0.8 * amp - 0.06; p.lRx = s * 0.8 * amp - 0.06;
  p.kL = 0.12 + max(0, c) * 1.25 * amp; p.kR = 0.12 + max(0, -c) * 1.25 * amp;      // knee folds as the leg swings through
  p.hipY = cos(ph * 2) * 0.022 * amp - 0.012 * amp; p.hipRoll = s * 0.05 * amp; p.hipYaw = -s * 0.1 * amp;
  p.ty = s * 0.2 * amp; p.tr = -s * 0.03; p.tp = 0.06 + lean + 0.1 * (amp - 1);
  p.hyaw = -s * 0.1 * amp; p.hp = -0.03 - cos(ph * 2) * 0.02;
  p.aLx = s * 0.6 * amp; p.eL = -0.25 - max(0, -s) * 0.45 * amp; p.aLz = -0.05;
  if (armed) { p.aRx = -0.6 - s * 0.14; p.eR = -0.8; p.aRz = 0.08; } else { p.aRx = -s * 0.6 * amp; p.eR = -0.25 - max(0, s) * 0.45 * amp; p.aRz = 0.05; }
}
function attack(p, q, kind, t, seed, two) {
  guard(p, t, seed);
  if (kind === 'slash' || kind === 'chop') {
    const up = kind === 'chop' ? -3.05 : -2.75, a = kind === 'chop' ? 0.42 : 0.34, b2 = a + (kind === 'chop' ? 0.14 : 0.16);
    const w = ease(seg(q, 0, a)), st = easeIn(seg(q, a, b2)), rc = ease(seg(q, b2 + 0.06, 1));
    const wind = { aRx: up, eR: -1.35, ty: 0.55, tp: -0.14, aRz: -0.25, hipY: -0.02, lLx: -0.18 }, hit = { aRx: -0.35, eR: -0.12, ty: -0.55, tp: 0.34, aRz: kind === 'chop' ? 0 : 0.4, hipY: -0.07, lLx: -0.6 };
    for (const k in wind) { const g = p[k]; const v = lerp(lerp(g, wind[k], w), hit[k], st); p[k] = lerp(v, g, rc); }
    p.kL = lerp(p.kL, 0.5, st * (1 - rc)); p.hyaw = lerp(p.hyaw, 0, w); p.aLx = lerp(p.aLx, 0.3, st * (1 - rc));
    if (kind === 'chop') { p.aLx = lerp(p.aLx, p.aRx, w * (1 - rc) * 0.9); p.eL = lerp(p.eL, p.eR, w * (1 - rc)); p.aLz = lerp(p.aLz, 0.45, w * (1 - rc)); }   // two-handed
  } else if (kind === 'thrust') {
    const w = ease(seg(q, 0, 0.3)), st = easeOut(seg(q, 0.3, 0.46)), rc = ease(seg(q, 0.55, 1)), on = (1 - rc);
    p.aRx = lerp(lerp(p.aRx, -0.35, w), -1.55, st * on); p.eR = lerp(lerp(p.eR, -2.0, w), -0.05, st); p.eR = lerp(p.eR, -0.95, rc);
    p.ty = lerp(lerp(p.ty, 0.5, w), -0.45, st) * on + 0.22 * rc; p.tp = lerp(p.tp, 0.28, st * on); p.lLx = lerp(p.lLx, -0.55, st * on); p.kL = lerp(p.kL, 0.45, st * on); p.hipY -= 0.03 * st * on;
  } else if (kind === 'shoot' || kind === 'shoot2') {
    const fireAt = TIMING[kind][1], up = ease(seg(q, 0, fireAt - 0.08)), dn = ease(seg(q, 0.7, 1)), on = up * (1 - dn), rec = q > fireAt ? Math.exp(-(q - fireAt) * 14) : 0;
    p.aRx = lerp(p.aRx, -1.5 - rec * 0.45, on); p.eR = lerp(p.eR, -0.08 - rec * 0.55, on); p.aRz = lerp(p.aRz, -0.06, on);
    p.ty = lerp(p.ty, kind === 'shoot' ? -0.35 : 0.3, on); p.tp = lerp(p.tp, 0.04 - rec * 0.16, on); p.hyaw = lerp(p.hyaw, kind === 'shoot' ? 0.3 : -0.25, on); p.hp = -0.05 * on;
    if (kind === 'shoot2') { p.aLx = lerp(p.aLx, -1.35 - rec * 0.3, on); p.eL = lerp(p.eL, -0.55, on); p.aLz = lerp(p.aLz, 0.62, on); p.lLx = lerp(p.lLx, -0.4, on); p.lRx = lerp(p.lRx, 0.3, on); }
    p.hipY -= rec * 0.03 * on;
  } else if (kind === 'throw') {
    const w = ease(seg(q, 0, 0.4)), st = easeIn(seg(q, 0.4, 0.54)), rc = ease(seg(q, 0.62, 1)), on = 1 - rc;
    p.aRx = lerp(lerp(lerp(p.aRx, -2.6, w), -0.9, st), p.aRx, rc); p.eR = lerp(lerp(lerp(p.eR, -1.7, w), -0.05, st), p.eR, rc);
    p.ty = lerp(lerp(p.ty, 0.7, w), -0.6, st) * on + p.ty * rc; p.tp = lerp(lerp(p.tp, -0.22, w), 0.38, st) * on + p.tp * rc;
    p.aLx = lerp(p.aLx, -1.1, w * (1 - st)); p.eL = lerp(p.eL, -0.2, w * (1 - st)); p.lLx = lerp(p.lLx, -0.6, st * on); p.kL = lerp(p.kL, 0.45, st * on); p.lRx = lerp(p.lRx, 0.45, w * on);
  } else if (kind === 'cannon') {
    const br = ease(seg(q, 0, 0.3)), rec = q > 0.38 ? Math.exp(-(q - 0.38) * 9) : 0, rc = ease(seg(q, 0.75, 1)), on = br * (1 - rc);
    p.kL = lerp(p.kL, 0.75, on); p.kR = lerp(p.kR, 0.7, on); p.lLx = lerp(p.lLx, -0.55, on); p.lRx = lerp(p.lRx, 0.5, on); p.hipY = lerp(p.hipY, -0.1, on);
    p.tp = lerp(p.tp, 0.2 - rec * 0.6, on); p.aRx = lerp(p.aRx, -1.2, on); p.eR = lerp(p.eR, -1.5, on); p.aLx = lerp(p.aLx, -1.7, on); p.eL = lerp(p.eL, -0.9, on); p.aLz = lerp(p.aLz, 0.5, on); p.rr = 0; p.ty = lerp(p.ty, -0.1, on);
    p.rY = 0; p.lean = rec;
  }
}
const ACTS = {
  idle: (p, s) => idle(p, s.t, s.seed, s.armed),
  guard: (p, s) => guard(p, s.t, s.seed),
  walk: (p, s) => gait(p, s.phase, 0.85, s.armed),
  run: (p, s) => gait(p, s.phase, 1.2, s.armed, 0.12),
  attack: (p, s) => attack(p, s.q, s.kind, s.t, s.seed),
  plank(p, s) { gait(p, s.phase, 0.6, false); const w = sin(s.t * 5 + s.seed) * 0.12; p.aLz = -1.15 + w; p.aRz = 1.15 + w; p.aLx = p.aRx = 0; p.eL = p.eR = -0.15; p.hipRoll += w * 0.5; p.tr = -w * 0.6; p.hp = 0.25; },
  grapple(p, s) { const a = sin(s.t * 8), c = cos(s.t * 8); p.aRx = -2.95 + a * 0.3; p.aLx = -2.95 - a * 0.3; p.eR = -0.25 - max(0, a) * 0.7; p.eL = -0.25 - max(0, -a) * 0.7; p.aRz = -0.12; p.aLz = 0.12;
    p.lLx = 0.25 + c * 0.25; p.lRx = 0.25 - c * 0.25; p.kL = 0.7 + a * 0.2; p.kR = 0.7 - a * 0.2; p.tp = 0.08; p.tr = a * 0.07; p.rr = sin(s.t * 2.7) * 0.12; p.hp = -0.3; },
  swing(p, s) { const sw = lerp(-0.75, 0.6, ease(s.q)); p.rp = sw; p.aRx = p.aLx = -2.95; p.eR = p.eL = -0.2; p.aRz = -0.14; p.aLz = 0.14; p.lLx = -0.5 - sw * 0.5; p.lRx = -0.35 - sw * 0.5; p.kL = 0.9; p.kR = 0.75; p.tp = 0.1; p.hp = -0.2; },
  fly(p, s) { p.rp = s.q * PI * 4; p.aLz = -1.9; p.aRz = 1.9; p.aLx = p.aRx = -0.3; p.lLz = -0.5; p.lRz = 0.5; p.kL = p.kR = 0.4; p.hp = -0.2; },
  land(p, s) { guard(p, s.t, s.seed); const k = 1 - ease(s.q); p.hipY -= 0.13 * k; p.kL += 1.0 * k; p.kR += 1.0 * k; p.lLx -= 0.6 * k; p.lRx -= 0.5 * k; p.tp += 0.45 * k; p.aLx = lerp(p.aLx, 0.6, k); p.aRx = lerp(p.aRx, 0.3, k); },
  swim(p, s) { const a = s.t * 5; p.rp = 1.25; p.rY = -0.1; p.aRx = -2.9 + sin(a) * 1.1; p.aLx = -2.9 - sin(a) * 1.1; p.eR = -0.4; p.eL = -0.4; p.lLx = sin(a * 1.6) * 0.4; p.lRx = -sin(a * 1.6) * 0.4; p.kL = p.kR = 0.3; p.hp = -0.9; },
  dead(p, s) {                                     // stagger, buckle, fall on the back, settle
    const st = ease(seg(s.t, 0, 0.22)), fall = easeIn(seg(s.t, 0.18, 0.72)), bounce = s.t > 0.72 ? Math.exp(-(s.t - 0.72) * 9) * sin((s.t - 0.72) * 22) * 0.07 : 0;
    p.rp = -(fall * PI / 2) + bounce; p.rY = fall * 0.1 + abs(bounce) * 0.3; p.tp = -0.3 * st * (1 - fall); p.hp = lerp(-0.4 * st, 0.25, fall);
    p.kL = lerp(0.7 * st, 0.25, fall); p.kR = lerp(0.5 * st, 0.5, fall); p.lLx = lerp(-0.2, -0.25, fall); p.lRx = lerp(0.2, -0.5, fall); p.lLz = -0.2 * fall; p.lRz = 0.3 * fall;
    p.aRz = lerp(1.1 * st, 1.35, fall); p.aLz = lerp(-1.3 * st, -1.2, fall); p.aRx = -0.6 * st * (1 - fall) - 0.2 * fall; p.aLx = -0.9 * st * (1 - fall) + 0.1 * fall; p.eR = -0.5; p.eL = -0.3; p.hyaw = 0.4 * fall;
  },
  cheer(p, s) { const j = abs(sin(s.t * 5.5 + s.seed)); p.rY = j * 0.13; p.kL = p.kR = (1 - j) * 0.5; p.hipY = -(1 - j) * 0.04; p.aRx = -2.9 + sin(s.t * 11) * 0.15; p.aLx = -2.8; p.eR = -0.2; p.eL = -0.5 - sin(s.t * 11) * 0.3; p.aRz = 0.2; p.aLz = -0.3; p.hp = -0.25; p.tp = -0.08; },
  // harbour jobs
  hammer(p, s) { const f = (s.t * 1.7 + s.seed) % 1, up = ease(seg(f, 0, 0.62)), dn = easeIn(seg(f, 0.62, 0.76)), k = up * (1 - dn);
    p.hipY = -0.13; p.kL = 1.25; p.kR = 1.0; p.lLx = -1.0; p.lRx = -0.25; p.tp = 0.5 - k * 0.2 + dn * 0.08 * (f < 0.9 ? 1 : 0); p.hp = 0.25;
    p.aRx = lerp(-0.85, -2.5, k); p.eR = lerp(-0.35, -1.3, k); p.aLx = -0.9; p.eL = -0.7; p.aLz = 0.2; p.ty = 0.25 * k - 0.1; },
  crank(p, s) { const a = s.t * 3.4 + s.seed; p.hipY = -0.03; p.kL = p.kR = 0.25; p.lLx = -0.2; p.lRx = 0.15; p.tp = 0.26 + sin(a) * 0.08;
    p.aRx = -1.15 + sin(a) * 0.38; p.eR = -0.85 + cos(a) * 0.45; p.aLx = -1.15 + sin(a + PI) * 0.38; p.eL = -0.85 + cos(a + PI) * 0.45; p.aLz = 0.15; p.aRz = -0.15; p.hp = 0.15; p.ty = sin(a) * 0.1; },
  carry(p, s) { if (s.moving) gait(p, s.phase, 0.75, false); else idle(p, s.t, s.seed, false); p.aRx = p.aLx = -2.95; p.eR = p.eL = -0.35; p.aRz = -0.1; p.aLz = 0.1; p.tp = 0.02; },
  swab(p, s) { if (s.moving) { gait(p, s.phase, 0.7, false); } const a = sin(s.t * 2.6 + s.seed); p.tp = 0.34 + a * 0.12; p.aRx = -0.95 - a * 0.35; p.aLx = -0.75 - a * 0.35; p.eR = -0.5 + a * 0.3; p.eL = -0.9 + a * 0.3; p.aLz = 0.3; p.hp = 0.2; p.ty = a * 0.12; if (!s.moving) { p.kL = 0.3; p.kR = 0.2; p.lLx = -0.25 - a * 0.1; p.lRx = 0.2; p.hipY = -0.03; } },
  lookout(p, s) { idle(p, s.t, s.seed, false); p.aLx = -2.25; p.eL = -1.95; p.aLz = 0.55; p.hyaw = sin(s.t * 0.5 + s.seed) * 0.7; p.hp = -0.08; p.tp = -0.03; p.aRx = 0.1; p.eR = -1.6; p.aRz = 0.5; },
  helm(p, s) { const a = sin(s.t * 1.1 + s.seed) * 0.35; idle(p, s.t, s.seed, false); p.aRx = -1.3 + a; p.aLx = -1.3 - a; p.eR = -0.5; p.eL = -0.5; p.aRz = -0.1; p.aLz = 0.1; p.tr = a * 0.12; p.hyaw = sin(s.t * 0.37) * 0.3; p.lLz = -0.1; p.lRz = 0.1; },
  pose(p, s) { guard(p, 0, 0); p.aRx = -1.25; p.eR = -0.7; p.ty = -0.1; p.hyaw = 0.1; },
};

/**
 * Animate a pirate. s = { act, t, phase, q, kind, armed, moving, hit, seed }.
 *   act: one of ACTS; t: seconds in this act (or a free-running clock for looping acts); phase: stride phase;
 *   q: 0..1 progress for attack / transit; hit: 0..1 flinch that the caller decays. dt drives the blend.
 */
export function animatePirate(G, s, dt) {
  const R = G.userData.rig; if (!R) return;
  if (R.type !== 'human') return animateCreature(R, s, dt);
  const p = P(); (ACTS[s.act] || ACTS.idle)(p, s);
  if (s.hit > 0 && s.act !== 'dead') { const h = s.hit * s.hit; p.tp -= 0.38 * h; p.hp -= 0.35 * h; p.hipY -= 0.03 * h; p.ty += 0.25 * h; p.aLx += 0.5 * h; }
  // blend toward the target pose (fast for strikes so they stay snappy)
  const cur = R.pose || (R.pose = { ...p }), k = dt >= 1 ? 1 : 1 - Math.exp(-dt * (s.act === 'attack' || s.act === 'dead' || s.act === 'fly' ? 34 : 16));
  for (const key in ZERO) cur[key] += (p[key] - cur[key]) * (key === 'rp' && s.act === 'fly' ? 1 : k);
  const c = cur;
  R.root.rotation.set(c.rp, 0, c.rr); R.root.position.y = c.rY;
  R.hips.position.y = 0.34 + c.hipY; R.hips.rotation.set(0, c.hipYaw, c.hipRoll);
  R.torso.rotation.set(c.tp, c.ty, c.tr); R.head.rotation.set(c.hp, c.hyaw - c.ty * 0.6, 0);
  R.armR.rotation.set(c.aRx, 0, c.aRz); R.foreR.rotation.x = c.eR; R.armL.rotation.set(c.aLx, 0, c.aLz); R.foreL.rotation.x = c.eL;
  R.legL.rotation.set(c.lLx, 0, c.lLz); R.shinL.rotation.x = c.kL; R.legR.rotation.set(c.lRx, 0, c.lRz); R.shinR.rotation.x = c.kR;
}
function animateCreature(R, s, dt) {
  const t = s.t, moving = s.act === 'walk' || s.act === 'run' || s.moving, dead = s.act === 'dead';
  if (R.type === 'crab') {
    const sc = moving ? 1 : 0.15;
    R.legs.forEach((l, i) => { const a = s.phase * 2.2 + i * 2.1; l.rotation.z = sin(a) * 0.35 * sc * (i < 3 ? 1 : -1); l.rotation.y = cos(a) * 0.3 * sc; });
    R.body.position.y = moving ? abs(sin(s.phase * 2.2)) * 0.04 : sin(t * 2) * 0.01; R.body.rotation.z = moving ? sin(s.phase * 2.2) * 0.06 : 0;
    let snap = 0.25 + sin(t * 3 + s.seed) * 0.1, reach = 0;
    if (s.act === 'attack') { const w = ease(seg(s.q, 0, 0.3)), st = easeOut(seg(s.q, 0.3, 0.45)), rc = ease(seg(s.q, 0.55, 1)); snap = lerp(0.9 * w, -0.15, st); reach = st * (1 - rc); }
    R.clawR.rotation.set(-reach * 0.5, -snap * 0.6 - reach * 0.4, 0); R.clawL.rotation.set(0, 0.3 + sin(t * 2.2 + s.seed) * 0.15, 0); R.clawR.position.z = 0.2 + reach * 0.35;
    R.root.rotation.set(0, 0, dead ? ease(seg(t, 0, 0.5)) * PI : 0); R.root.position.y = dead ? ease(seg(t, 0, 0.5)) * 0.55 : 0;
    if (s.act === 'fly') R.root.rotation.x = s.q * PI * 4; else if (!dead) R.root.rotation.x = 0;
    if (s.hit > 0) R.body.position.y -= s.hit * 0.06;
  } else {                                           // parrot: always airborne
    const flap = sin(t * (moving ? 22 : 15) + s.seed) * 0.75;
    R.wingL.rotation.z = -flap - 0.1; R.wingR.rotation.z = flap + 0.1;
    let dive = 0; if (s.act === 'attack') dive = sin(clamp01(s.q) * PI);
    R.body.position.y = 0.95 + sin(t * 4 + s.seed) * 0.06 - dive * 0.35; R.body.position.z = dive * 0.4; R.body.rotation.x = moving ? 0.35 : dive * 0.6;
    if (dead) { const f = easeIn(seg(t, 0, 0.6)); R.body.position.y = lerp(0.95, 0.12, f); R.body.rotation.z = f * 2.4; R.wingL.rotation.z = -1.2; R.wingR.rotation.z = 1.2; } else R.body.rotation.z = 0;
  }
}

// ---------------- deck assets ----------------
const angLerp = (a, b, k) => { let d = b - a; d = Math.atan2(sin(d), cos(d)); return a + d * k; };
const kick = (t) => t < 0 || t > 1.4 ? 0 : (t < 0.07 ? t / 0.07 : Math.exp(-(t - 0.07) * 4.2));       // snap back, roll forward slowly
/**
 * Animate an asset's moving parts. st (all optional) = { aim: world yaw to face, fireT: s since it last fired,
 * reload: 0..1, active: 0..1 (enemies in reach), trigT: s since a trap was sprung }. t = clock, dt = step.
 */
export function animateAsset(G, id, st, t, dt) {
  const p = G.userData.parts; if (!p) return;
  const fire = st.fireT ?? 9, k = kick(fire), act = st.active || 0, trig = st.trigT ?? -1, seed = G.userData.seed ?? (G.userData.seed = Math.random() * 9);
  if (st.aim != null) { const tgt = p.turret || G, want = p.turret ? st.aim - G.rotation.y : st.aim; tgt.rotation.y = angLerp(tgt.rotation.y, want, min(1, dt * 7)); }
  switch (id) {
    case 'swivel': p.barrel.position.z = -k * 0.14; p.barrel.rotation.x = -0.08 - k * 0.22; break;
    case 'cannon': case 'figurehead': { const yaw = p.turret ? p.turret.rotation.y : 0; if (p.turret && id === 'cannon') p.turret.position.set(-sin(yaw) * k * 0.3, 0, -cos(yaw) * k * 0.3); p.barrel.rotation.x = -0.06 - k * 0.12; if (id === 'figurehead') p.barrel.position.z = 0.1 - k * 0.12; break; }
    case 'catapult': case 'trebuchet': {
      const cocked = id === 'catapult' ? 0.1 : -0.5, rel = id === 'catapult' ? 1.72 : 1.9;
      let a; if (fire < 0.5) { const q = fire / 0.16; a = q < 1 ? lerp(cocked, rel, q * q) : rel + Math.exp(-(fire - 0.16) * 9) * cos((fire - 0.16) * 30) * 0.22; }
      else a = lerp(rel, cocked, ease((st.reload ?? 1) * 1.25));
      p.arm.rotation.x = a; G.position.y = (G.userData.baseY ?? (G.userData.baseY = G.position.y)) + (fire < 0.3 ? sin(fire * 40) * 0.02 * (1 - fire / 0.3) : 0); break; }
    case 'ballista': case 'harpoon': { p.turret.rotation.x = (id === 'harpoon' ? -0.1 : -0.12) - k * 0.1; if (p.bolt) { p.bolt.visible = fire > 9 || (st.reload ?? 1) > 0.55; p.bolt.position.z = p.bolt.visible ? -0.3 * (1 - ease(seg(st.reload ?? 1, 0.55, 0.8))) : 0; } break; }
    case 'lashers': case 'grinder': case 'blender': { G.userData.sv = lerp(G.userData.sv ?? 2, act > 0 ? 17 : 2.2, min(1, dt * 2.2)); p.spin.rotation.y += G.userData.sv * dt; if (id === 'lashers') p.spin.position.y = 0.82 + min(0.1, G.userData.sv * 0.006); break; }
    case 'oilhose': p.nozzle.rotation.y = sin(t * (act ? 4 : 0.8) + seed) * (act ? 0.5 : 0.2); p.nozzle.rotation.x = -k * 0.2; break;
    case 'hornets': p.bees.rotation.y += dt * (act ? 7 : 1.6); p.bees.position.y = 0.5 + sin(t * 3 + seed) * 0.05; p.bees.scale.setScalar(1 + act * 0.6); break;
    case 'warparrot': p.bird.position.y = 0.95 + abs(sin(t * 2.3 + seed)) * 0.03 + k * 0.25; p.bird.rotation.x = k * 0.9; p.bird.rotation.y = sin(t * 0.7 + seed) * 0.5; break;
    case 'tempest': p.orb.scale.setScalar(1 + sin(t * 6 + seed) * 0.12 + k * 0.6); p.cloud.position.y = sin(t * 1.3 + seed) * 0.05; p.cloud.rotation.y = t * 0.3; p.flash.visible = fire < 0.14 || (sin(t * 1.7 + seed) > 0.985); break;
    case 'kraken': for (let i = 0; i < 5; i++) { const tn = p['t' + i], a = i / 5 * 2 * PI + 0.4, w = sin(t * 1.6 + i * 1.7 + seed) * 0.16 + (i === (G.userData.slam | 0) ? k * 0.9 : 0); tn.rotation.set(sin(a) * w, 0, -cos(a) * w); } if (fire < 0.02) G.userData.slam = Math.floor(Math.random() * 5); break;
    case 'mill1': case 'mill2': case 'mill3': p.wheel.rotation.z += dt * (1.1 + (+id[4]) * 0.5); break;
    case 'still1': case 'still2': case 'still3': { const f = (t * 0.9 + seed) % 1; p.drop.position.y = 0.43 - f * f * 0.08; p.drop.scale.setScalar(f < 0.85 ? 0.5 + f * 0.6 : 0.01); break; }
    case 'crane': p.jib.rotation.y = sin(t * 0.35 + seed) * 0.7; p.load.position.y = sin(t * 0.7 + seed) * 0.16; p.load.rotation.z = sin(t * 1.9 + seed) * 0.05; break;
    case 'mine': { const a = sin(t * 0.8 + seed); p.wheel.rotation.x = a * 5; p.bucket.position.y = (a * 0.5 + 0.5) * 0.42; break; }
    case 'trawler': p.drum.rotation.x = sin(t * 0.6 + seed) * 4; break;
    case 'divebell': p.bell.rotation.z = sin(t * 1.1 + seed) * 0.07; p.bell.rotation.x = cos(t * 0.9 + seed) * 0.04; break;
    case 'anvil': p.anvil.rotation.x = trig >= 0 ? Math.exp(-trig * 0.8) * cos(trig * 5) * 1.1 : sin(t * 1.3 + seed) * 0.1; break;
    case 'anchor': { const d = trig >= 0 ? min(1, trig * 3.2) : 0; p.anchor.position.y = 1.3 - d * d * 0.55 + (trig > 0.32 ? Math.exp(-(trig - 0.32) * 6) * abs(sin((trig - 0.32) * 14)) * 0.12 : 0); p.anchor.rotation.x = sin(t * 1.2 + seed) * 0.08 * (1 - d); break; }
    case 'scanner': p.dish.rotation.y = t * 1.2 + seed; break;
    case 'navstation': p.globe.rotation.y = t * 0.6; break;
    case 'magnet': p.sparks.visible = sin(t * 9 + seed) > 0.2; p.sparks.rotation.y = Math.floor(t * 5) * 1.3; break;
    case 'kegs': p.spark.scale.setScalar(0.7 + abs(sin(t * 17 + seed)) * 0.8); break;
    case 'smoke': { const f = (t * 0.35 + seed) % 1; p.puffs.position.y = f * 0.5; p.puffs.scale.setScalar(0.7 + f * 0.7 + (trig >= 0 ? min(3, trig * 4) : 0)); break; }
    case 'spring': p.pad.position.y = trig >= 0 ? Math.exp(-trig * 3.5) * abs(cos(trig * 13)) * 0.75 : 0; break;
    case 'trapdoor': p.door.rotation.z = trig >= 0 ? lerp(0.08, 1.75, easeOut(trig * 5)) : 0.08 + max(0, sin(t * 0.6 + seed) - 0.92) * 1.2; break;
    case 'spikes': p.spikes.position.y = trig >= 0 ? lerp(-0.26, 0, easeOut(trig * 9)) : -0.26 + max(0, sin(t * 0.8 + seed)) * 0.1; break;
    case 'wingdeck': p.flap.rotation.x = -0.75 + sin(t * 0.7 + seed) * 0.5; break;
    case 'swingrope': p.rope.rotation.x = sin(t * 1.4 + seed) * 0.16; p.rope.rotation.z = cos(t * 1.1 + seed) * 0.1; break;
    case 'bridge': p.wheel.rotation.x = sin(t * 0.5 + seed) * 0.9 + sin(t * 0.17) * 0.5; p.flag.rotation.y = sin(t * 3.1 + seed) * 0.35; p.flag.scale.z = 1 + sin(t * 7) * 0.1; break;
  }
}
