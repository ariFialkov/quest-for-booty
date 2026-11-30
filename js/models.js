// Procedural low-poly models: world, ships, pirates, deck assets. No external art needed.
import * as T from '../vendor/three.module.min.js';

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

  const seaGeo = new T.PlaneGeometry(700, 700, 70, 70); seaGeo.rotateX(-Math.PI / 2);
  const sea = new T.Mesh(seaGeo, new T.MeshLambertMaterial({ color: '#17bfd0', flatShading: true }));
  scene.add(sea);
  const base = seaGeo.attributes.position.array.slice();
  const deep = m('box', mat('#0e8fa8'), 700, 1, 700, 0, -2.2, 0, scene); deep.material.fog = true;

  // far islands
  const isl = [[-120, -150, 22], [150, -110, 16], [70, 170, 26], [-170, 90, 18]];
  for (const [x, z, r] of isl) {
    const G = new T.Group(); G.position.set(x, 0, z);
    m('cyl', '#ffe3a3', r, 1.6, r, 0, 0.2, 0, G);
    m('cone', '#59c96b', r * 0.62, r * 0.75, r * 0.62, r * 0.1, r * 0.4, 0, G);
    m('cone', '#3fae5a', r * 0.4, r * 0.5, r * 0.4, -r * 0.35, r * 0.3, r * 0.2, G);
    scene.add(G);
  }
  const clouds = [];
  for (let i = 0; i < 9; i++) {
    const G = new T.Group(), white = mat('#ffffff', { fog: false });
    for (let j = 0; j < 4; j++) m('sph', white, 7 + Math.random() * 6, 4 + Math.random() * 2, 6, j * 8 - 12, Math.random() * 2, Math.random() * 4, G);
    G.position.set((Math.random() - 0.5) * 420, 55 + Math.random() * 30, (Math.random() - 0.5) * 420);
    scene.add(G); clouds.push(G);
  }
  function tick(t) {
    const p = seaGeo.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) {
      const x = base[i], z = base[i + 2];
      p[i + 1] = Math.sin(x * 0.11 + t * 1.3) * 0.28 + Math.cos(z * 0.13 + t * 1.1) * 0.24 + Math.sin((x + z) * 0.05 + t * 0.7) * 0.2;
    }
    seaGeo.attributes.position.needsUpdate = true;
    seaGeo.computeVertexNormals();
    for (const cl of clouds) { cl.position.x += 0.02; if (cl.position.x > 230) cl.position.x = -230; }
  }
  return { scene, tick };
}

// ---------------- Ship ----------------
const OUTLINE = [[-10, -2.3], [-6, -2.9], [2, -3.0], [6.5, -2.4], [9.5, -1.2], [11.5, 0], [9.5, 1.2], [6.5, 2.4], [2, 3.0], [-6, 2.9], [-10, 2.3]];
export const MAST_X = [0.5, 4.6, -4.4];

function makeMast(pal, h, sails) {
  const G = new T.Group();
  m('cyl', WOOD_D, 0.2, h, 0.2, 0, h / 2, 0, G);
  let y = 3.4;
  const sailMat = mat(pal.sail, { side: T.DoubleSide, transparent: true, opacity: 0.85 });
  for (let i = 0; i < sails; i++) {
    const w = 5.2 - i * 1.1, sh = 2.5 - i * 0.3;
    m('cyl', WOOD_D, 0.09, w + 0.6, 0.09, 0, y + sh, 0, G).rotation.x = Math.PI / 2;
    const sg = new T.PlaneGeometry(w, sh, 4, 3), p = sg.attributes.position;
    for (let k = 0; k < p.count; k++) p.setZ(k, Math.cos(p.getX(k) / w * Math.PI) * 0.5 * Math.cos(p.getY(k) / sh * 2));
    sg.rotateY(Math.PI / 2);
    const s = new T.Mesh(sg, sailMat); s.position.set(0, y + sh / 2, 0); G.add(s);
    if (i === 0) m('box', pal.trim, 0.04, sh * 0.5, w * 0.16, 0.5, y + sh / 2, 0, G);   // sail emblem stripe
    y += sh + 0.35;
  }
  m('cyl', WOOD, 0.55, 0.4, 0.55, 0, h - 1.1, 0, G);                                      // crow's nest
  const flag = m('box', pal.flag, 1.3, 0.7, 0.04, 0.7, h + 0.1, 0, G);
  G.userData.flag = flag;
  return G;
}

export function makeShip(pal, level = 1) {
  const G = new T.Group(), depth = 3.4;
  const shape = new T.Shape(OUTLINE.map(([x, z]) => new T.Vector2(x, z)));
  const hg = new T.ExtrudeGeometry(shape, { depth, steps: 4, bevelEnabled: false });
  hg.rotateX(Math.PI / 2); hg.translate(0, DECK_Y, 0);
  const p = hg.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (DECK_Y - p.getY(i)) / depth;
    p.setX(i, p.getX(i) * (1 - 0.1 * t) - t * 0.3); p.setZ(i, p.getZ(i) * (1 - 0.62 * t * t));
  }
  hg.computeVertexNormals();
  G.add(new T.Mesh(hg, mat(pal.hull)));
  // trim band + deck
  const band = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: 0.38, bevelEnabled: false }), mat(pal.trim));
  band.geometry.rotateX(Math.PI / 2); band.scale.set(1.012, 1, 1.03); band.position.y = DECK_Y + 0.02; G.add(band);
  const deck = new T.Mesh(new T.ShapeGeometry(shape), mat(WOOD_L));
  deck.geometry.rotateX(Math.PI / 2); deck.scale.set(0.985, 1, 0.97); deck.position.y = DECK_Y + 0.04;
  deck.material = mat(WOOD_L, { side: T.DoubleSide }); G.add(deck);
  for (let x = -5; x <= 6; x += 1.6) m('box', '#d4a264', 0.05, 0.02, 5.4, x, DECK_Y + 0.06, 0, G);
  // rails
  for (let i = 0; i < OUTLINE.length; i++) {
    const [x1, z1] = OUTLINE[i], [x2, z2] = OUTLINE[(i + 1) % OUTLINE.length];
    const len = Math.hypot(x2 - x1, z2 - z1), r = m('box', WOOD_D, len, 0.1, 0.12, (x1 + x2) / 2, DECK_Y + 0.55, (z1 + z2) / 2 * 0.97, G);
    r.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    m('box', WOOD_D, 0.12, 0.55, 0.12, x1, DECK_Y + 0.28, z1 * 0.97, G);
  }
  // quarterdeck + forecastle + cabin details
  m('box', WOOD, 4.2, 1.1, 5.0, -7.8, DECK_Y + 0.55, 0, G);
  m('box', WOOD_L, 4.3, 0.08, 5.1, -7.8, DECK_Y + 1.12, 0, G);
  m('box', WOOD, 3.0, 0.7, 3.6, 7.7, DECK_Y + 0.35, 0, G);
  m('box', WOOD_L, 3.1, 0.08, 3.7, 7.7, DECK_Y + 0.72, 0, G);
  for (const z of [-1.2, 1.2]) m('box', '#ffe9a8', 0.06, 0.5, 0.6, -5.68, DECK_Y + 0.6, z, G);   // cabin windows
  m('box', WOOD_D, 0.06, 0.8, 0.6, -5.68, DECK_Y + 0.42, 0, G);                                   // cabin door
  const bow = m('cyl', WOOD_D, 0.12, 4.5, 0.12, 12.4, DECK_Y + 0.9, 0, G); bow.rotation.z = -Math.PI / 2 + 0.3;
  m('sph', '#ffd166', 0.28, 0.28, 0.28, -10.1, DECK_Y + 2.0, 0, G);                               // stern lantern
  for (let x = -4; x <= 5; x += 3) for (const s of [-1, 1]) m('box', '#2b2118', 0.7, 0.5, 0.1, x, DECK_Y - 1.0, s * 2.78, G); // gun ports
  // masts
  const masts = [];
  const n = level >= 6 ? 3 : level >= 3 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const mast = makeMast(pal, i === 0 ? 10 : 8, i === 0 ? 3 : 2);
    mast.position.set(MAST_X[i], DECK_Y, 0); G.add(mast); masts.push(mast);
  }
  G.userData.masts = masts;
  return G;
}

// ---------------- Pirates ----------------
export function makePirate(look = {}, teamColor) {
  const G = new T.Group(), s = look.scale || 1, parts = {};
  if (look.shape === 'crab') {
    m('sph', look.body, 0.55, 0.3, 0.42, 0, 0.35, 0, G);
    for (const sx of [-1, 1]) {
      const claw = m('sph', look.body, 0.2, 0.16, 0.26, sx * 0.6, 0.45, 0.35, G);
      if (sx > 0) parts.armR = claw;
      m('sph', '#ffffff', 0.07, 0.07, 0.07, sx * 0.15, 0.7, 0.3, G);
      m('sph', '#111111', 0.035, 0.035, 0.035, sx * 0.15, 0.7, 0.36, G);
      for (let i = 0; i < 3; i++) m('box', look.body, 0.3, 0.06, 0.06, sx * 0.6, 0.15, -0.2 + i * 0.2, G).rotation.z = sx * -0.6;
    }
    if (teamColor) m('box', teamColor, 0.5, 0.06, 0.2, 0, 0.64, -0.1, G);
    G.scale.setScalar(s); G.userData.parts = parts; return G;
  }
  const skin = look.skin || '#f2c9a0';
  parts.legL = m('box', '#3b3b4f', 0.14, 0.3, 0.14, -0.1, 0.15, 0, G);
  parts.legR = m('box', '#3b3b4f', 0.14, 0.3, 0.14, 0.1, 0.15, 0, G);
  m('cyl', look.body || '#ff5a5f', 0.23, 0.42, 0.2, 0, 0.5, 0, G);
  m('cyl', teamColor || '#ffffff', 0.235, 0.09, 0.205, 0, 0.36, 0, G);                 // sash shows team
  m('sph', skin, 0.21, 0.21, 0.21, 0, 0.92, 0, G);
  m('sph', '#111111', 0.03, 0.035, 0.03, 0.08, 0.95, 0.19, G);
  m('box', '#111111', 0.1, 0.07, 0.02, -0.08, 0.95, 0.195, G);                          // eyepatch
  if (look.beard) m('sph', look.beard, 0.17, 0.14, 0.12, 0, 0.8, 0.1, G);
  const hc = look.hatColor || '#e63946';
  switch (look.hat) {
    case 'bandana': m('sph', hc, 0.22, 0.13, 0.22, 0, 1.02, 0, G); m('box', hc, 0.06, 0.06, 0.16, 0.14, 0.98, -0.2, G); break;
    case 'tricorn': m('cyl', hc, 0.33, 0.05, 0.33, 0, 1.08, 0, G); m('cyl', hc, 0.17, 0.16, 0.17, 0, 1.16, 0, G); break;
    case 'captain': m('box', hc, 0.62, 0.06, 0.34, 0, 1.08, 0, G); m('box', hc, 0.4, 0.22, 0.26, 0, 1.2, 0, G); m('sph', '#ffffff', 0.05, 0.05, 0.03, 0, 1.2, 0.14, G); break;
    case 'cap': m('cyl', hc, 0.2, 0.1, 0.2, 0, 1.1, 0, G); m('box', hc, 0.22, 0.03, 0.16, 0, 1.07, 0.2, G); break;
    case 'chef': m('cyl', hc, 0.16, 0.26, 0.16, 0, 1.2, 0, G); m('sph', hc, 0.2, 0.12, 0.2, 0, 1.36, 0, G); break;
  }
  for (const sx of [-1, 1]) {
    const arm = new T.Group(); arm.position.set(sx * 0.28, 0.68, 0);
    m('box', skin, 0.1, 0.32, 0.1, 0, -0.14, 0, arm);
    G.add(arm); parts[sx > 0 ? 'armR' : 'armL'] = arm;
  }
  const w = new T.Group(); w.position.set(0, -0.3, 0.05); parts.armR.add(w);
  switch (look.weapon) {
    case 'sword': m('box', '#dfe7ee', 0.04, 0.5, 0.07, 0, 0.22, 0.1, w); m('box', '#ffc93c', 0.16, 0.04, 0.05, 0, 0, 0.1, w); break;
    case 'hook': m('cone', '#aeb8c2', 0.06, 0.22, 0.06, 0, 0, 0.08, w).rotation.x = Math.PI / 2; break;
    case 'pistol': m('box', IRON, 0.06, 0.08, 0.3, 0, 0, 0.16, w); break;
    case 'musket': m('box', WOOD_D, 0.05, 0.06, 0.7, 0, 0, 0.3, w); break;
    case 'mallet': m('box', WOOD_D, 0.04, 0.4, 0.04, 0, 0.16, 0.08, w); m('box', '#8d99ae', 0.2, 0.14, 0.14, 0, 0.36, 0.08, w); break;
    case 'axe': m('box', WOOD_D, 0.04, 0.5, 0.04, 0, 0.2, 0.08, w); m('box', '#aeb8c2', 0.04, 0.2, 0.24, 0, 0.4, 0.14, w); break;
    case 'keg': m('cyl', WOOD_D, 0.1, 0.16, 0.1, 0, 0, 0.1, w); break;
    case 'scope': m('cyl', '#ffc93c', 0.04, 0.34, 0.04, 0, 0, 0.18, w).rotation.x = Math.PI / 2; break;
    case 'cannon': m('cyl', '#22262b', 0.11, 0.6, 0.11, 0, 0.05, 0.26, w).rotation.x = Math.PI / 2; break;
  }
  parts.armR.rotation.x = -0.5;
  G.scale.setScalar(s); G.userData.parts = parts;
  return G;
}

// ---------------- Deck assets ----------------
export function makeAsset(model, pal = { trim: '#ffc93c', hull: WOOD }) {
  const G = new T.Group();
  switch (model) {
    case 'bridge': {
      m('box', WOOD, 2.2, 1.5, 3.0, 0, 0.75, 0, G);
      m('box', pal.trim, 2.5, 0.18, 3.3, 0, 1.58, 0, G);
      m('box', '#e63946', 1.9, 0.5, 2.6, 0, 1.9, 0, G);
      m('box', '#ffe9a8', 0.06, 0.55, 2.0, 1.12, 0.95, 0, G);
      const wheel = m('cyl', WOOD_D, 0.42, 0.07, 0.42, 1.5, 0.75, 0, G); wheel.rotation.z = Math.PI / 2;
      m('box', WOOD_D, 0.1, 0.6, 0.1, 1.45, 0.3, 0, G);
      break;
    }
    case 'mastbase': m('cyl', pal.trim, 0.5, 0.5, 0.5, 0, 0.25, 0, G); m('cyl', IRON, 0.54, 0.12, 0.54, 0, 0.5, 0, G); break;
    case 'chest': m('box', WOOD_D, 0.8, 0.45, 0.55, 0, 0.23, 0, G); m('box', '#ffc93c', 0.84, 0.12, 0.58, 0, 0.5, 0, G); m('sph', '#5ad1ff', 0.12, 0.12, 0.12, 0, 0.62, 0, G); break;
    case 'swivel': { m('cyl', WOOD_D, 0.1, 0.7, 0.1, 0, 0.35, 0, G); const b = new T.Group(); b.position.y = 0.78; m('cyl', IRON, 0.11, 0.9, 0.11, 0, 0, 0.3, b).rotation.x = Math.PI / 2; G.add(b); G.userData.barrel = b; break; }
    case 'cannon': { m('box', WOOD_D, 0.7, 0.3, 1.0, 0, 0.25, 0, G); for (const x of [-0.4, 0.4]) for (const z of [-0.3, 0.3]) m('cyl', '#3a2a1a', 0.2, 0.1, 0.2, x, 0.2, z, G).rotation.z = Math.PI / 2; const b = new T.Group(); b.position.y = 0.55; m('cyl', '#1e2227', 0.2, 1.4, 0.24, 0, 0, 0.35, b).rotation.x = Math.PI / 2; G.add(b); G.userData.barrel = b; break; }
    case 'lasher': { m('cyl', IRON, 0.35, 0.25, 0.35, 0, 0.13, 0, G); const b = new T.Group(); b.position.y = 0.4; m('box', '#aeb8c2', 1.8, 0.05, 0.14, 0, 0, 0, b); m('box', '#aeb8c2', 0.14, 0.05, 1.8, 0, 0, 0, b); G.add(b); G.userData.spin = b; break; }
    case 'catapult': { m('box', WOOD_D, 0.9, 0.2, 1.4, 0, 0.12, 0, G); for (const x of [-0.4, 0.4]) m('box', WOOD, 0.1, 0.9, 0.1, x, 0.55, 0, G); const b = new T.Group(); b.position.y = 0.9; m('box', WOOD, 0.1, 0.1, 1.6, 0, 0.1, 0.3, b); m('sph', IRON, 0.2, 0.2, 0.2, 0, 0.2, 1.0, b); G.add(b); b.rotation.x = -0.5; G.userData.barrel = b; break; }
    case 'keg': m('cyl', WOOD_D, 0.3, 0.55, 0.3, 0, 0.28, 0, G); m('cyl', IRON, 0.31, 0.06, 0.31, 0, 0.42, 0, G); m('cyl', IRON, 0.31, 0.06, 0.31, 0, 0.14, 0, G); break;
    case 'spike': m('box', IRON, 0.9, 0.06, 0.9, 0, 0.03, 0, G); for (let i = 0; i < 9; i++) m('cone', '#cfd8e3', 0.07, 0.35, 0.07, (i % 3 - 1) * 0.28, 0.22, (Math.floor(i / 3) - 1) * 0.28, G); break;
    case 'bucket': m('cyl', '#8d99ae', 0.22, 0.3, 0.18, 0, 0.15, 0, G); m('cyl', '#4cc9f0', 0.2, 0.02, 0.2, 0, 0.3, 0, G); break;
    case 'barricade': m('box', WOOD_D, 1.6, 0.7, 0.2, 0, 0.35, 0, G); for (const x of [-0.6, 0, 0.6]) m('cone', WOOD, 0.1, 0.4, 0.1, x, 0.9, 0, G); break;
    case 'rope': m('cyl', WOOD_D, 0.08, 1.4, 0.08, 0, 0.7, 0, G); m('cyl', ROPE, 0.2, 0.25, 0.2, 0, 0.2, 0, G); break;
    case 'plate': m('box', '#8d99ae', 1.2, 0.12, 0.9, 0, 0.06, 0, G); for (const x of [-0.45, 0.45]) for (const z of [-0.3, 0.3]) m('sph', IRON, 0.05, 0.05, 0.05, x, 0.13, z, G); break;
    case 'crate': m('box', WOOD, 0.7, 0.7, 0.7, 0, 0.35, 0, G); m('box', WOOD_D, 0.74, 0.08, 0.74, 0, 0.35, 0, G); break;
    case 'crane': { m('cyl', WOOD_D, 0.12, 1.8, 0.12, 0, 0.9, 0, G); const a = m('box', WOOD_D, 0.1, 0.1, 1.5, 0, 1.7, 0.6, G); a.rotation.x = -0.3; m('box', WOOD, 0.4, 0.4, 0.4, 0, 0.9, 1.2, G); break; }
    case 'bell': m('sph', '#e9c46a', 0.45, 0.55, 0.45, 0, 0.55, 0, G); m('cyl', IRON, 0.47, 0.08, 0.47, 0, 0.3, 0, G); m('sph', '#4cc9f0', 0.15, 0.15, 0.08, 0, 0.6, 0.4, G); break;
    case 'mine': { for (const x of [-0.35, 0.35]) m('box', WOOD_D, 0.1, 1.3, 0.1, x, 0.65, 0, G); m('cyl', WOOD, 0.18, 0.9, 0.18, 0, 1.2, 0, G).rotation.z = Math.PI / 2; m('box', '#b8c4d6', 0.4, 0.3, 0.4, 0, 0.15, 0, G); break; }
    case 'mill': { m('box', '#e76f51', 0.9, 0.7, 0.9, 0, 0.35, 0, G); m('cone', '#6d2e1f', 0.75, 0.45, 0.75, 0, 0.92, 0, G).rotation.y = Math.PI / 4; const b = new T.Group(); b.position.set(0, 0.5, 0.5); m('box', WOOD_L, 1.1, 0.12, 0.04, 0, 0, 0, b); m('box', WOOD_L, 0.12, 1.1, 0.04, 0, 0, 0, b); G.add(b); G.userData.wheel = b; break; }
    case 'still': m('sph', '#d98a4e', 0.42, 0.5, 0.42, 0, 0.5, 0, G); m('cyl', '#d98a4e', 0.12, 0.5, 0.12, 0, 1.1, 0, G); m('cyl', '#b86b34', 0.05, 0.7, 0.05, 0.35, 1.2, 0, G).rotation.z = Math.PI / 2.6; m('cyl', WOOD_D, 0.2, 0.3, 0.2, 0.7, 0.15, 0, G); break;
    default: m('box', WOOD, 0.6, 0.6, 0.6, 0, 0.3, 0, G);
  }
  return G;
}

export function makeRubble() {
  const G = new T.Group();
  for (let i = 0; i < 6; i++) {
    const b = m('box', i % 2 ? '#4a3b2f' : '#2f2620', 0.2 + Math.random() * 0.4, 0.1 + Math.random() * 0.15, 0.15 + Math.random() * 0.3,
      (Math.random() - 0.5) * 0.9, 0.08, (Math.random() - 0.5) * 0.9, G);
    b.rotation.y = Math.random() * 3;
  }
  return G;
}

// Deck slot layout shared by harbour + battle. Returns [{id, x, z, y}] in ship-local coords.
const EDGE = [[-3.6, 2.1], [-3.6, -2.1], [2.6, 2.2], [2.6, -2.2], [-1.2, 2.2], [-1.2, -2.2], [5.0, 1.7], [5.0, -1.7]];
const INNER = [[-3.4, 0], [3.2, 0], [-1.7, 0.7], [2.0, -0.8], [-1.9, -0.9], [4.6, 0], [1.9, 0.9], [-4.6, 1.0], [-4.6, -1.0]];
export function layoutAssets(ids, isGun) {
  const e = EDGE.slice(), n = INNER.slice(), out = [];
  for (const id of ids) {
    const gun = isGun(id);
    const s = (gun ? e.shift() || n.shift() : n.shift() || e.shift());
    if (!s) break;
    out.push({ id, x: s[0], z: s[1], y: DECK_Y + 0.06 });
  }
  return out;
}
export const BRIDGE_POS = { x: -6.9, z: 0, y: DECK_Y + 1.16 };
export const MAST_POS = { x: MAST_X[0], z: 0, y: DECK_Y + 0.06 };
export { T };
