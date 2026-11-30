// Home scene: your ship at anchor, showing everything you have built.
import { T, makeShip, makePirate, makeAsset, layoutAssets, BRIDGE_POS, DECK_Y } from './models.js';
import { ASSET, PIRATE, PLAYER_PALETTE } from './data.js';
import { S, shipLevel, ownedAssetList } from './state.js';
import { Orbit } from './orbit.js';

export class Harbor {
  constructor(world, camera, canvas) {
    Object.assign(this, { world, camera });
    this.root = new T.Group(); world.scene.add(this.root);
    const portrait = innerWidth < innerHeight;
    this.orbit = new Orbit(camera, canvas, { target: { x: 0.5, y: 4, z: 0 }, az: 0.7, pol: 1.2, r: portrait ? 42 : 30, minR: 14, maxR: 60 });
    this.rebuild();
  }
  rebuild() {
    if (this.ship) this.root.remove(this.ship);
    const ship = this.ship = makeShip(PLAYER_PALETTE, shipLevel()); this.root.add(ship);
    const br = makeAsset('bridge', PLAYER_PALETTE); br.position.set(BRIDGE_POS.x, BRIDGE_POS.y, BRIDGE_POS.z); ship.add(br);
    this.spin = [];
    const ids = ownedAssetList();
    for (const s of layoutAssets(ids.filter(id => ASSET[id].kind !== 'trap'), id => ASSET[id].kind === 'gun')) {
      const a = makeAsset(ASSET[s.id].model, PLAYER_PALETTE); a.position.set(s.x, s.y, s.z);
      a.rotation.y = s.z > 0.5 ? 0 : s.z < -0.5 ? Math.PI : Math.PI / 2; ship.add(a);
      if (a.userData.wheel) this.spin.push(a.userData.wheel);
    }
    ids.filter(id => ASSET[id].kind === 'trap').forEach((id, i) => { const a = makeAsset(ASSET[id].model); a.position.set(-0.4 + (i % 4) * 0.9, DECK_Y + 0.06, (i % 2 ? 1 : -1) * (0.9 + Math.floor(i / 4) * 0.5)); ship.add(a); });
    this.crew = [];
    let i = 0;
    for (const [id, c] of Object.entries(S.crew)) for (let k = 0; k < c.n && i < 12; k++, i++) {
      const p = makePirate(PIRATE[id].look, '#ffd60a'); ship.add(p);
      this.crew.push({ mesh: p, x: -4 + Math.random() * 9, z: (Math.random() - 0.5) * 4, tx: 0, tz: 0, wait: Math.random() * 3 });
    }
  }
  update(dt) {
    const t = performance.now() / 1000;
    this.ship.position.y = Math.sin(t * 0.9) * 0.12; this.ship.rotation.x = Math.sin(t * 0.7) * 0.025; this.ship.rotation.z = Math.sin(t * 0.5) * 0.012;
    for (const w of this.spin) w.rotation.z += dt * 1.5;
    for (const c of this.crew) {
      c.wait -= dt;
      if (c.wait <= 0) { c.tx = -4.6 + Math.random() * 9.8; c.tz = (Math.random() - 0.5) * 4.4; c.wait = 3 + Math.random() * 5; }
      const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz), P = c.mesh.userData.parts;
      const mv = d > 0.1;
      if (mv) { c.x += dx / d * dt * 1.2; c.z += dz / d * dt * 1.2; c.mesh.rotation.y = Math.atan2(dx, dz); }
      if (P.legL) { const sw = mv ? Math.sin(t * 9 + c.tx) * 0.6 : 0; P.legL.rotation.x = sw; P.legR.rotation.x = -sw; }
      c.mesh.position.set(c.x, DECK_Y + 0.06, c.z);
    }
    if (!this.orbit.pts.size) this.orbit.az += dt * 0.05;
    this.orbit.apply();
  }
  dispose() { this.orbit.dispose(); this.world.scene.remove(this.root); }
}
