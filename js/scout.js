// Scouting scene: you are under sail, stalking a rival that is running ahead off your port bow. Seen from your
// own bow over the shoulders of your lookouts. Both ships hold the same speed, so she stays the same distance off.
import { T, makePirate, DECK_Y } from './models.js';
import { PIRATE, PLAYER_PALETTE } from './data.js';
import { dressShip, shipSpec } from './ships.js';
import * as St from './state.js';
import { animatePirate } from './anim.js';

const IN_X = 14, IN_Z = 80;      // where a new rival starts, relative to her station: a little astern and well out to port

export class Scout {
  constructor(world, camera) {
    Object.assign(this, { world, camera });
    this.root = new T.Group(); world.scene.add(this.root);
    this.portrait = innerWidth < innerHeight;
    const s = this.s = St.spec();
    this.mine = dressShip(PLAYER_PALETTE, St.S.ship, St.built(), { sails: 'low' }); this.root.add(this.mine);
    this.lx = s.x1 - s.L * 0.2; this.ly = DECK_Y + s.deckH(this.lx); this.crew = [];
    let i = 0;
    for (const [id, c] of Object.entries(St.S.crew)) for (let k = 0; k < c.n && i < 5; k++, i++) {   // lookouts at the port bow rail
      const p = makePirate(PIRATE[id].look, '#ffd60a'); p.position.set(this.lx - 0.2 + i * 0.75, this.ly + 0.06, -Math.max(0.3, s.hw(this.lx + i * 0.75) - 1.0)); p.rotation.y = Math.PI * 0.72; this.mine.add(p);
      this.crew.push({ p, a: { act: i === 0 ? 'lookout' : 'idle', t: i * 2.1, phase: 0, q: 0, hit: 0, seed: i * 1.7, armed: i % 2 === 1 } });
    }
    this.home = new T.Vector3(); this.rival = null; this.leaving = []; this.rs = null;
    world.setSpeed(5.5);
  }
  setRival(r) {
    if (this.rival) this.leaving.push({ g: this.rival, s: this.rs, t: 0 });
    this.rs = shipSpec(r.level);
    const g = dressShip(r.palette, r.level, r.layout, { traps: false, sails: 'set' });      // traps stay hidden from the spyglass
    this.home.set(this.lx + 24 + this.rs.L * 0.9, 0, -(this.portrait ? 5 : 10) - this.rs.L * 0.22);
    g.userData.in = 0; g.position.copy(this.home); g.position.x -= IN_X; g.position.z -= IN_Z;      // she closes in from off to port (screen left), bow first
    this.root.add(g); this.rival = g;
  }
  update(dt) {
    const t = performance.now() / 1000, w = this.world, s = this.s;
    for (const c of this.crew) { c.a.t += dt; animatePirate(c.p, c.a, dt); }
    w.ride(this.mine, s.L, s.B, 1); w.wake(this.mine, s.L, s.B, dt);
    if (this.rival) {                                   // she runs ahead; we hold station on her quarter
      const g = this.rival; g.userData.in = Math.min(1, g.userData.in + dt / 3);
      const q = g.userData.in, e = q * q * (3 - 2 * q), slew = 6 * q * (1 - q);         // smooth slide across; she angles in while crossing and straightens up on station
      g.rotation.y = Math.sin(t * 0.21) * 0.07 * e - slew * 0.3;
      g.position.x = this.home.x - IN_X * (1 - e) + Math.sin(t * 0.13) * 2.5 * e; g.position.z = this.home.z - IN_Z * (1 - e) + Math.sin(t * 0.09 + 1) * 1.6 * e;
      w.ride(g, this.rs.L, this.rs.B, 1); w.wake(g, this.rs.L, this.rs.B, dt);
    }
    for (let i = this.leaving.length - 1; i >= 0; i--) {          // the one we passed up piles on sail and runs straight on ahead
      const l = this.leaving[i]; l.t += dt; l.g.rotation.y *= Math.max(0, 1 - dt * 2); l.g.position.x += dt * (10 + l.t * 26);
      w.ride(l.g, l.s.L, l.s.B, 1); w.wake(l.g, l.s.L, l.s.B, dt, 8);
      if (l.t > 4.2) { this.root.remove(l.g); this.leaving.splice(i, 1); }
    }
    this.camera.position.set(this.lx - 0.8 + Math.sin(t * 0.3) * 0.15, this.mine.position.y + this.ly + 3.1, -0.7);
    this.camera.lookAt(this.home.x - this.rs.L * 0.2, 2.2, this.home.z);
  }
  dispose() { this.world.scene.remove(this.root); }
}
