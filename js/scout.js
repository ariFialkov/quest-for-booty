// Scouting scene: seen from your own bow, a rival ship sits a short way off on the horizon.
import { T, makePirate, DECK_Y } from './models.js';
import { PIRATE, PLAYER_PALETTE } from './data.js';
import { dressShip, shipSpec } from './ships.js';
import * as St from './state.js';
import { animatePirate } from './anim.js';

export class Scout {
  constructor(world, camera) {
    Object.assign(this, { world, camera });
    this.root = new T.Group(); world.scene.add(this.root);
    this.portrait = innerWidth < innerHeight;
    const s = this.s = St.spec();
    this.mine = dressShip(PLAYER_PALETTE, St.S.ship, St.built(), { furled: true }); this.root.add(this.mine);
    this.lx = s.x1 - s.L * 0.2; this.ly = DECK_Y + s.deckH(this.lx);
    let i = 0;
    for (const [id, c] of Object.entries(St.S.crew)) for (let k = 0; k < c.n && i < 5; k++, i++) {   // lookouts at the bow rail
      const p = makePirate(PIRATE[id].look, '#ffd60a'); p.position.set(this.lx - 0.4 + i * 0.7, this.ly + 0.06, -Math.max(0.3, s.hw(this.lx + i * 0.7) - 1.1)); p.rotation.y = Math.PI - 0.2; this.mine.add(p); (this.crew || (this.crew = [])).push({ p, a: { act: i === 0 ? 'lookout' : 'idle', t: i * 2.1, phase: 0, q: 0, hit: 0, seed: i * 1.7, armed: i % 2 === 1 } });
    }
    this.home = new T.Vector3(); this.rival = null; this.leaving = [];
  }
  setRival(r) {
    if (this.rival) this.leaving.push({ g: this.rival, t: 0 });
    const L = shipSpec(r.level).L, g = dressShip(r.palette, r.level, r.layout, { traps: false });   // traps stay hidden from the spyglass
    this.home.set(this.lx + 8 + L * 0.2, 0, -(30 + L * (this.portrait ? 1.6 : 1.0)));
    g.rotation.y = this.portrait ? 1.0 : 0.45; g.position.copy(this.home); g.position.x -= 70; g.userData.in = 0;
    this.root.add(g); this.rival = g;
  }
  update(dt) {
    const t = performance.now() / 1000;
    for (const c of this.crew || []) { c.a.t += dt; animatePirate(c.p, c.a, dt); }
    this.mine.position.y = Math.sin(t * 0.9) * 0.1; this.mine.rotation.x = Math.sin(t * 0.7) * 0.02; this.mine.rotation.z = Math.sin(t * 0.55 + 1) * 0.012;
    if (this.rival) {
      const g = this.rival; g.userData.in = Math.min(1, g.userData.in + dt / 1.1);
      const e = 1 - Math.pow(1 - g.userData.in, 3);
      const drift = Math.sin(t * 0.11) * 5, yaw = g.rotation.y;                                   // sailing slowly along her heading
      g.position.set(this.home.x - 70 * (1 - e) + Math.cos(yaw) * drift, Math.sin(t * 0.8 + 2) * 0.16, this.home.z - Math.sin(yaw) * drift);
      g.rotation.z = Math.sin(t * 0.9 + 0.5) * 0.022; g.rotation.x = Math.sin(t * 0.62) * 0.03;
    }
    for (let i = this.leaving.length - 1; i >= 0; i--) { const l = this.leaving[i]; l.t += dt; l.g.position.x += dt * (20 + l.t * 90); if (l.t > 1.2) { this.root.remove(l.g); this.leaving.splice(i, 1); } }
    // over the shoulders of your lookouts, your own deck in the foreground
    this.camera.position.set(this.lx + Math.sin(t * 0.3) * 0.2, this.ly + 2.9 + Math.sin(t * 0.9) * 0.06, 2.4);
    this.camera.lookAt(this.home.x - 3, this.portrait ? -9 : -6, this.home.z);
  }
  dispose() { this.world.scene.remove(this.root); }
}
