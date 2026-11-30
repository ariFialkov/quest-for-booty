// Shared procedural geometry builder. Everything static is baked into vertex-coloured meshes that share one
// material, so ships, deck assets and pirates all have the same flat-shaded look and cost very few draw calls.
import * as T from '../vendor/three.module.min.js';

const colCache = new Map();
const col = (hex) => { if (!colCache.has(hex)) colCache.set(hex, new T.Color(hex)); return colCache.get(hex); };
export const shade = (hex, k) => '#' + new T.Color(hex).multiplyScalar(k).getHexString();
export const mix = (a, b, k) => '#' + new T.Color(a).lerp(new T.Color(b), k).getHexString();
export const SOLID = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide });
export const SAIL = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide, transparent: true, opacity: 0.9 });
export const LINE = new T.LineBasicMaterial({ color: '#4a3a28', transparent: true, opacity: 0.7 });
const _v = new T.Vector3();
// Sails breathe in the wind and pennants flutter: a small vertex displacement shared by every sail mesh.
const uT = { value: 0 };
export function windify(m) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = uT;
    sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float bw = smoothstep(0.15, 0.6, position.x);
      transformed.x += sin(uT * 1.4 + position.y * 0.9 + position.z * 0.7) * 0.09 * bw;
      float fl = smoothstep(0.15, 1.5, -position.x);
      transformed.z += sin(uT * 7.0 + position.x * 4.5) * 0.17 * fl; transformed.y += cos(uT * 5.0 + position.x * 3.0) * 0.05 * fl;`);
  };
  m.customProgramCacheKey = () => 'wind';
  return m;
}
windify(SAIL);
export const tickWind = (t) => { uT.value = t; };

export class Bk {
  constructor() { this.p = []; this.c = []; this.m = null; }
  V(a) { if (!this.m) return a; _v.set(a[0], a[1], a[2]).applyMatrix4(this.m); return [_v.x, _v.y, _v.z]; }
  /** Run fn with a local transform (position, euler rotation, uniform scale). Nests. */
  at(x, y, z, rx, ry, rz, fn, s = 1) {
    const prev = this.m, M = new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(s, s, s));
    this.m = prev ? prev.clone().multiply(M) : M; fn(); this.m = prev; return this;
  }
  tri(a, b, c, hex, j = 0) { const k = col(hex), f = 1 + (j ? (Math.random() - 0.5) * j : 0); this.p.push(...this.V(a), ...this.V(b), ...this.V(c)); for (let i = 0; i < 3; i++) this.c.push(k.r * f, k.g * f, k.b * f); }
  quad(a, b, c, d, hex, j = 0) { const k = col(hex), f = 1 + (j ? (Math.random() - 0.5) * j : 0); a = this.V(a); b = this.V(b); c = this.V(c); d = this.V(d); this.p.push(...a, ...b, ...c, ...a, ...c, ...d); for (let i = 0; i < 6; i++) this.c.push(k.r * f, k.g * f, k.b * f); }
  box(cx, cy, cz, sx, sy, sz, hex, yaw = 0) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2, co = Math.cos(yaw), si = Math.sin(yaw);
    const P = (x, y, z) => [cx + x * co + z * si, cy + y, cz - x * si + z * co];
    const v = [P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(-hx, hy, -hz), P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz)];
    for (const [a, b, c, d] of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]) this.quad(v[a], v[b], v[c], v[d], hex);
  }
  /** Tapered prism between two points: masts, limbs, barrels, rails. r1 = 0 makes a cone. */
  strut(p0, p1, r0, r1, hex, n = 6) {
    const a = new T.Vector3(...p0), b = new T.Vector3(...p1), d = b.clone().sub(a).normalize();
    const u = new T.Vector3(0, 1, 0); if (Math.abs(d.y) > 0.95) u.set(1, 0, 0);
    const s = new T.Vector3().crossVectors(d, u).normalize(), t = new T.Vector3().crossVectors(d, s);
    const ring = (c, r) => Array.from({ length: n }, (_, i) => { const g = i / n * Math.PI * 2 + Math.PI / n; return [c.x + (s.x * Math.cos(g) + t.x * Math.sin(g)) * r, c.y + (s.y * Math.cos(g) + t.y * Math.sin(g)) * r, c.z + (s.z * Math.cos(g) + t.z * Math.sin(g)) * r]; });
    const A = ring(a, r0), B = ring(b, r1);
    for (let i = 0; i < n; i++) { const k = (i + 1) % n; this.quad(A[i], A[k], B[k], B[i], hex); if (r1 > 0) this.tri(B[i], B[k], p1, hex); if (r0 > 0) this.tri(A[k], A[i], p0, hex); }
  }
  disc(cx, cy, cz, r, h, hex, n = 10) { this.strut([cx, cy - h / 2, cz], [cx, cy + h / 2, cz], r, r, hex, n); }
  /** Low-poly ellipsoid. */
  ball(cx, cy, cz, rx, ry, rz, hex, lon = 8, lat = 5) {
    const P = (i, j) => { const th = j / lat * Math.PI, ph = i / lon * Math.PI * 2; return [cx + Math.sin(th) * Math.cos(ph) * rx, cy + Math.cos(th) * ry, cz + Math.sin(th) * Math.sin(ph) * rz]; };
    for (let j = 0; j < lat; j++) for (let i = 0; i < lon; i++) {
      if (j === 0) this.tri(P(i, 0), P(i + 1, 1), P(i, 1), hex); else if (j === lat - 1) this.tri(P(i, j), P(i + 1, j), P(i, lat), hex);
      else this.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), hex);
    }
  }
  mesh(material = SOLID) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    return new T.Mesh(g, material);
  }
}
export { T };
