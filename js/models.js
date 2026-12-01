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
  const waveH = (x, z, t = uT.value) => { let h = 0; const px = x + uOff.value.x, pz = z + uOff.value.y; for (const w of WAVES) h += w.amp * Math.sin(w.k * (w.dx * px + w.dz * pz) - w.sp * t); return h; };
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
  /** Bow wave, side wash, stern wake and spray for a ship moving at `extra` on top of the sea's flow. */
  function wake(ship, L, B, dt, extra = 0) {
    const rel = speed + extra, u = ship.userData; u.wk = (u.wk || 0) + rel * dt * 4.2;
    const c = Math.cos(ship.rotation.y), sn = -Math.sin(ship.rotation.y), lx = -sn, lz = c, P = ship.position, R = Math.random;
    while (u.wk >= 1) {
      u.wk -= 1; const sd = R() < 0.5 ? 1 : -1, pick = R();
      if (pick < 0.4) { const a = -L / 2 + R() * 1.2 - 0.6, b2 = (R() - 0.5) * B * 0.7; emit(P.x + c * a + lx * b2, P.z + sn * a + lz * b2, { size: 0.28 + R() * 0.4, life: 2.6 + R() * 2.4, grow: 1.5 }); }
      else if (pick < 0.75) { const a = L / 2 - 0.5 - R() * 2.5, b2 = sd * (B * 0.14 + R() * 0.5); emit(P.x + c * a + lx * b2, P.z + sn * a + lz * b2, { vx: lx * sd * (0.9 + R()), vz: lz * sd * (0.9 + R()), size: 0.22 + R() * 0.24, life: 1.6 + R() }); }
      else if (pick < 0.9 || rel < 5) { const a = (R() - 0.5) * L * 0.8, b2 = sd * (B * 0.5 + 0.25); emit(P.x + c * a + lx * b2, P.z + sn * a + lz * b2, { vx: lx * sd * 0.4, vz: lz * sd * 0.4, size: 0.18 + R() * 0.2, life: 1.2 + R() }); }
      else { const a = L / 2 - 0.3; emit(P.x + c * a, P.z + sn * a, { y: 0.5, vy: 2.4 + R() * 3, vx: lx * sd * (1 + R() * 2.2) + c * 1.2, vz: lz * sd * (1 + R() * 2.2) + sn * 1.2, size: 0.1 + R() * 0.1, life: 1.3, grow: 0 }); }
    }
  }
  // far islands
  const isl = [[-120, -150, 22], [150, -110, 16], [70, 170, 26], [-170, 90, 18], [260, 60, 20]], isles = [];
  for (const [x, z, r] of isl) {
    const G = new T.Group(); G.position.set(x, 0, z);
    m('cyl', '#ffe3a3', r, 1.6, r, 0, 0.2, 0, G);
    m('cone', '#59c96b', r * 0.62, r * 0.75, r * 0.62, r * 0.1, r * 0.4, 0, G);
    m('cone', '#3fae5a', r * 0.4, r * 0.5, r * 0.4, -r * 0.35, r * 0.3, r * 0.2, G);
    scene.add(G); isles.push(G);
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
    const dt = Math.min(0.1, Math.max(0, t - lastT)); lastT = t;
    speed += (wantSpeed - speed) * Math.min(1, dt * 0.9);
    uT.value = t; uOff.value.x = (uOff.value.x + speed * dt) % 60000;
    for (const G of isles) { G.position.x -= speed * dt; if (G.position.x < -330) { G.position.x += 660; G.position.z = (Math.random() < 0.5 ? -1 : 1) * (90 + Math.random() * 110); } }   // the world slides past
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
  return { scene, tick, waveH, ride, wake, setSpeed: (v) => { wantSpeed = v; }, get speed() { return speed; } };
}

// Pirates and deck assets have their own detailed builders.
export { makePirate } from './pirates3d.js';
export { makeAsset, makeRubble } from './assets3d.js';
export { T };
