// Detailed procedural pirate models, one distinct look per crew type, built with the shared geometry builder.
// A pirate is 5 meshes: torso (body + head + hat), two legs and two arms (weapons are baked into the arms),
// so walking and attacking can be animated by rotating the limbs. Faces +z; origin at the feet.
import { Bk, T, shade, mix } from './build.js';

const SKIN = '#f2c9a0', IR = '#2c3138', ST = '#c7d0da', BR = '#d9a441', WD = '#6e4424', WL = '#b9793d', BLK = '#1b1b1f', RED = '#e63946', BOOT = '#3a2a1c', WHITE = '#f8f5ec';
const PI = Math.PI;

// Outfit per crew id. R / L = what the right / left hand holds.
const STYLE = {
  bo:        { shirt: '#f8f5ec', stripes: '#e63946', pants: '#3b4a6b', hat: 'bandana', hatColor: '#e63946', R: 'cutlass', earring: true },
  ivan:      { shirt: '#3a6ea5', pants: '#2b2f3a', vest: '#22303f', hat: 'none', bald: true, beard: '#5b3a1e', bulk: 1.25, R: 'hook', scale: 1.22 },
  jack:      { shirt: '#f8f5ec', coat: '#2a9d8f', pants: '#264653', hat: 'tricorn', hatColor: '#264653', feather: '#e63946', hair: '#3a2a1c', R: 'pistol' },
  connor:    { shirt: '#f8f5ec', overalls: '#6a994e', pants: '#6a994e', boots: '#2f6f3e', hat: 'cap', hatColor: '#606c38', beard: '#c1662f', pipe: true, R: 'mallet' },
  monkey:    { species: 'monkey', shirt: '#8d5a34', vest: '#e63946', pants: '#8d5a34', hat: 'fez', hatColor: '#e63946', R: 'keg', scale: 0.82 },
  lou:       { shirt: '#577590', stripes: '#3d5a73', pants: '#e9e1cc', hat: 'bandana', hatColor: '#f8f9fa', hair: '#1b1b1f', R: 'musket', spyglass: true },
  carl:      { shirt: '#f8f5ec', coat: '#e9c46a', pants: '#1d3557', hat: 'tricorn', hatColor: '#1d3557', glasses: true, hair: '#8d99ae', R: 'scope', L: 'map' },
  bart:      { shirt: '#f4a261', stripes: '#c9783a', pants: '#1d3557', hat: 'cap', hatColor: '#1d3557', beard: '#3a2a1c', bulk: 1.1, R: 'harpoon' },
  gunnar:    { shirt: '#9d4edd', vest: '#3c096c', pants: '#2b2f3a', hat: 'bandana', hatColor: '#3c096c', beard: '#e9c46a', bulk: 1.15, R: 'blunderbuss', bandolier: true, scale: 1.08 },
  pablo:     { shirt: '#f8f5ec', coat: '#bc4749', pants: '#3a2a1c', hat: 'tricorn', hatColor: '#6a040f', beard: '#1b1b1f', peg: true, R: 'axe', bulk: 1.12, scale: 1.12 },
  cannonier: { shirt: '#f8f5ec', coat: '#1d3557', pants: '#f8f5ec', hat: 'tricorn', hatColor: '#1d3557', feather: '#e63946', moustache: '#3a2a1c', R: 'cannon', epaulettes: true, scale: 1.08 },
  whaler:    { shirt: '#adb5bd', coat: '#ffd60a', pants: '#495057', hat: 'souwester', hatColor: '#ffd60a', beard: '#f8f9fa', R: 'lance' },
  pete:      { species: 'parrot' },
  crab:      { species: 'crab' },
  croc:      { species: 'croc', shirt: '#f8f9fa', coat: '#f8f9fa', pants: '#52b788', hat: 'none', R: 'none', L: 'bag', scale: 1.08 },
  bros:      { shirt: '#343a40', pants: '#1b1b1f', hat: 'bandana', hatColor: '#ffc93c', bald: true, bulk: 1.35, sleeveless: true, R: 'knuckles', L: 'dagger', tattoo: true, scale: 1.18 },
  bros2:     { shirt: '#5c2a2a', pants: '#1b1b1f', hat: 'bandana', hatColor: '#e63946', beard: '#3a2a1c', bulk: 1.3, sleeveless: true, R: 'dagger', L: 'knuckles', scale: 1.12 },
  mcgear:    { shirt: '#f8f5ec', coat: '#fb8500', pants: '#023047', hat: 'tricorn', hatColor: '#023047', hair: '#c1662f', beard: '#c1662f', R: 'pistol', L: 'pistol', bandolier: true },
  cook:      { shirt: '#f8f9fa', apron: '#f8f9fa', pants: '#495057', hat: 'chef', hatColor: '#ffffff', moustache: '#1b1b1f', bulk: 1.25, R: 'cleaver', L: 'pan' },
  clash:     { shirt: '#f8f5ec', coat: '#14213d', pants: '#f8f5ec', hat: 'captain', hatColor: '#14213d', beard: '#1b1b1f', R: 'cutlass', L: 'pistol', epaulettes: true, sash: true, scale: 1.2 },
  bluebeard: { shirt: '#f8f5ec', coat: '#4361ee', pants: '#3a0ca3', hat: 'captain', hatColor: '#3a0ca3', beard: '#4cc9f0', bigBeard: true, R: 'bluecutlass', L: 'bluecutlass', epaulettes: true, bulk: 1.15, scale: 1.26 },
  davy:      { shirt: '#2d6a4f', coat: '#1b4332', pants: '#081c15', skin: '#74c69d', hat: 'captain', hatColor: '#081c15', tentacles: '#52b788', R: 'hook', L: 'claw', bulk: 1.15, scale: 1.35 },
};

// ---- weapons, built in arm space: the hand is at (0, -0.36, 0.02); +z is forward, +y is up along the arm ----
function weapon(b, kind) {
  const H = [0, -0.37, 0.04];
  const blade = (hex, edge) => { b.strut([0, -0.37, 0.0], [0, -0.37, 0.16], 0.03, 0.03, WD, 5); b.strut([-0.08, -0.37, 0.16], [0.08, -0.37, 0.16], 0.025, 0.025, BR, 4); rope(b, [[0, -0.37, 0.16], [0, -0.3, 0.19], [0, -0.26, 0.12], [0, -0.37, 0.05]], 0.014, BR);
    const pts = [[0.17, 0.07], [0.32, 0.075], [0.47, 0.066], [0.6, 0.04], [0.7, 0.0]]; let pz = 0.17, pw = 0.055, py = -0.37;
    pts.forEach(([z, w], i) => { const y = -0.37 + i * i * 0.012; b.quad([0, py - pw, pz], [0, py + pw * 0.4, pz], [0, y + w * 0.4, z], [0, y - w, z], hex); b.quad([0.012, py - pw, pz], [0.012, py + pw * 0.4, pz], [0.012, y + w * 0.4, z], [0.012, y - w, z], edge); pz = z; pw = w; py = y; }); };
  const gun = (len, r, flare = 1, hex = IR) => { b.box(0, -0.4, 0.06, 0.05, 0.12, 0.07, WD); b.box(0, -0.35, 0.16, 0.055, 0.07, 0.24, WL); b.strut([0, -0.33, 0.2], [0, -0.33, 0.2 + len], r, r * flare, hex, 6); b.strut([0, -0.33, 0.19 + len], [0, -0.33, 0.2 + len + 0.005], r * flare * 0.6, r * flare * 0.6, '#000000', 5);
    b.box(0, -0.29, 0.2, 0.02, 0.04, 0.05, BR); b.strut([0, -0.39, 0.12], [0, -0.42, 0.18], 0.012, 0.012, BR, 4); };
  // guns and the spyglass lie along the forearm, so they point where the arm points when it is raised to aim
  if (['pistol', 'musket', 'blunderbuss', 'harpoon', 'scope'].includes(kind)) return b.at(0, -0.37, 0.04, Math.PI / 2, 0, 0, () => b.at(0, 0.34, -0.1, 0, 0, 0, () => weaponShape(b, kind, blade, gun)));
  return weaponShape(b, kind, blade, gun);
}
function weaponShape(b, kind, blade, gun) {
  switch (kind) {
    case 'cutlass': blade(ST, '#e8eef4'); break;
    case 'bluecutlass': blade('#4cc9f0', '#bdeeff'); break;
    case 'dagger': b.strut([0, -0.37, 0.0], [0, -0.37, 0.1], 0.025, 0.025, WD, 5); b.box(0, -0.37, 0.11, 0.1, 0.03, 0.02, BR); b.strut([0, -0.37, 0.12], [0, -0.37, 0.36], 0.035, 0, ST, 4); break;
    case 'pistol': gun(0.22, 0.028); break;
    case 'musket': b.box(0, -0.36, -0.12, 0.05, 0.1, 0.3, WD); gun(0.72, 0.024); b.box(0, -0.36, 0.5, 0.045, 0.045, 0.5, WL); break;
    case 'blunderbuss': b.box(0, -0.36, -0.08, 0.06, 0.1, 0.22, WD); gun(0.4, 0.035, 2.6, BR); break;
    case 'harpoon': b.box(0, -0.36, -0.08, 0.06, 0.1, 0.22, WD); gun(0.34, 0.04); b.strut([0, -0.33, 0.5], [0, -0.33, 0.9], 0.014, 0.014, ST, 4); b.strut([0, -0.33, 0.9], [0, -0.33, 1.04], 0.05, 0, ST, 4); b.strut([0.06, -0.4, 0.16], [0.06, -0.4, 0.26], 0.06, 0.06, '#d9c38c', 6); break;
    case 'scope': b.strut([0, -0.35, 0.0], [0, -0.35, 0.2], 0.035, 0.035, BR, 6); b.strut([0, -0.35, 0.2], [0, -0.35, 0.38], 0.028, 0.028, shade(BR, 0.85), 6); b.strut([0, -0.35, 0.38], [0, -0.35, 0.5], 0.022, 0.03, BR, 6); break;
    case 'mallet': b.strut([0, -0.4, 0.04], [0, 0.06, 0.2], 0.022, 0.022, WD, 5); b.at(0, 0.08, 0.21, 0.34, 0, 0, () => { b.box(0, 0, 0, 0.14, 0.14, 0.3, WL); for (const z of [-0.13, 0.13]) b.box(0, 0, z, 0.15, 0.15, 0.03, IR); }); break;
    case 'axe': b.strut([0, -0.42, 0.03], [0, 0.16, 0.22], 0.024, 0.024, WD, 5); b.at(0, 0.1, 0.2, 0.32, 0, 0, () => { b.quad([0, -0.02, 0.02], [0, 0.12, 0.02], [0, 0.2, 0.26], [0, -0.14, 0.26], ST); b.quad([0.014, -0.02, 0.02], [0.014, 0.12, 0.02], [0.014, 0.2, 0.26], [0.014, -0.14, 0.26], shade(ST, 0.85)); b.box(0, 0.05, 0, 0.05, 0.16, 0.05, IR); }); break;
    case 'cleaver': b.strut([0, -0.38, 0.02], [0, -0.38, 0.14], 0.025, 0.025, WD, 5); b.box(0, -0.33, 0.28, 0.014, 0.17, 0.28, ST); b.box(0, -0.25, 0.28, 0.02, 0.02, 0.28, shade(ST, 0.8)); break;
    case 'pan': b.strut([0, -0.37, 0.02], [0, -0.37, 0.24], 0.02, 0.02, IR, 5); b.at(0, -0.37, 0.4, PI / 2, 0, 0, () => { b.disc(0, 0, 0, 0.16, 0.03, BLK, 9); b.disc(0, 0.025, 0, 0.13, 0.02, IR, 9); }); break;
    case 'keg': b.strut([0, -0.5, 0.06], [0, -0.32, 0.06], 0.08, 0.1, WL, 7); b.strut([0, -0.32, 0.06], [0, -0.24, 0.06], 0.1, 0.085, WL, 7); b.disc(0, -0.38, 0.06, 0.1, 0.02, IR, 7); rope(b, [[0, -0.24, 0.06], [0.03, -0.17, 0.08]], 0.012, '#d9c38c'); b.ball(0.03, -0.15, 0.08, 0.03, 0.03, 0.03, '#ff9f1c', 4, 3); break;
    case 'cannon': b.strut([0, 0.02, -0.25], [0, 0.06, 0.55], 0.12, 0.09, BLK, 8); for (const z of [-0.1, 0.25, 0.5]) b.strut([0, 0.03 + z * 0.05, z], [0, 0.03 + z * 0.05, z + 0.04], 0.13, 0.13, IR, 8); b.ball(0, 0.02, -0.3, 0.07, 0.07, 0.07, BLK, 6, 3); break;
    case 'lance': b.strut([0, -0.37, -0.5], [0, -0.37, 0.75], 0.016, 0.016, WD, 5); b.strut([0, -0.37, 0.75], [0, -0.37, 0.98], 0.05, 0, ST, 4); for (const s of [-1, 1]) b.tri([0, -0.37, 0.8], [s * 0.07, -0.37, 0.72], [0, -0.37, 0.74], ST); break;
    case 'hook': b.strut([0, -0.26, 0.02], [0, -0.36, 0.02], 0.075, 0.05, IR, 7); rope(b, [[0, -0.36, 0.02], [0, -0.46, 0.03], [0.0, -0.5, 0.1], [0, -0.44, 0.16]], 0.022, ST); b.strut([0, -0.44, 0.16], [0, -0.38, 0.17], 0.02, 0, ST, 4); break;
    case 'claw': for (const s of [-1, 1]) b.at(0, -0.36, 0.04, 0, 0, s * 0.3, () => { b.ball(0, -0.1, 0.04, 0.05, 0.12, 0.07, '#d1495b', 6, 3); b.strut([0, -0.18, 0.04], [0, -0.3, 0.06], 0.04, 0, '#d1495b', 5); }); break;
    case 'knuckles': b.box(0, -0.4, 0.06, 0.13, 0.06, 0.1, BR); for (let i = 0; i < 4; i++) b.ball(-0.045 + i * 0.03, -0.4, 0.12, 0.018, 0.02, 0.018, BR, 4, 3); break;
    case 'map': b.box(0, -0.4, 0.14, 0.02, 0.2, 0.22, '#f4ecd8'); b.box(0.012, -0.38, 0.14, 0.004, 0.06, 0.08, '#8fd3a8'); break;
    case 'bag': b.box(0, -0.52, 0.04, 0.12, 0.2, 0.26, '#3a2a1c'); b.box(0.065, -0.52, 0.04, 0.01, 0.1, 0.1, '#f8f9fa'); b.box(0.07, -0.52, 0.04, 0.01, 0.03, 0.1, RED); b.box(0.07, -0.52, 0.04, 0.01, 0.1, 0.03, RED); rope(b, [[0, -0.42, -0.05], [0, -0.37, 0.04], [0, -0.42, 0.13]], 0.014, BLK); break;
  }
}
function rope(b, pts, r, hex) { for (let i = 0; i < pts.length - 1; i++) b.strut(pts[i], pts[i + 1], r, r, hex, 4); }
const part = (fn) => { const b = new Bk(); fn(b); return b.mesh(); };
const grp = (parent, x, y, z, ...kids) => { const g = new T.Group(); g.position.set(x, y, z); for (const m of kids) g.add(m); parent.add(g); return g; };

function human(S, team) {
  const G = new T.Group(), R = { type: 'human' }, skin = S.skin || (S.species === 'monkey' ? '#9c6b3f' : S.species === 'croc' ? '#52b788' : SKIN), k = S.bulk || 1;
  const boots = S.boots || BOOT, shirt = S.shirt || WHITE, coat = S.coat, sleeve = S.sleeveless ? skin : coat || shirt;
  // skeleton: root > hips > (legs > shins) + torso > (head, arms > forearms). Geometry is authored in body space and
  // shifted into each joint's local space so every joint rotates about its real pivot.
  R.root = grp(G, 0, 0, 0); R.hips = grp(R.root, 0, 0.34, 0);
  for (const s of [-1, 1]) {
    const peg = S.peg && s > 0;
    const thigh = part(b => { b.strut([0, 0.03, 0], [0, -0.19, 0], 0.092 * k, 0.078, S.pants, 6); b.ball(0, -0.18, 0, 0.076, 0.07, 0.076, S.pants, 6, 3); });
    const shin = part(b => { if (peg) { b.disc(0, 0, 0, 0.075, 0.03, IR, 6); b.strut([0, 0, 0], [0, -0.16, 0], 0.04, 0.03, WL, 5); return; }
      b.strut([0, 0.02, 0], [0, -0.15, 0], 0.085, 0.075, boots, 6); b.disc(0, 0, 0, 0.092, 0.035, shade(boots, 1.3), 6); b.box(0, -0.13, 0.045, 0.14, 0.07, 0.22, boots); });
    const leg = grp(R.hips, s * 0.1 * k, 0, 0, thigh); R[s > 0 ? 'legR' : 'legL'] = leg; R[s > 0 ? 'shinR' : 'shinL'] = grp(leg, 0, -0.18, 0, shin);
  }
  const r0 = 0.2 * k, r1 = 0.225 * k;
  R.torso = grp(R.hips, 0, 0, 0, part(b => b.at(0, -0.34, 0, 0, 0, 0, () => {
    b.strut([0, 0.3, 0], [0, 0.44, 0], r0 * 0.95, r0, S.pants, 8);
    b.strut([0, 0.42, 0], [0, 0.74, 0], r0, r1, shirt, 8);
    if (S.stripes) for (let i = 0; i < 3; i++) b.disc(0, 0.5 + i * 0.085, 0, r0 + 0.004 + i * 0.006, 0.035, S.stripes, 8);
    b.strut([0, 0.74, 0], [0, 0.8, 0], r1, 0.1, coat || shirt, 8);                                           // shoulders
    b.disc(0, 0.42, 0, r0 + 0.012, 0.055, BOOT, 8); b.box(0, 0.42, r0 + 0.005, 0.07, 0.06, 0.02, BR);                     // belt + buckle
    b.disc(0, 0.475, 0, r0 + 0.016, 0.05, team, 8); b.box(-r0 * 0.9, 0.38, 0.06, 0.05, 0.16, 0.07, team);                // team sash
    if (S.overalls) { b.box(0, 0.6, r1 * 0.86, 0.22, 0.22, 0.03, S.overalls); for (const s of [-1, 1]) { b.box(s * 0.09, 0.73, r1 * 0.5, 0.045, 0.1, r1, S.overalls); b.ball(s * 0.09, 0.69, r1 * 0.9, 0.018, 0.018, 0.012, BR, 4, 3); } }
    if (S.apron) { b.box(0, 0.5, r0 + 0.012, 0.3, 0.42, 0.02, S.apron); b.box(0, 0.36, r0 + 0.02, 0.2, 0.02, 0.01, '#e5ddc8'); }
    if (S.vest) for (const s of [-1, 1]) b.quad([s * 0.04, 0.46, r0 + 0.008], [s * r0 * 0.98, 0.46, r0 * 0.25], [s * r1 * 0.98, 0.76, r1 * 0.25], [s * 0.07, 0.76, r1 + 0.006], S.vest);
    if (S.vest) b.strut([0, 0.46, -0.01], [0, 0.76, -0.01], r0 + 0.006, r1 + 0.006, S.vest, 8);
    if (coat) {                                                                                               // open coat with tails, lapels and cuffs
      for (const s of [-1, 1]) { b.quad([s * 0.07, 0.24, r0 + 0.02], [s * (r0 + 0.02), 0.24, 0.02], [s * (r1 + 0.012), 0.77, 0.02], [s * 0.09, 0.77, r1 + 0.012], coat); b.quad([s * 0.09, 0.77, r1 + 0.016], [s * 0.17, 0.72, r1 * 0.8], [s * 0.1, 0.58, r0 + 0.02], [s * 0.07, 0.6, r0 + 0.022], shade(coat, 1.25));
        for (let i = 0; i < 3; i++) b.ball(s * 0.1, 0.5 + i * 0.08, r0 + 0.03, 0.016, 0.016, 0.01, BR, 4, 3); }
      const n = 5; for (let i = 0; i < n; i++) { const a0 = PI * (i / n), a1 = PI * ((i + 1) / n), q = (a, rr) => [Math.cos(a) * rr, 0, -Math.sin(a) * rr]; const A = q(a0, r0 + 0.03), B = q(a1, r0 + 0.03), C = q(a1, r1 + 0.012), D = q(a0, r1 + 0.012); b.quad([A[0], 0.22, A[2]], [B[0], 0.22, B[2]], [C[0], 0.77, C[2]], [D[0], 0.77, D[2]], i % 2 ? coat : shade(coat, 0.93)); }
      b.box(0, 0.8, -0.04, 0.3 * k, 0.06, 0.2, shade(coat, 1.15));
    }
    if (S.epaulettes) for (const s of [-1, 1]) { b.box(s * 0.25 * k, 0.8, 0, 0.14, 0.035, 0.16, BR); for (let i = 0; i < 3; i++) b.box(s * 0.31 * k, 0.76, -0.05 + i * 0.05, 0.02, 0.06, 0.02, BR); }
    if (S.bandolier) { b.quad([-r1 - 0.01, 0.76, 0.05], [-r1 + 0.07, 0.78, 0.09], [r0 + 0.01, 0.46, r0 * 0.6], [r0 - 0.06, 0.44, r0 * 0.6], WD); for (let i = 0; i < 4; i++) b.ball(-0.12 + i * 0.07, 0.69 - i * 0.065, r1 * 0.8 + 0.03, 0.022, 0.03, 0.02, BR, 4, 3); }
    if (S.sash) b.quad([-r1, 0.78, 0.06], [-r1 + 0.09, 0.8, 0.1], [r0, 0.5, r0 * 0.7], [r0 - 0.08, 0.46, r0 * 0.7], RED);
    if (S.tattoo) b.box(0, 0.62, r1 * 0.95, 0.1, 0.1, 0.01, '#274060');
    b.strut([0, 0.78, 0], [0, 0.86, 0], 0.075, 0.08, skin, 6);                                              // neck
    if (S.spyglass) b.strut([-0.22, 0.5, 0.12], [-0.26, 0.3, 0.16], 0.03, 0.04, BR, 6);
    if (S.species === 'monkey') rope(b, [[0, 0.36, -0.18], [0, 0.3, -0.36], [0.02, 0.48, -0.5], [0.04, 0.66, -0.44], [0.03, 0.62, -0.36]], 0.03, skin);
    if (S.species === 'croc') { b.strut([0, 0.4, -0.16], [0, 0.2, -0.5], 0.11, 0.06, skin, 6); b.strut([0, 0.2, -0.5], [0, 0.1, -0.78], 0.06, 0, skin, 5); b.box(0, 0.62, 0.24 * k, 0.1, 0.035, 0.01, RED); b.box(0, 0.62, 0.24 * k, 0.035, 0.1, 0.012, RED); }
  })));
  R.head = grp(R.torso, 0, 0.52, 0, part(b => b.at(0, -0.86, 0, 0, 0, 0, () => {
    const hy = 0.98;
    if (S.species === 'croc') {
      b.ball(0, hy, 0, 0.18, 0.17, 0.19, skin, 8, 5); b.box(0, hy - 0.04, 0.3, 0.2, 0.09, 0.36, skin); b.box(0, hy - 0.1, 0.28, 0.17, 0.05, 0.32, shade(skin, 1.2));
      for (let i = 0; i < 4; i++) for (const s of [-1, 1]) b.strut([s * 0.08, hy - 0.085, 0.16 + i * 0.08], [s * 0.08, hy - 0.125, 0.16 + i * 0.08], 0.014, 0, WHITE, 4);
      for (const s of [-1, 1]) { b.ball(s * 0.09, hy + 0.13, 0.08, 0.055, 0.055, 0.055, skin, 6, 4); b.ball(s * 0.095, hy + 0.14, 0.12, 0.03, 0.035, 0.02, '#ffd60a', 5, 3); b.ball(s * 0.097, hy + 0.14, 0.137, 0.01, 0.025, 0.008, BLK, 4, 3); b.ball(s * 0.06, hy - 0.02, 0.47, 0.018, 0.012, 0.014, BLK, 4, 3); }
      for (let i = 0; i < 4; i++) b.strut([0, hy + 0.14 - i * 0.03, -0.1 - i * 0.03], [0, hy + 0.2 - i * 0.03, -0.13 - i * 0.03], 0.03, 0, shade(skin, 0.8), 4);
      b.box(0, hy + 0.18, 0.02, 0.2, 0.02, 0.12, '#f8f9fa'); b.disc(0, hy + 0.2, 0.12, 0.05, 0.02, '#cfd8e3', 7);                                 // head mirror
    } else {
      b.ball(0, hy, 0, 0.2, 0.2, 0.2, skin, 9, 6);
      if (S.species === 'monkey') { b.ball(0, hy - 0.05, 0.13, 0.13, 0.11, 0.1, '#e0b98a', 7, 4); for (const s of [-1, 1]) b.ball(s * 0.2, hy + 0.02, 0, 0.07, 0.08, 0.03, '#e0b98a', 6, 3); }
      else { b.ball(0, hy - 0.03, 0.2, 0.035, 0.04, 0.04, shade(skin, 0.93), 5, 3); for (const s of [-1, 1]) b.ball(s * 0.2, hy, 0, 0.03, 0.05, 0.035, skin, 5, 3); }
      // eyes: one good eye, one patch (unless glasses)
      const eye = (s) => { b.ball(s * 0.08, hy + 0.035, 0.17, 0.04, 0.045, 0.03, '#ffffff', 6, 4); b.ball(s * 0.08, hy + 0.035, 0.195, 0.02, 0.024, 0.012, BLK, 5, 3); b.box(s * 0.08, hy + 0.1, 0.17, 0.09, 0.02, 0.03, S.hair || S.beard || '#3a2a1c', s * -0.2); };
      if (S.glasses || S.species === 'monkey') { eye(-1); eye(1); if (S.glasses) { for (const s of [-1, 1]) b.at(s * 0.08, hy + 0.035, 0.205, PI / 2, 0, 0, () => { for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * PI, c = (i + 1) / 8 * 2 * PI; b.strut([Math.cos(a) * 0.055, 0, Math.sin(a) * 0.055], [Math.cos(c) * 0.055, 0, Math.sin(c) * 0.055], 0.008, 0.008, BR, 3); } }); b.box(0, hy + 0.035, 0.205, 0.05, 0.012, 0.012, BR); } }
      else { eye(1); b.box(-0.08, hy + 0.035, 0.185, 0.1, 0.09, 0.03, BLK); b.at(0, hy + 0.06, 0, 0, 0, 0.32, () => b.disc(0, 0, 0, 0.203, 0.022, BLK, 9)); }
      if (S.tentacles) { for (let i = 0; i < 5; i++) { const x = -0.12 + i * 0.06; rope(b, [[x, hy - 0.1, 0.15], [x * 1.2, hy - 0.26, 0.2], [x * 1.4, hy - 0.4 - (i % 2) * 0.08, 0.16], [x * 1.3, hy - 0.46 - (i % 2) * 0.08, 0.22]], 0.032 - (i % 2) * 0.006, i % 2 ? shade(S.tentacles, 0.85) : S.tentacles); } }
      else if (S.beard) { const by = S.bigBeard ? 0.26 : 0.14; b.ball(0, hy - 0.12, 0.1, 0.17, 0.11, 0.13, S.beard, 7, 4); b.strut([0, hy - 0.14, 0.12], [0, hy - 0.14 - by, 0.16], 0.13, S.bigBeard ? 0.05 : 0.02, S.beard, 6); for (const s of [-1, 1]) b.ball(s * 0.15, hy - 0.06, 0.08, 0.06, 0.1, 0.08, S.beard, 5, 3);
        if (S.bigBeard) for (const s of [-1, 1]) { b.strut([s * 0.06, hy - 0.3, 0.17], [s * 0.1, hy - 0.46, 0.19], 0.04, 0.012, shade(S.beard, 0.85), 5); b.ball(s * 0.1, hy - 0.4, 0.2, 0.02, 0.02, 0.02, RED, 4, 3); } }
      else b.box(0, hy - 0.1, 0.185, 0.09, 0.016, 0.02, shade(skin, 0.6));                                                 // mouth
      if (S.moustache) for (const s of [-1, 1]) b.strut([s * 0.01, hy - 0.07, 0.2], [s * 0.13, hy - 0.05 + 0.03, 0.17], 0.025, 0.006, S.moustache, 4);
      if (S.pipe) { b.strut([0.06, hy - 0.1, 0.19], [0.1, hy - 0.13, 0.32], 0.012, 0.012, WD, 4); b.strut([0.1, hy - 0.14, 0.32], [0.1, hy - 0.07, 0.32], 0.025, 0.03, WD, 5); }
      if (S.earring) b.at(0.21, hy - 0.07, 0, 0, 0, 0, () => { for (let i = 0; i < 6; i++) { const a = i / 6 * 2 * PI, c = (i + 1) / 6 * 2 * PI; b.strut([0, Math.cos(a) * 0.035, Math.sin(a) * 0.035], [0, Math.cos(c) * 0.035, Math.sin(c) * 0.035], 0.008, 0.008, BR, 3); } });
      if (S.hair && !S.bald) { b.ball(0, hy + 0.02, -0.06, 0.2, 0.2, 0.17, S.hair, 8, 5); b.strut([0, hy - 0.08, -0.16], [0, hy - 0.3, -0.2], 0.05, 0.02, S.hair, 5); }
    }
    // hats
    const hc = S.hatColor || RED, ty = hy + 0.1;
    switch (S.hat) {
      case 'bandana': b.ball(0, ty + 0.005, 0, 0.207, 0.13, 0.207, hc, 9, 4); b.disc(0, ty - 0.035, 0, 0.207, 0.04, shade(hc, 0.85), 9); b.ball(0.15, ty - 0.03, -0.15, 0.04, 0.04, 0.04, hc, 5, 3); for (const d of [0, 0.07]) b.quad([0.15, ty - 0.03, -0.17], [0.19 + d, ty - 0.06, -0.19], [0.24 + d, ty - 0.24, -0.26], [0.17 + d, ty - 0.22, -0.26], d ? shade(hc, 0.85) : hc); break;
      case 'tricorn': { b.disc(0, ty + 0.08, 0, 0.17, 0.13, hc, 8); const tri = [0, 1, 2].map(i => { const a = PI / 2 + i * 2 * PI / 3; return [Math.cos(a) * 0.4, Math.sin(a) * 0.4]; });
        for (let i = 0; i < 3; i++) { const [ax, az] = tri[i], [cx, cz] = tri[(i + 1) % 3], mx = (ax + cx) / 2, mz = (az + cz) / 2; b.quad([ax, ty + 0.03, az], [cx, ty + 0.03, cz], [cx * 0.4, ty + 0.03, cz * 0.4], [ax * 0.4, ty + 0.03, az * 0.4], hc); b.quad([ax, ty + 0.03, az], [cx, ty + 0.03, cz], [mx * 0.62, ty + 0.2, mz * 0.62], [mx * 0.62, ty + 0.2, mz * 0.62], shade(hc, 1.2)); b.strut([ax, ty + 0.035, az], [mx * 0.62, ty + 0.205, mz * 0.62], 0.012, 0.012, BR, 3); b.strut([cx, ty + 0.035, cz], [mx * 0.62, ty + 0.205, mz * 0.62], 0.012, 0.012, BR, 3); }
        if (S.feather) { b.quad([0.14, ty + 0.1, -0.02], [0.2, ty + 0.14, -0.06], [0.3, ty + 0.42, -0.2], [0.2, ty + 0.36, -0.14], S.feather); b.strut([0.15, ty + 0.1, -0.03], [0.26, ty + 0.4, -0.18], 0.008, 0.004, WHITE, 3); } break; }
      case 'captain': b.disc(0, ty + 0.03, 0, 0.2, 0.06, hc, 9); for (const s of [-1, 1]) { b.quad([-0.44, ty + 0.06, 0], [0.44, ty + 0.06, 0], [0.3, ty + 0.3, s * 0.07], [-0.3, ty + 0.3, s * 0.07], hc); b.quad([-0.44, ty + 0.06, 0], [0.44, ty + 0.06, 0], [0.24, ty + 0.03, s * 0.2], [-0.24, ty + 0.03, s * 0.2], shade(hc, 0.85)); b.strut([-0.44, ty + 0.065, 0], [-0.3, ty + 0.3, s * 0.07], 0.012, 0.012, BR, 3); b.strut([0.44, ty + 0.065, 0], [0.3, ty + 0.3, s * 0.07], 0.012, 0.012, BR, 3); b.strut([-0.3, ty + 0.3, s * 0.07], [0.3, ty + 0.3, s * 0.07], 0.012, 0.012, BR, 3); }
        b.ball(0, ty + 0.19, 0.08, 0.05, 0.05, 0.02, WHITE, 6, 3); for (const s of [-1, 1]) b.box(0, ty + 0.13, 0.085, 0.11, 0.016, 0.01, WHITE, 0), b.box(s * 0.02, ty + 0.2, 0.1, 0.014, 0.014, 0.01, BLK); break;
      case 'cap': b.ball(0, ty + 0.02, 0, 0.21, 0.1, 0.22, hc, 8, 3); b.box(0, ty - 0.01, 0.2, 0.24, 0.025, 0.14, shade(hc, 0.8)); b.ball(0, ty + 0.11, 0, 0.025, 0.02, 0.025, shade(hc, 0.8), 4, 3); break;
      case 'chef': b.disc(0, ty + 0.03, 0, 0.19, 0.1, hc, 9); b.strut([0, ty + 0.08, 0], [0, ty + 0.28, 0], 0.17, 0.2, hc, 9); b.ball(0, ty + 0.3, 0, 0.23, 0.11, 0.23, hc, 9, 4); break;
      case 'souwester': b.ball(0, ty + 0.02, 0, 0.21, 0.14, 0.21, hc, 8, 4); b.quad([-0.26, ty - 0.02, 0.2], [0.26, ty - 0.02, 0.2], [0.3, ty - 0.1, -0.36], [-0.3, ty - 0.1, -0.36], shade(hc, 0.9)); b.disc(0, ty - 0.03, 0, 0.26, 0.02, shade(hc, 0.9), 9); break;
      case 'fez': b.strut([0, ty + 0.0, 0], [0, ty + 0.17, 0], 0.11, 0.085, hc, 8); rope(b, [[0, ty + 0.17, 0], [0.1, ty + 0.14, 0.02], [0.13, ty + 0.03, 0.03]], 0.01, BR); break;
      default: if (S.bald) b.ball(0.05, hy + 0.13, 0.09, 0.05, 0.02, 0.04, mix(skin, '#ffffff', 0.5), 5, 3);
    }
  })));
  for (const s of [-1, 1]) {
    const held = s > 0 ? S.R : S.L;
    const upper = part(b => { b.ball(0, 0, 0, 0.09 * k, 0.085, 0.09 * k, sleeve, 6, 4); b.strut([0, 0, 0], [0, -0.2, 0], 0.078 * k, 0.066 * k, sleeve, 6); if (S.tattoo && s > 0) b.disc(0, -0.1, 0, 0.08 * k, 0.03, '#274060', 6); if (held === 'cannon') weapon(b, 'cannon'); });
    const fore = part(b => b.at(0, 0.2, 0, 0, 0, 0, () => {
      if (!S.sleeveless) b.disc(0, -0.2, 0, 0.074 * k, 0.04, coat ? shade(coat, 1.25) : shade(shirt, 0.88), 6);
      b.strut([0, -0.2, 0], [0, -0.32, 0.01], 0.058 * k, 0.05 * k, skin, 6);
      if (held !== 'hook' && held !== 'claw') { b.ball(0, -0.37, 0.02, 0.062 * k, 0.062 * k, 0.062 * k, skin, 6, 4); b.ball(s * -0.05, -0.36, 0.05, 0.022, 0.03, 0.025, skin, 4, 3); }
      if (held !== 'cannon') weapon(b, held); }));
    const arm = grp(R.torso, s * 0.285 * k, 0.38, 0, upper); R[s > 0 ? 'armR' : 'armL'] = arm; R[s > 0 ? 'foreR' : 'foreL'] = grp(arm, 0, -0.2, 0, fore);
  }
  G.userData.rig = R; G.userData.held = { R: S.R || 'none', L: S.L || 'none' }; G.scale.setScalar(S.scale || 1);
  return G;
}

function crab(team) {
  const G = new T.Group(), R = { type: 'crab' }, c = '#ef476f', d = '#c9304f';
  R.root = grp(G, 0, 0, 0);
  R.body = grp(R.root, 0, 0, 0, part(b => {
    b.ball(0, 0.36, 0, 0.56, 0.26, 0.42, c, 10, 5); b.ball(0, 0.3, 0, 0.5, 0.18, 0.38, '#f7b9c4', 10, 3);
    for (const [x, z, r] of [[-0.2, -0.1, 0.07], [0.15, -0.16, 0.09], [0.26, 0.08, 0.06], [-0.05, 0.12, 0.05], [-0.32, 0.1, 0.05]]) b.ball(x, 0.6 - Math.abs(x) * 0.12, z, r, 0.03, r, d, 6, 3);
    b.disc(0, 0.6, -0.02, 0.14, 0.03, team, 8); b.strut([0, 0.6, -0.02], [0, 0.95, -0.02], 0.015, 0.015, WD, 4); b.quad([0, 0.95, -0.02], [0, 0.78, -0.02], [-0.26, 0.8, -0.02], [-0.26, 0.93, -0.02], team);
    for (const s of [-1, 1]) { b.strut([s * 0.16, 0.52, 0.3], [s * 0.2, 0.82, 0.36], 0.03, 0.03, c, 5); b.ball(s * 0.2, 0.86, 0.36, 0.07, 0.07, 0.07, '#ffffff', 6, 4); b.ball(s * 0.2, 0.87, 0.42, 0.035, 0.04, 0.02, BLK, 5, 3); }
    b.box(0, 0.26, 0.4, 0.2, 0.03, 0.03, d);
  }));
  R.legs = [];
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const z = -0.22 + i * 0.2;
    R.legs.push(grp(R.body, s * 0.42, 0.3, z, part(b => { const m = [s * 0.32, 0.12, (i - 1) * 0.06], e = [s * 0.44, -0.3, (i - 1) * 0.1]; b.strut([0, 0, 0], m, 0.06, 0.045, c, 5); b.strut(m, e, 0.045, 0.01, d, 5); })));
  }
  const claw = (s) => part(b => { b.strut([0, 0, 0], [s * 0.22, 0.12, 0.26], 0.07, 0.06, c, 6); b.ball(s * 0.26, 0.16, 0.42, 0.17, 0.13, 0.22, c, 7, 4); b.strut([s * 0.22, 0.24, 0.5], [s * 0.2, 0.3, 0.82], 0.08, 0, d, 5); b.strut([s * 0.3, 0.1, 0.5], [s * 0.26, 0.1, 0.8], 0.07, 0, d, 5); });
  R.clawL = grp(R.body, -0.42, 0.36, 0.2, claw(-1)); R.clawR = grp(R.body, 0.42, 0.36, 0.2, claw(1));
  G.userData.rig = R; G.userData.held = { R: 'claw', L: 'claw' }; G.scale.setScalar(1.25);
  return G;
}

function parrot(team) {
  const G = new T.Group(), R = { type: 'parrot' }, g = '#38b000', y = '#ffd60a';
  R.root = grp(G, 0, 0, 0);
  R.body = grp(R.root, 0, 0.95, 0, part(b => { b.at(0, 0, 0, -0.5, 0, 0, () => {
    b.ball(0, 0, 0, 0.15, 0.22, 0.16, g, 8, 5); b.ball(0, -0.02, 0.1, 0.1, 0.16, 0.07, y, 6, 4); b.ball(0, 0.26, 0.05, 0.13, 0.13, 0.13, g, 8, 5);
    b.strut([0, 0.28, 0.15], [0, 0.2, 0.3], 0.065, 0.012, '#fb8500', 5); b.strut([0, 0.22, 0.14], [0, 0.17, 0.22], 0.04, 0, '#3a2a1c', 4);
    for (const s of [-1, 1]) { b.ball(s * 0.09, 0.3, 0.12, 0.04, 0.04, 0.03, '#ffffff', 5, 3); b.ball(s * 0.095, 0.3, 0.14, 0.018, 0.018, 0.012, BLK, 4, 3); b.strut([s * 0.05, -0.2, 0.04], [s * 0.06, -0.3, 0.1], 0.02, 0.012, '#fb8500', 4); }
    for (let i = -1; i <= 1; i++) b.quad([i * 0.05 - 0.04, -0.16, -0.08], [i * 0.05 + 0.04, -0.16, -0.08], [i * 0.1 + 0.05, -0.56, -0.2], [i * 0.1 - 0.05, -0.56, -0.2], i ? '#1d7ad6' : RED);
    b.disc(0, 0.16, 0.04, 0.115, 0.04, team, 8); b.ball(0, 0.38, 0.02, 0.135, 0.05, 0.135, BLK, 8, 3); b.box(0, 0.37, 0.17, 0.08, 0.05, 0.01, WHITE); }); }));
  const wing = (s) => part(b => { for (let i = 0; i < 4; i++) b.quad([0, 0, 0.06 - i * 0.02], [s * (0.2 + i * 0.1), 0.04, -0.02], [s * (0.26 + i * 0.1), -0.02, -0.22 - i * 0.03], [s * 0.04, -0.06, -0.1], i % 2 ? '#1d7ad6' : g); b.ball(s * 0.05, 0, 0.02, 0.07, 0.05, 0.09, g, 6, 3); });
  R.wingL = grp(R.body, -0.13, 0.07, -0.04, wing(-1)); R.wingR = grp(R.body, 0.13, 0.07, -0.04, wing(1));
  G.userData.rig = R; G.userData.held = { R: 'beak', L: 'none' };
  return G;
}

/** look is PIRATE[id].look (carries the id); team is the sash colour that marks whose side they are on. */
export function makePirate(look = {}, team = '#ffffff', variant = 0) {
  const S = (variant && STYLE[look.id + '2']) || STYLE[look.id] || { shirt: look.body, pants: '#3b4a6b', hat: look.hat || 'bandana', hatColor: look.hatColor, R: 'cutlass', scale: look.scale };
  if (S.species === 'crab') return crab(team);
  if (S.species === 'parrot') return parrot(team);
  return human(S, team);
}
