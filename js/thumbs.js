// Portraits rendered from the real 3D models, for cards and menus. Each is rendered once and cached as a data URL.
import * as T from '../vendor/three.module.min.js';
import { makeAsset } from './assets3d.js';
import { makePirate } from './pirates3d.js';
import { buildShip } from './ships.js';
import { PIRATE, PLAYER_PALETTE } from './data.js';
import { animatePirate, animateAsset } from './anim.js';

const SIZE = 160, cache = new Map();
let r, scene, cam;
function init() {
  r = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(SIZE, SIZE, false); r.setClearColor(0x000000, 0);
  scene = new T.Scene(); scene.add(new T.HemisphereLight('#ffffff', '#7fb6c9', 1.6));
  const sun = new T.DirectionalLight('#fff3d6', 2.0); sun.position.set(3, 6, 4); scene.add(sun);
  cam = new T.PerspectiveCamera(30, 1, 0.1, 400);
}
/** kind: 'a' asset id, 'p' pirate id, 's' ship class. Returns a PNG data URL ('' if WebGL is unavailable). */
export function thumb(kind, id) {
  const key = kind + ':' + id;
  if (cache.has(key)) return cache.get(key);
  let url = '';
  try {
    if (!r) init();
    const pair = kind === 'p' && PIRATE[id].pair ? makePirate(PIRATE[id].look, '#ffd60a', 1) : null;
    const obj = kind === 'p' ? makePirate(PIRATE[id].look, '#ffd60a') : kind === 's' ? buildShip(PLAYER_PALETTE, id) : makeAsset(id, PLAYER_PALETTE);
    const dir = kind === 'p' ? [0.55, 0.35, 1] : kind === 's' ? [0.75, 0.45, 1] : [0.8, 0.7, 1];
    if (kind === 'p') animatePirate(obj, { act: 'pose', t: 0.3, phase: 0, q: 0, hit: 0, seed: 0 }, 1); else if (kind === 'a') animateAsset(obj, id, { trigT: 9 }, 0.4, 0.016);
    if (pair) { animatePirate(pair, { act: 'pose', t: 0.3, phase: 0, q: 0, hit: 0, seed: 2 }, 1); pair.position.set(0.62, 0, -0.25); obj.add(pair); pair.scale.multiplyScalar(1 / obj.scale.x); }
    scene.add(obj); obj.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(obj), c = box.getCenter(new T.Vector3()), rad = box.getSize(new T.Vector3()).length() / 2;
    const d = new T.Vector3(...dir).normalize().multiplyScalar(rad / Math.sin(cam.fov / 2 * Math.PI / 180) * 0.96);
    cam.position.copy(c).add(d); cam.lookAt(c); cam.updateProjectionMatrix();
    r.render(scene, cam); url = r.domElement.toDataURL('image/png');
    scene.remove(obj); obj.traverse(o => o.geometry?.dispose());
  } catch { url = ''; }
  cache.set(key, url); return url;
}
export const thumbImg = (kind, id, cls = 'th') => { const u = thumb(kind, id); return u ? `<img class="${cls}" src="${u}" alt="" draggable="false">` : `<i class="${cls} th-none"></i>`; };
