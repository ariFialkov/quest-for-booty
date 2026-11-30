// Home scene: your ship as a living base. Crew walk to stills, mills and mines and work them, carpenters hammer
// at whatever is under construction, and each building shows a tag you can tap to collect what it has made.
import { T, makeShip, makePirate, makeAsset, layoutAssets, BRIDGE_POS, DECK_Y, mat } from './models.js';
import { ASSET, PIRATE, PLAYER_PALETTE, CUR } from './data.js';
import * as St from './state.js';
import { Orbit } from './orbit.js';

const v3 = new T.Vector3();
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Harbor {
  constructor(world, camera, canvas, tagLayer, hooks = {}) {
    Object.assign(this, { world, camera, tagLayer, hooks });
    this.root = new T.Group(); world.scene.add(this.root);
    const portrait = innerWidth < innerHeight;
    this.orbit = new Orbit(camera, canvas, { target: { x: 0.5, y: 3.4, z: 0 }, az: 0.7, pol: 1.12, r: portrait ? 40 : 27, minR: 11, maxR: 60 });
    this.acc = 0;
    this.rebuild();
  }
  rebuild() {
    if (this.ship) this.root.remove(this.ship);
    this.tagLayer.innerHTML = '';
    const S = St.S, ship = this.ship = makeShip(PLAYER_PALETTE, St.shipLevel()); this.root.add(ship);
    const br = makeAsset('bridge', PLAYER_PALETTE); br.position.set(BRIDGE_POS.x, BRIDGE_POS.y, BRIDGE_POS.z); ship.add(br);
    this.spin = []; this.sites = []; const jobs = [];
    const owned = St.ownedAssetList().map(id => ({ id })), building = S.builds.map(b => ({ id: b.id, build: b }));
    const all = [...owned, ...building], solid = all.filter(e => ASSET[e.id].kind !== 'trap');
    const slots = layoutAssets(solid.map(e => e.id), id => ASSET[id].kind === 'gun');
    const seenStore = new Set();
    const tag = (cls) => { const b = document.createElement('button'); b.className = 'htag ' + cls; b.innerHTML = '<span></span><div class="tbar"><i></i></div>'; this.tagLayer.appendChild(b); return b; };
    const site = (e, x, z) => {
      const a = ASSET[e.id]; let mesh;
      if (e.build) {
        mesh = new T.Group(); const crate = makeAsset('crate'); crate.scale.setScalar(0.8); mesh.add(crate);
        for (const [px, pz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) { const p = new T.Mesh(new T.BoxGeometry(0.07, 1.3, 0.07), mat('#d9c38c')); p.position.set(px, 0.65, pz); mesh.add(p); }
        const el = tag('build'); this.sites.push({ kind: 'build', e, a, x, z, el }); jobs.push({ x, z, kind: 'build' });
      } else {
        mesh = makeAsset(a.model, PLAYER_PALETTE); mesh.rotation.y = z > 0.5 ? 0 : z < -0.5 ? Math.PI : Math.PI / 2;
        if (mesh.userData.wheel) this.spin.push(mesh.userData.wheel);
        if (a.produces) {
          jobs.push({ x, z, kind: 'work' });
          if (!seenStore.has(a.id)) { seenStore.add(a.id); const el = tag('store'); el.onclick = () => this.collect(a.id, el); this.sites.push({ kind: 'store', a, x, z, el }); }
        }
      }
      mesh.position.set(x, DECK_Y + 0.06, z); ship.add(mesh);
    };
    solid.forEach((e, i) => { const s = slots[i]; if (s) site(e, s.x, s.z); });
    all.filter(e => ASSET[e.id].kind === 'trap').forEach((e, i) => site(e, -0.4 + (i % 4) * 0.9, (i % 2 ? 1 : -1) * (0.9 + Math.floor(i / 4) * 0.5)));
    // crew + jobs
    this.crew = [];
    jobs.sort((a, b) => (a.kind === 'build' ? 0 : 1) - (b.kind === 'build' ? 0 : 1));
    jobs.push({ x: -4.9, z: 0.9, kind: 'helm', at: true }, { x: 5.5, z: 0, kind: 'lookout', at: true });
    let i = 0;
    for (const [id, c] of Object.entries(S.crew)) for (let k = 0; k < c.n && i < 14; k++, i++) {
      const mesh = makePirate(PIRATE[id].look, '#ffd60a'); ship.add(mesh);
      const job = jobs.shift() || { kind: i % 3 === 0 ? 'carry' : 'swab' };
      const w = { mesh, job, x: -4 + Math.random() * 9, z: (Math.random() - 0.5) * 4, wait: 0, ph: Math.random() * 6 };
      if (job.x != null) { const ox = job.at ? 0 : (job.x > 0 ? -0.95 : 0.95) * (Math.abs(job.z) > 1.5 ? 0.2 : 1), oz = job.at ? 0 : Math.abs(job.z) > 1.5 ? -Math.sign(job.z) * 0.95 : 0; w.tx = job.x + ox; w.tz = job.z + oz; }
      if (job.kind === 'carry') { const crate = makeAsset('crate'); crate.scale.setScalar(0.4); crate.position.set(0, 1.12, 0); mesh.add(crate); }
      this.crew.push(w);
    }
    this.refreshTags();
  }
  collect(id, el) {
    const got = St.collect(id);
    if (!got) return;
    const r = el.getBoundingClientRect();
    this.hooks.onCollect?.(got, r.left + r.width / 2, r.top);
    this.refreshTags();
  }
  refreshTags() {
    const now = Date.now();
    for (const s of this.sites) {
      const sp = s.el.firstChild, bar = s.el.querySelector('i');
      if (s.kind === 'build') {
        const left = Math.max(0, (s.e.build.done - now) / 1000), tot = (s.e.build.done - s.e.build.start) / 1000;
        sp.textContent = `🔨 ${s.a.name} ${mmss(left)}`; bar.style.width = (100 - left / tot * 100).toFixed(0) + '%';
      } else {
        const amt = Math.floor(St.S.stores[s.a.id] || 0), cap = St.storeCap(s.a.id);
        sp.textContent = `${CUR[s.a.produces.cur].icon} ${amt}`; bar.style.width = Math.min(100, (St.S.stores[s.a.id] || 0) / cap * 100).toFixed(0) + '%';
        s.el.classList.toggle('ready', amt >= 1); s.el.classList.toggle('full', amt >= Math.floor(cap));
      }
    }
  }
  update(dt) {
    const t = performance.now() / 1000;
    this.ship.position.y = Math.sin(t * 0.9) * 0.1; this.ship.rotation.x = Math.sin(t * 0.7) * 0.02;
    for (const w of this.spin) w.rotation.z += dt * 1.5;
    for (const c of this.crew) {
      const P = c.mesh.userData.parts, roam = c.job.x == null;
      if (roam) { c.wait -= dt; if (c.wait <= 0) { c.tx = -4.6 + Math.random() * 9.8; c.tz = (Math.random() - 0.5) * 4.4; c.wait = c.job.kind === 'swab' ? 2 + Math.random() * 3 : 4 + Math.random() * 5; } }
      const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz), mv = d > 0.08;
      if (mv) { const st = Math.min(d, dt * 1.5); c.x += dx / d * st; c.z += dz / d * st; c.mesh.rotation.y = Math.atan2(dx, dz); }
      else if (!roam) {
        if (c.job.kind === 'lookout') c.mesh.rotation.y = Math.PI / 2 + Math.sin(t * 0.5 + c.ph) * 0.9;
        else if (c.job.kind === 'helm') c.mesh.rotation.y = -Math.PI / 2;
        else c.mesh.rotation.y = Math.atan2(c.job.x - c.x, c.job.z - c.z);
      }
      const working = !mv && (c.job.kind === 'build' || c.job.kind === 'work');
      if (P.legL) { const sw = mv ? Math.sin(t * 10 + c.ph) * 0.6 : 0; P.legL.rotation.x = sw; P.legR.rotation.x = -sw; }
      if (P.armR) P.armR.rotation.x = working ? -1.2 - Math.sin(t * (c.job.kind === 'build' ? 9 : 4) + c.ph) * 0.9 : c.job.kind === 'carry' ? -2.9 : -0.5;
      if (P.armL) P.armL.rotation.x = c.job.kind === 'carry' ? -2.9 : 0;
      c.mesh.position.set(c.x, DECK_Y + 0.06 + (working ? Math.abs(Math.sin(t * 4 + c.ph)) * 0.03 : 0), c.z);
    }
    this.acc += dt;
    if (this.acc > 0.5) {
      this.acc = 0; St.tickProduction();
      const done = St.completeBuilds();
      if (done.length) { this.hooks.onBuilt?.(done); this.rebuild(); } else this.refreshTags();
    }
    if (!this.orbit.pts.size) this.orbit.az += dt * 0.03;
    this.orbit.apply();
    const W = innerWidth, H = innerHeight; this.ship.updateMatrixWorld();
    for (const s of this.sites) {
      v3.set(s.x, DECK_Y + 1.7, s.z).applyMatrix4(this.ship.matrixWorld).project(this.camera);
      s.el.style.transform = `translate(${((v3.x + 1) / 2 * W).toFixed(1)}px,${((1 - v3.y) / 2 * H).toFixed(1)}px) translate(-50%,-100%)`;
    }
  }
  dispose() { this.orbit.dispose(); this.world.scene.remove(this.root); this.tagLayer.innerHTML = ''; }
}
