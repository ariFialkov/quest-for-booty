// Scouting scene: seen from your own deck, a rival ship sits a short way off on the horizon.
import { T, makeShip, makePirate, makeAsset, layoutAssets, BRIDGE_POS, DECK_Y } from './models.js';
import { ASSET, PIRATE, PLAYER_PALETTE } from './data.js';
import * as St from './state.js';

function dressShip(pal, level, assets) {
  const ship = makeShip(pal, level);
  const br = makeAsset('bridge', pal); br.position.set(BRIDGE_POS.x, BRIDGE_POS.y, BRIDGE_POS.z); ship.add(br);
  for (const s of layoutAssets(assets.filter(id => ASSET[id].kind !== 'trap'), id => ASSET[id].kind === 'gun')) {   // traps stay hidden from the spyglass
    const a = makeAsset(ASSET[s.id].model, pal); a.position.set(s.x, s.y, s.z); a.rotation.y = s.z > 0.5 ? 0 : s.z < -0.5 ? Math.PI : Math.PI / 2; ship.add(a);
  }
  return ship;
}
export class Scout {
  constructor(world, camera) {
    Object.assign(this, { world, camera });
    this.root = new T.Group(); world.scene.add(this.root);
    this.portrait = innerWidth < innerHeight;
    this.mine = dressShip(PLAYER_PALETTE, St.shipLevel(), St.ownedAssetList()); this.root.add(this.mine);
    let i = 0;
    for (const [id, c] of Object.entries(St.S.crew)) for (let k = 0; k < c.n && i < 6; k++, i++) {
      const p = makePirate(PIRATE[id].look, '#ffd60a'); p.position.set(6.7 + (i % 3) * 0.85, DECK_Y + 0.78, -1.25 + Math.floor(i / 3) * 0.7); p.rotation.y = Math.PI - 0.2;   // lookouts on the forecastle this.mine.add(p);
    }
    this.home = new T.Vector3(this.portrait ? 12 : 17, 0, this.portrait ? -50 : -44);
    this.rival = null; this.leaving = [];
  }
  setRival(r) {
    if (this.rival) this.leaving.push({ g: this.rival, t: 0 });
    const g = dressShip(r.palette, r.level, r.assets);
    g.rotation.y = this.portrait ? 1.0 : 0.45; g.position.copy(this.home); g.position.x -= 60; g.userData.in = 0;
    this.root.add(g); this.rival = g;
  }
  update(dt) {
    const t = performance.now() / 1000;
    this.mine.position.y = Math.sin(t * 0.9) * 0.08; this.mine.rotation.x = Math.sin(t * 0.7) * 0.015;
    if (this.rival) {
      const g = this.rival; g.userData.in = Math.min(1, g.userData.in + dt / 1.1);
      const e = 1 - Math.pow(1 - g.userData.in, 3);
      g.position.set(this.home.x - 60 * (1 - e), Math.sin(t * 0.8 + 2) * 0.15, this.home.z); g.rotation.z = Math.sin(t * 0.6) * 0.02;
    }
    for (let i = this.leaving.length - 1; i >= 0; i--) { const l = this.leaving[i]; l.t += dt; l.g.position.x += dt * (20 + l.t * 90); if (l.t > 1.2) { this.root.remove(l.g); this.leaving.splice(i, 1); } }
    // over the shoulders of your lookouts on the forecastle, your own deck in the foreground
    this.camera.position.set(6.6 + Math.sin(t * 0.3) * 0.2, 5.0 + Math.sin(t * 0.9) * 0.06, 2.6);
    this.camera.lookAt(this.home.x - 3, this.portrait ? -9 : -6, this.home.z);
  }
  dispose() { this.world.scene.remove(this.root); }
}
