// Home scene: your ship as a living, editable base.
//  - crew walk to stills, mills and mines and work them; carpenters hammer at whatever is under construction
//  - tap a building's tag to collect; tap any asset to inspect it, then drag it to another spot on the deck grid
import { T, makePirate, makeAsset, DECK_Y, mat } from './models.js';
import { ASSET, PIRATE, PLAYER_PALETTE, CUR } from './data.js';
import { dressShip, entryPos, sizeOf, fits, cellsMesh, faceOut, fixedObstacles, bridgeScale } from './ships.js';
import { steerMove } from './nav.js';
import * as St from './state.js';
import { Orbit } from './orbit.js';
import { animatePirate, animateAsset } from './anim.js';
import { icon } from './icons.js';
import { showTip, hideTip, assetTip, pirateTip } from './tip.js';

const v3 = new T.Vector3(), ray = new T.Raycaster(), ndc = new T.Vector2();
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Harbor {
  constructor(world, camera, canvas, tagLayer, hooks = {}) {
    Object.assign(this, { world, camera, canvas, tagLayer, hooks });
    this.onHover = (e) => this.hover(e); this.onLeave = () => hideTip();
    canvas.addEventListener('pointermove', this.onHover); canvas.addEventListener('pointerleave', this.onLeave);
    this.root = new T.Group(); world.scene.add(this.root);
    this.portrait = innerWidth < innerHeight;
    this.orbit = new Orbit(camera, canvas, { target: { x: 0, y: 3.4, z: 0 }, az: 0.75, pol: 0.98, r: 30, minR: 9, maxR: 110,
      onTap: (x, y) => this.tap(x, y), onDown: (x, y) => this.grabAt(x, y), onDrag: (x, y) => this.dragTo(x, y), onDrop: () => this.drop() });
    this.acc = 0; this.sel = null; this.edit = false; this.bob = 1; this.tier = 0;
    this.rebuild();
  }
  rebuild() {
    if (this.ship) this.root.remove(this.ship);
    this.tagLayer.innerHTML = '';
    const S = St.S, s = this.s = St.spec();
    if (this.tier !== S.ship) { this.tier = S.ship; this.orbit.r = s.L * (this.portrait ? 2.1 : 1.35) + 5; }
    const ship = this.ship = dressShip(PLAYER_PALETTE, S.ship, St.built(), { sails: 'low' }); this.root.add(ship);
    this.meshes = ship.userData.assetMeshes; this.sites = []; const seenStore = new Set();
    for (const e of S.layout) {
      const a = ASSET[e.id], p = entryPos(s, e);
      let mesh = this.meshes.get(e.u);
      if (e.done) {                                             // under construction: crate + scaffold
        mesh = new T.Group(); const crate = makeAsset('crate'); crate.scale.setScalar(0.8); mesh.add(crate); const k = sizeOf(e.id) * 0.5;
        for (const [px, pz] of [[-k, -k], [k, -k], [-k, k], [k, k]]) { const q = new T.Mesh(new T.BoxGeometry(0.07, 1.3, 0.07), mat('#d9c38c')); q.position.set(px, 0.65, pz); mesh.add(q); }
        mesh.position.set(p.x, p.y + 0.02, p.z); ship.add(mesh); this.meshes.set(e.u, mesh);
      } else {
      }
      const el = document.createElement('button'); el.className = 'htag';
      el.innerHTML = `<small>${a.name}</small><span></span><div class="tbar"><i></i></div>`; this.tagLayer.appendChild(el);
      const site = { e, a, p, el, kind: e.done ? 'build' : a.produces && !seenStore.has(a.id) ? 'store' : 'plain' };
      if (site.kind === 'store') { seenStore.add(a.id); el.onclick = () => (this.edit ? this.select(e) : this.collect(a.id, el)); } else el.onclick = () => this.select(e);
      el.classList.add(site.kind); if (a.kind === 'trap') el.classList.add('trap');
      this.sites.push(site);
    }
    if (S.shipBuild) { const el = document.createElement('div'); el.className = 'htag build shipup'; el.innerHTML = '<span></span><div class="tbar"><i></i></div>'; this.tagLayer.appendChild(el); this.shipTag = el; } else this.shipTag = null;
    // colliders: every asset plus the ship's fixed fittings
    const obs = this.obs = fixedObstacles(s);
    for (const st of this.sites) { st.ob = { x: st.p.x, z: st.p.z, r: sizeOf(st.e.id) > 1 ? 0.86 : 0.42 }; obs.push(st.ob); }
    const free = (x, z, own) => { const c = s.cells.get(Math.floor(x) + ',' + Math.floor(z)); return c && !c.res && !obs.some(o => o !== own && Math.hypot(o.x - x, o.z - z) < o.r + 0.26); };
    /** Where a worker stands to use an asset: an open deck spot right next to it. */
    const stand = (st) => { const d = st.ob.r + 0.42; let best = null; for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { const x = st.p.x + dx * d, z = st.p.z + dz * d; if (free(x, z, st.ob) && (!best || Math.abs(z) < Math.abs(best.z))) best = { x, z }; } return best; };
    // crew + jobs
    this.crew = []; const jobs = [];
    for (const st of this.sites) { const kind = st.e.done ? 'build' : st.a.produces ? 'work' : null, sp = kind && stand(st); if (sp) jobs.push({ kind, x: st.p.x, z: st.p.z, sx: sp.x, sz: sp.z }); }
    jobs.sort((a, b) => (a.kind === 'build' ? 0 : 1) - (b.kind === 'build' ? 0 : 1));
    jobs.unshift({ kind: 'helm', sx: s.bridge.x + 1.52 * bridgeScale(s), sz: 0 });                // behind the wheel, facing the bow
    jobs.splice(2, 0, { kind: 'lookout', sx: s.wx1 - 0.6, sz: 0 });
    const cells = this.roam = [...s.cells.values()].filter(c => !c.res && free(c.x, c.z));
    let i = 0;
    for (const [id, c] of Object.entries(S.crew)) for (let k = 0; k < c.n * (PIRATE[id].pair ? 2 : 1) && i < 18; k++, i++) {
      const mesh = makePirate(PIRATE[id].look, '#ffd60a', PIRATE[id].pair ? k % 2 : 0); ship.add(mesh);
      const job = jobs.shift() || { kind: i % 3 === 0 ? 'carry' : 'swab' }, st = cells[Math.floor(Math.random() * cells.length)];
      const w = { id, tier: c.tier, mesh, job, x: st.x, z: st.z, wait: 0, ph: Math.random() * 6, bias: i % 2 ? 1 : -1, anim: { act: 'idle', t: Math.random() * 9, phase: 0, q: 0, hit: 0, seed: Math.random() * 9, armed: false } };
      if (job.sx != null) { w.tx = job.sx; w.tz = job.sz; }
      if (job.kind === 'carry') { const crate = makeAsset('crate'); crate.scale.setScalar(0.4); crate.position.set(0, 1.12, 0); mesh.add(crate); }
      this.crew.push(w);
    }
    // edit overlays
    this.grid = cellsMesh([...s.cells.values()].filter(c => !c.res), '#14315e', 0.2, 0.07); ship.add(this.grid);
    this.foot = new T.Mesh(new T.BoxGeometry(1, 0.05, 1), new T.MeshBasicMaterial({ color: '#4dff88', transparent: true, opacity: 0.55, depthWrite: false })); this.foot.visible = false; ship.add(this.foot);
    this.ring = new T.Mesh(new T.RingGeometry(0.96, 1, 48), new T.MeshBasicMaterial({ color: '#ff5a5f', transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false })); this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false; ship.add(this.ring);
    if (this.sel) { const e = S.layout.find(x => x.u === this.sel.u); this.sel = null; if (e) this.select(e, true); }
    this.applyEdit();
    this.refreshTags();
  }
  // ---------- edit mode ----------
  /** Edit mode: look straight down at the deck, rigging out of the way, every asset labelled. */
  setEdit(on) {
    if (on === this.edit) return;
    this.edit = on; if (!on) this.sel = null;
    if (on) { this.view = { pol: this.orbit.pol, r: this.orbit.r }; this.orbit.pol = 0.42; this.orbit.r = this.s.L * (this.portrait ? 2.5 : 1.25) + 4; }
    else if (this.view) { this.orbit.pol = this.view.pol; this.orbit.r = this.view.r; }
    this.applyEdit(); if (!on) { this.foot.visible = this.ring.visible = false; for (const s of this.sites) s.el.classList.remove('sel'); this.hooks.onSelect?.(null); }
  }
  applyEdit() { this.grid.visible = this.edit; this.tagLayer.classList.toggle('edit', this.edit); for (const m of this.ship.userData.masts) m.visible = !this.edit; }
  select(e, quiet) {
    this.sel = e; this.dragging = null;
    if (e) this.setEdit(true);
    const a = e && ASSET[e.id], p = e && entryPos(this.s, e);
    this.foot.visible = !!e; this.ring.visible = !!(e && a.range);
    if (e) { this.placeFoot(e.cx, e.cz, true); if (a.range) { this.ring.position.set(p.x, p.y + 0.12, p.z); this.ring.scale.setScalar(a.range); } }
    for (const s of this.sites) s.el.classList.toggle('sel', s.e === e);
    if (!quiet) this.hooks.onSelect?.(e);
  }
  placeFoot(cx, cz, ok) {
    const n = sizeOf(this.sel.id), c = this.s.cells.get(cx + ',' + cz);
    this.foot.scale.set(n * 0.96, 1, n * 0.96); this.foot.position.set(cx + n / 2, (c ? c.y : DECK_Y) + 0.1, cz + n / 2);
    this.foot.material.color.set(ok ? '#4dff88' : '#ff5a5f');
  }
  screenOf(x, y, z) { v3.set(x, y, z).applyMatrix4(this.ship.matrixWorld).project(this.camera); return [(v3.x + 1) / 2 * innerWidth, (1 - v3.y) / 2 * innerHeight]; }
  pick(cx, cy, r = 44) {
    let best = null, bd = r;
    for (const s of this.sites) { const [x, y] = this.screenOf(s.p.x, s.p.y + 0.5, s.p.z), d = Math.hypot(x - cx, y - cy); if (d < bd) { bd = d; best = s.e; } }
    return best;
  }
  deckAt(cx, cy) {
    ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1); ray.setFromCamera(ndc, this.camera);
    const o = ray.ray.origin, d = ray.ray.direction, s = this.s; if (Math.abs(d.y) < 1e-4) return null;
    for (const h of [2.1, 1.1, 0.75, 0]) {
      const t = (DECK_Y + 0.1 + h + this.ship.position.y - o.y) / d.y; if (t <= 0) continue;
      const p = { x: o.x + d.x * t, z: o.z + d.z * t };
      if (p.x > s.x0 && p.x < s.x1 && Math.abs(p.z) < s.hw(p.x) && Math.abs(s.deckH(p.x) - h) < 0.45) return p;
    }
    return null;
  }
  tap(cx, cy) { const e = this.pick(cx, cy); if (e) this.select(e); else if (this.sel) this.select(null); }
  grabAt(cx, cy) {
    if (!this.sel) return false;
    const p = entryPos(this.s, this.sel), [x, y] = this.screenOf(p.x, p.y + 0.4, p.z);
    if (Math.hypot(x - cx, y - cy) > 52) return false;
    this.dragging = { cx: this.sel.cx, cz: this.sel.cz, ok: true }; return true;
  }
  dragTo(cx, cy) {
    const p = this.deckAt(cx, cy), d = this.dragging; if (!p || !d) return;
    const n = sizeOf(this.sel.id); d.cx = Math.floor(p.x - n / 2 + 0.5); d.cz = Math.floor(p.z - n / 2 + 0.5);
    d.ok = fits(this.s, St.S.layout, this.sel.id, d.cx, d.cz, this.sel);
    const c = this.s.cells.get(d.cx + ',' + d.cz), m = this.meshes.get(this.sel.u), y = (c ? c.y : DECK_Y + this.s.deckH(p.x));
    this.placeFoot(d.cx, d.cz, d.ok);
    if (m) { m.position.set(d.cx + n / 2, y + 0.35, d.cz + n / 2); m.rotation.y = faceOut(d.cz + n / 2); }
    if (this.ring.visible) this.ring.position.set(d.cx + n / 2, y + 0.12, d.cz + n / 2);
  }
  drop() {
    const d = this.dragging; this.dragging = null; if (!d) return;
    const moved = d.ok && (d.cx !== this.sel.cx || d.cz !== this.sel.cz) && St.moveAsset(this.sel.u, d.cx, d.cz);
    if (!d.ok) this.hooks.onBadDrop?.();
    if (moved) this.hooks.onMoved?.();
    this.rebuild();
  }
  /** Hover card: what an asset is and does, or who a crew member is and what they're up to. */
  hover(e) {
    if (e.pointerType !== 'mouse' || this.dragging || this.orbit.pts.size) return hideTip();
    const en = this.pick(e.clientX, e.clientY, 34);
    if (en) { const st = this.sites.find(q => q.e === en), [ax, ay] = this.screenOf(st.p.x, st.p.y + (sizeOf(en.id) > 1 ? 2.9 : 1.9), st.p.z); return showTip(assetTip(ASSET[en.id], { tier: +(/(\d)$/.exec(en.id)?.[1] || 1) }), ax, ay - (st.kind === 'plain' ? 0 : 30)); }
    let best = null, bd = 30;
    for (const c of this.crew) { const [x, y] = this.screenOf(c.x, DECK_Y + this.s.deckH(c.x) + 0.6, c.z), d = Math.hypot(x - e.clientX, y - e.clientY); if (d < bd) { bd = d; best = c; } }
    if (!best) return hideTip();
    const [hx, hy] = this.screenOf(best.x, DECK_Y + this.s.deckH(best.x) + 1.45 * best.mesh.scale.x, best.z);
    const JOB = { build: 'Building', work: 'Working', helm: 'At the helm', lookout: 'On watch', carry: 'Hauling cargo', swab: 'Swabbing the deck' };
    showTip(pirateTip(PIRATE[best.id], { lvl: best.tier + 1, note: JOB[best.job.kind] }), hx, hy);
  }
  // ---------- economy tags ----------
  collect(id, el) {
    const got = St.collect(id);
    if (!got) return;
    const r = el.getBoundingClientRect();
    this.hooks.onCollect?.(got, r.left + r.width / 2, r.top);
    this.refreshTags();
  }
  refreshTags() {
    const now = Date.now(), set = (e, h) => { if (e._h !== h) { e._h = h; e.innerHTML = h; } };
    for (const s of this.sites) {
      const sp = s.el.children[1], bar = s.el.querySelector('i');
      if (s.kind === 'build') {
        const left = Math.max(0, (s.e.done - now) / 1000), tot = (s.e.done - s.e.start) / 1000;
        set(sp, icon('hammer') + mmss(left)); bar.style.width = (100 - left / tot * 100).toFixed(0) + '%';
      } else if (s.kind === 'store') {
        const amt = Math.floor(St.S.stores[s.a.id] || 0), cap = St.storeCap(s.a.id);
        set(sp, icon(CUR[s.a.produces.cur].icon) + amt); bar.style.width = Math.min(100, (St.S.stores[s.a.id] || 0) / cap * 100).toFixed(0) + '%';
        s.el.classList.toggle('ready', amt >= 1); s.el.classList.toggle('full', amt >= Math.floor(cap));
      }
    }
    const sb = St.S.shipBuild;
    if (this.shipTag && sb) { const left = Math.max(0, (sb.done - now) / 1000); set(this.shipTag.firstChild, `${icon('ship')}${St.nextShip().name} ${mmss(left)}`); this.shipTag.querySelector('i').style.width = (100 - left * 1000 / (sb.done - sb.start) * 100).toFixed(0) + '%'; }
  }
  update(dt) {
    const t = performance.now() / 1000, s = this.s;
    this.bob += ((this.edit ? 0 : 1) - this.bob) * Math.min(1, dt * 4);                 // hold the deck still while editing
    this.world.setSpeed(this.edit ? 0.4 : 2.6);                                         // cruising, never at a standstill
    this.world.ride(this.ship, s.L, s.B, this.bob); this.world.wake(this.ship, s.L, s.B, dt);
    for (const st of this.sites) if (!st.e.done && !(this.dragging && st.e === this.sel)) { const m = this.meshes.get(st.e.u); if (m) animateAsset(m, st.e.id, {}, t, dt); }
    animateAsset(this.ship.userData.bridge, 'bridge', {}, t, dt);
    this.ship.userData.masts.forEach((m, i) => { m.rotation.z = Math.sin(t * 0.8 + i) * 0.01 * this.bob; });
    for (const c of this.crew) {
      const roam = c.job.sx == null, an = c.anim, kind = c.job.kind;
      if (roam) { c.wait -= dt; if (c.wait <= 0) { const q = this.roam[Math.floor(Math.random() * this.roam.length)]; c.tx = q.x; c.tz = q.z; c.wait = kind === 'swab' ? 3 + Math.random() * 4 : 4 + Math.random() * 5; } }
      const d = Math.hypot(c.tx - c.x, c.tz - c.z), mv = d > 0.1;
      let face = c.mesh.rotation.y;
      if (mv) { const px = c.x, pz = c.z, h = steerMove(c, c.tx, c.tz, kind === 'swab' ? 0.7 : 1.5, dt, this.obs, null, c.bias); if (h != null) face = h; an.phase += Math.hypot(c.x - px, c.z - pz) * 4.3 / c.mesh.scale.x; }
      else if (!roam) face = kind === 'lookout' || kind === 'helm' ? Math.PI / 2 : Math.atan2(c.job.x - c.x, c.job.z - c.z);       // face the work (helm and lookout face the bow)
      let dr = face - c.mesh.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); c.mesh.rotation.y += dr * Math.min(1, dt * 8);
      // what the pirate is doing decides the animation: hammering a build, cranking a still, at the helm, on watch...
      an.act = kind === 'carry' ? 'carry' : kind === 'swab' ? 'swab' : mv ? 'walk' : kind === 'build' ? 'hammer' : kind === 'work' ? 'crank' : kind === 'lookout' ? 'lookout' : kind === 'helm' ? 'helm' : 'idle';
      an.moving = mv; an.t += dt;
      animatePirate(c.mesh, an, dt);
      c.mesh.position.set(c.x, DECK_Y + 0.06 + s.deckH(c.x), c.z);
    }
    this.acc += dt;
    if (this.acc > 0.5 && !this.dragging) {
      this.acc = 0; St.tickProduction();
      const done = St.completeBuilds();
      if (done.assets.length || done.ship) { this.hooks.onBuilt?.(done); this.rebuild(); } else this.refreshTags();
    }
    if (this.foot.visible) this.foot.material.opacity = 0.4 + Math.sin(t * 6) * 0.15;
    if (!this.orbit.pts.size && !this.edit) this.orbit.az += dt * 0.03;
    this.orbit.apply();
    this.ship.updateMatrixWorld();
    for (const st of this.sites) {
      const m = this.meshes.get(st.e.u), [x, y] = m && this.dragging && st.e === this.sel ? this.screenOf(m.position.x, m.position.y + 1.4, m.position.z) : this.screenOf(st.p.x, st.p.y + (sizeOf(st.e.id) > 1 ? 2.3 : 1.5), st.p.z);
      st.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
    }
    if (this.shipTag) { const [x, y] = this.screenOf(s.bridge.x, DECK_Y + s.deckH(s.bridge.x) + 4, 0); this.shipTag.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; }
  }
  dispose() { hideTip(); this.canvas.removeEventListener('pointermove', this.onHover); this.canvas.removeEventListener('pointerleave', this.onLeave); this.orbit.dispose(); this.world.scene.remove(this.root); this.tagLayer.innerHTML = ''; this.tagLayer.classList.remove('edit'); }
}
