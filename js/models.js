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

// Pirates and deck assets have their own detailed builders.
export { makePirate } from './pirates3d.js';
export { makeAsset, makeRubble } from './assets3d.js';
export { T };
