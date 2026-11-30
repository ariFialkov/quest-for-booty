// Minimal touch + mouse orbit camera (drag to rotate, pinch / wheel to zoom, tap callback).
export class Orbit {
  constructor(camera, el, o = {}) {
    Object.assign(this, { camera, el, target: { x: 0, y: 2, z: 0 }, az: 0, pol: 1.0, r: 26, minR: 10, maxR: 60, minPol: 0.35, maxPol: 1.35, azLimit: null, az0: 0, onTap: null }, o);
    this.az0 = this.az;
    this.pts = new Map(); this.moved = 0; this.pinch = 0;
    this.h = {
      pointerdown: (e) => {
        this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.moved = 0; this.pinch = 0; try { el.setPointerCapture(e.pointerId); } catch {}
        this.grab = this.pts.size === 1 && !!this.onDown?.(e.clientX, e.clientY);      // a scene object took the drag instead of the camera
      },
      pointermove: (e) => {
        const p = this.pts.get(e.pointerId); if (!p) return;
        const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
        if (this.grab) { this.onDrag?.(e.clientX, e.clientY); return; }
        if (this.pts.size === 1) {
          this.moved += Math.abs(dx) + Math.abs(dy);
          this.az -= dx * 0.006; this.pol = Math.min(this.maxPol, Math.max(this.minPol, this.pol - dy * 0.005));
          if (this.azLimit != null) this.az = Math.min(this.az0 + this.azLimit, Math.max(this.az0 - this.azLimit, this.az));
        } else if (this.pts.size === 2) {
          const [a, b] = [...this.pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
          if (this.pinch) this.zoom(this.pinch / d);
          this.pinch = d; this.moved = 99;
        }
      },
      pointerup: (e) => {
        if (this.grab) { this.grab = false; this.onDrop?.(e.clientX, e.clientY); this.pts.delete(e.pointerId); return; }
        if (this.pts.has(e.pointerId) && this.pts.size === 1 && this.moved < 8 && this.onTap) this.onTap(e.clientX, e.clientY);
        this.pts.delete(e.pointerId); this.pinch = 0;
      },
      pointercancel: (e) => { if (this.grab) { this.grab = false; this.onDrop?.(-1, -1); } this.pts.delete(e.pointerId); this.pinch = 0; },
      wheel: (e) => { e.preventDefault(); this.zoom(e.deltaY > 0 ? 1.1 : 0.9); },
    };
    for (const k in this.h) el.addEventListener(k, this.h[k], { passive: false });
    this.apply();
  }
  zoom(f) { this.r = Math.min(this.maxR, Math.max(this.minR, this.r * f)); }
  pose() {
    const s = Math.sin(this.pol), t = this.target;
    return [t.x + this.r * s * Math.sin(this.az), t.y + this.r * Math.cos(this.pol), t.z + this.r * s * Math.cos(this.az), t.x, t.y, t.z];
  }
  apply() { const p = this.pose(); this.camera.position.set(p[0], p[1], p[2]); this.camera.lookAt(p[3], p[4], p[5]); }
  dispose() { for (const k in this.h) this.el.removeEventListener(k, this.h[k]); }
}
