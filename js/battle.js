// Real-time 3D battle.
// The fight is staged around a pre-drawn outcome (see outcome.js). A hidden "director"
// scales damage on both sides, tops up with ship cannon fire and, when the planned end
// arrives, closes the fight out, so the final booty always equals the drawn payout.
import { T, makeShip, makePirate, makeAsset, makeRubble, layoutAssets, BRIDGE_POS, MAST_POS, DECK_Y, mat } from './models.js';
import { PIRATE, PIRATES, ASSET, BRIDGE, MAINMAST, goldValue, defenderSlots } from './data.js';
import { curveAt } from './outcome.js';
import { Orbit } from './orbit.js';
import { sfx } from './sfx.js';

const ZA = 8.4;                       // attacker ship offset
const RECT = { x0: -5.1, x1: 5.7, z0: -2.45, z1: 2.45 };
const PLANK_X = [-2.8, 2.0, 4.8];
const METHODS = [
  { id: 'plank', icon: '🪵', name: 'Plank', tip: 'Slow, safe' },
  { id: 'grapple', icon: '🪝', name: 'Grapple', tip: 'Might fall in' },
  { id: 'swing', icon: '🪢', name: 'Swing', tip: 'Fast, risky' },
  { id: 'cannon', icon: '💥', name: 'Cannon', tip: 'Instant, hurts' },
];
const TEAM = { you: '#ffd60a', ally: '#7bf1a8', foe: '#7b2ff7' };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const R = Math.random;
const v3 = new T.Vector3();

export class Battle {
  constructor(world, camera, canvas, hud, cfg) {
    Object.assign(this, { world, camera, canvas, hud, cfg });
    const o = cfg.outcome;
    this.mode = o.mode; this.f = o.f; this.side = cfg.side; this.spectate = !!cfg.spectate;
    this.t = 0; this.intro = 3.2; this.speed = cfg.speed || 1; this.k = 1; this.d = 1;
    this.phase = 'intro'; this.units = []; this.assets = []; this.traps = []; this.shots = []; this.parts = [];
    this.queue = []; this.queueCd = 0; this.lastDeploy = 0; this.method = 'plank'; this.focus = null; this.focusLeft = 3;
    this.broadsideCd = 0; this.autoCd = 4; this.pendingBall = false; this.surge = false; this.coinCd = 0;
    this.root = new T.Group(); world.scene.add(this.root);
    this.build();
    this.buildHud();
    const portrait = innerWidth < innerHeight;
    this.orbit = new Orbit(camera, canvas, {
      target: { x: 0.5, y: 2.6, z: this.side * 2.2 }, az: (this.side > 0 ? 0 : Math.PI) + (portrait ? 1.0 : 0.3),
      pol: 1.02, r: portrait ? 38 : 26, minR: 12, maxR: 55, onTap: (x, y) => this.tap(x, y),
    });
  }

  // ---------- setup ----------
  build() {
    const { cfg, side, root } = this;
    this.dShip = makeShip(cfg.defender.palette, cfg.defender.level); root.add(this.dShip);
    this.aShip = makeShip(cfg.attacker.palette, cfg.attacker.level); this.aShip.position.set(-46, 0, side * ZA); root.add(this.aShip);
    this.shipOff = -46;
    // assets
    const ids = cfg.defender.assets.filter(id => ASSET[id].kind !== 'trap');
    const add = (def, pos, weight, r = 0.7) => {
      const mesh = makeAsset(def.model, cfg.defender.palette); mesh.position.set(pos.x, pos.y, pos.z);
      if (def.id !== 'bridge') mesh.rotation.y = pos.z > 0.5 ? 0 : pos.z < -0.5 ? Math.PI : Math.PI / 2;
      root.add(mesh);
      const a = { def, name: def.name, x: pos.x, y: pos.y, z: pos.z, r, hp: def.hp, maxHp: def.hp, weight, mesh, alive: true, cd: 1 + R() * 2, isBridge: def.id === 'bridge' };
      this.assets.push(a); return a;
    };
    this.bridge = add(BRIDGE, BRIDGE_POS, BRIDGE.weight, 1.7);
    this.mastA = add(MAINMAST, MAST_POS, MAINMAST.weight, 0.6);
    for (const s of layoutAssets(ids, id => ASSET[id].kind === 'gun')) add(ASSET[s.id], s, 0.6 + goldValue(ASSET[s.id].cost, ASSET[s.id].cur) / 4);
    const tw = this.assets.reduce((s, a) => s + a.weight, 0);
    for (const a of this.assets) a.value = a.weight / tw;
    for (const id of cfg.defender.assets.filter(id => ASSET[id].kind === 'trap')) {
      const mesh = makeAsset(ASSET[id].model); mesh.visible = false; root.add(mesh);
      const t = { def: ASSET[id], x: RECT.x0 + 1 + R() * 9, z: (R() - 0.5) * 3.6, armed: true, mesh };
      mesh.position.set(t.x, DECK_Y + 0.06, t.z); this.traps.push(t);
    }
    // crews
    const youAttack = !this.spectate;
    cfg.attacker.crew.forEach((c, i) => this.addUnit('A', c, { x: -4.6 + (i % 8) * 1.3, z: side * (ZA + (Math.floor(i / 8) - 1) * 1.15) }, 'reserve', youAttack ? TEAM.you : TEAM.foe));
    const nDef = cfg.defender.crewCount || defenderSlots(cfg.defender.level);
    const pool = cfg.defender.crew?.length ? cfg.defender.crew : PIRATES.filter(p => p.unlock <= Math.max(2, cfg.defender.level) && !p.max).map(p => ({ type: p.id, tier: 0 }));
    this.defPool = pool; this.defReserve = nDef; this.defColor = youAttack ? TEAM.foe : TEAM.you; this.defSpawnCd = 6;
    for (let i = 0; i < nDef; i++) this.spawnDefender(true);
    this.totalA = this.units.filter(u => u.team === 'A').length;
    this.minKeep = o_minKeep(cfg.outcome);
    // planks
    this.planks = PLANK_X.map(x => { const p = new T.Mesh(new T.BoxGeometry(0.75, 0.08, 3.7), mat('#e3b577')); p.position.set(x, DECK_Y + 0.1, side * 4.15); p.visible = false; root.add(p); return { x, mesh: p, t: -1 }; });
    // focus ring
    this.ring = new T.Mesh(new T.TorusGeometry(0.9, 0.08, 6, 20), new T.MeshBasicMaterial({ color: '#ff3b6b' })); this.ring.rotation.x = Math.PI / 2; this.ring.visible = false; root.add(this.ring);
    // ally plan (bot captain joining the raid)
    if (cfg.ally) { this.allyAt = 10 + R() * 14; }
    this.botNext = 1.5;
  }

  addUnit(team, c, pos, state, color, ally = false) {
    const def = PIRATE[c.type], mult = 1 + 0.25 * (c.tier || 0);
    const mesh = makePirate(def.look, color); this.root.add(mesh);
    const u = { team, def, type: c.type, hp: def.hp * mult, maxHp: def.hp * mult, dmg: def.dmg * mult, x: pos.x, z: pos.z, y: DECK_Y + 0.06, mesh, state, cd: R(), think: 0, ally,
      follows: R() < 0.75, face: team === 'A' ? Math.PI * (this.side > 0 ? 1 : 0) : 0, walkT: R() * 6, swing: 0, moving: false };
    this.units.push(u); return u;
  }
  spawnDefender(initial) {
    if (this.defReserve <= 0) return;
    this.defReserve--;
    const c = this.defPool[Math.floor(R() * this.defPool.length)];
    const post = { x: RECT.x0 + 0.6 + R() * 9.6, z: (R() - 0.5) * 4 };
    const u = this.addUnit('D', c, initial ? post : { x: 3.4, z: 0 }, 'fight', this.defColor);
    u.hp = u.maxHp = u.maxHp * 1.6;
    u.post = post;
    if (!initial) this.puff(3.4, DECK_Y + 0.4, 0, '#ffffff', 5, 0.6, 0.5, 0.25);
  }

  buildHud() {
    const { cfg } = this, me = this.spectate ? cfg.defender : cfg.attacker, foe = this.spectate ? cfg.attacker : cfg.defender;
    this.hud.innerHTML = `
      <div class="b-top">
        <div class="b-vs">
          <div class="b-side you"><b>${me.name}</b><span id="b-me"></span></div>
          <div class="b-timer" id="b-timer">0:00</div>
          <div class="b-side foe"><b>${foe.name}</b><span id="b-foe"></span></div>
        </div>
        <div class="b-obj"><div class="b-obj-label" id="b-objl"></div><div class="b-bar"><i id="b-objbar"></i>${this.mode === 'pillage' ? '<em class="b-even"></em>' : ''}</div><div class="b-obj-val" id="b-objv"></div></div>
      </div>
      <div class="b-toast" id="b-toast"></div>
      <div class="b-tags" id="b-tags"></div>
      <div class="b-bottom">
        ${this.spectate ? `<div class="b-watch">👀 Replay: <b>${foe.name}</b> raids your ship</div>` : `
        <div class="b-methods" id="b-methods">${METHODS.map(m => `<button data-m="${m.id}" class="${m.id === 'plank' ? 'on' : ''}"><span>${m.icon}</span>${m.name}<small>${m.tip}</small></button>`).join('')}</div>
        <div class="b-crew" id="b-crew"></div>`}
        <div class="b-actions">
          ${this.spectate ? '<button class="btn small" id="b-skip">Skip ⏭</button>' : '<button class="btn small red" id="b-broad">💣 Broadside</button><span class="b-focus" id="b-focus">🎯 Tap a target (3)</span>'}
          <button class="btn small ghost" id="b-ff">⏩ ×1</button>
        </div>
      </div>`;
    const $ = (id) => this.hud.querySelector('#' + id);
    this.el = { me: $('b-me'), foe: $('b-foe'), timer: $('b-timer'), objl: $('b-objl'), objbar: $('b-objbar'), objv: $('b-objv'), toast: $('b-toast'), tags: $('b-tags'), crew: $('b-crew'), focus: $('b-focus'), broad: $('b-broad'), ff: $('b-ff') };
    $('b-ff').onclick = () => { this.speed = this.speed >= 3 ? 1 : this.speed + 1; this.el.ff.textContent = '⏩ ×' + this.speed; sfx.click(); };
    if (this.spectate) $('b-skip').onclick = () => this.finish(0);
    else {
      $('b-methods').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; this.method = b.dataset.m; [...$('b-methods').children].forEach(c => c.classList.toggle('on', c === b)); sfx.click(); };
      this.el.crew.onclick = (e) => { const b = e.target.closest('button'); if (!b || this.phase !== 'fight') return; sfx.click(); this.deployType(b.dataset.t, b.dataset.t === '*' ? 99 : 1); };
      this.el.broad.onclick = () => this.broadside();
    }
    for (const a of this.assets) {
      const tag = document.createElement('div'); tag.className = 'tag';
      tag.innerHTML = `<div class="tbar"><i></i></div>${this.mode === 'pillage' ? `<span>🪙${Math.max(1, Math.round(a.value * 2 * cfg.wager))}</span>` : a.isBridge ? '<span>🏴‍☠️ Bridge</span>' : ''}`;
      this.el.tags.appendChild(tag); a.tag = tag; a.tbar = tag.querySelector('i');
    }
    this.crewKey = '';
  }

  // ---------- director ----------
  progress() {
    if (this.mode === 'pillage') { let s = 0; for (const a of this.assets) s += a.value * (1 - a.hp / a.maxHp); return s; }
    return 1 - this.bridge.hp / this.bridge.maxHp;
  }
  counted(a) { return this.mode === 'pillage' || a.isBridge; }
  assetDamage(a, raw, direct = false) {
    if (!a.alive || this.phase === 'over') return;
    const counted = this.counted(a);
    let dmg = direct ? raw : raw * (counted ? this.k : Math.max(this.k, 0.5));
    if (counted) {
      const w = this.mode === 'pillage' ? a.value : 1, allow = Math.max(0, this.f - this.progress());
      if (w * dmg / a.maxHp > allow) dmg = allow * a.maxHp / w;
    }
    if (dmg <= 0) return;
    a.hp = Math.max(0, a.hp - dmg);
    a.shake = 0.2; sfx.hit();
    if (this.mode === 'pillage' && this.coinCd <= 0 && !this.spectate) { this.coinCd = 0.35; this.coinFly(a); }
    if (a.hp <= a.maxHp * 0.0005) { a.hp = 0; this.destroyAsset(a); }
  }
  destroyAsset(a) {
    a.alive = false; a.tag.style.display = 'none';
    this.root.remove(a.mesh);
    const rub = makeRubble(); rub.position.set(a.x, a.y, a.z); if (a.isBridge) rub.scale.setScalar(2.4); this.root.add(rub);
    this.explode(a.x, a.y + 0.6, a.z, a.isBridge ? 2.2 : 1);
    if (a === this.mastA && this.dShip.userData.masts[0]) this.fallingMast = this.dShip.userData.masts[0];
    if (this.focus === a) { this.focus = null; this.ring.visible = false; }
    if (this.mode === 'pillage' && !this.spectate) this.coinFly(a, 4);
  }
  directorTick(dt) {
    const o = this.cfg.outcome, tFin = o.tEnd - 2.2;
    const lead = Math.min(1, Math.max(0, (this.t - 6) / Math.max(1, tFin - 6)));
    const target = this.f * curveAt(o.curve, lead), prog = this.progress(), deficit = target - prog;
    this.k = clamp(0.9 + deficit * 14, 0.04, 6);
    // crew attrition pacing
    const aliveFrac = this.aliveA() / this.totalA, x = Math.min(1, this.t / o.tEnd);
    const want = o.endKind === 'stifle' ? 1 - 0.8 * Math.pow(x, 1.6) : 1 - 0.45 * x;
    this.d = clamp(1 + (aliveFrac - want) * 8, 0.08, 4);
    // ship cannons quietly make up any shortfall
    this.autoCd -= dt;
    if (this.autoCd <= 0 && deficit > 0.012 && this.t < tFin) { this.autoCd = 2.2 + R() * 1.6; this.directorBall(deficit * 0.7); }
    // defender reinforcements keep the deck lively
    this.defSpawnCd -= dt;
    const defAlive = this.units.filter(u => u.team === 'D' && u.state !== 'dead').length;
    if (this.defSpawnCd <= 0 && defAlive < 3 + this.cfg.defender.level * 0.5) { this.defSpawnCd = 5 + R() * 4; this.defReserve = Math.max(this.defReserve, 1); this.spawnDefender(false); }
    if (this.t >= tFin) { this.phase = 'closing'; }
  }
  /** Fires a ship cannonball that delivers an exact amount of progress. */
  directorBall(gain) {
    const cands = this.assets.filter(a => a.alive && this.counted(a));
    if (!cands.length) return false;
    const a = (this.focus && this.focus.alive && this.counted(this.focus) && R() < 0.7) ? this.focus : cands[Math.floor(R() * cands.length)];
    const w = this.mode === 'pillage' ? a.value : 1, cap = w * a.hp / a.maxHp, g = Math.min(gain, cap);
    this.pendingBall = true;
    this.shipShot(a, () => { this.pendingBall = false; this.assetDamage(a, g * a.maxHp / w + 1e-6 * a.maxHp, true); });
    return true;
  }
  closingTick() {
    const rem = this.f - this.progress();
    if (rem > 1e-4) { if (!this.pendingBall && !this.directorBall(rem)) this.conclude(); return; }
    if (this.cfg.outcome.endKind === 'timeout' && this.t < this.cfg.outcome.duration) return;
    if (!this.pendingBall) this.conclude();
  }
  conclude() {
    const kind = this.cfg.outcome.endKind;
    if (kind === 'stifle') {
      this.phase = 'surge'; this.surge = true; this.d = 3;
      this.toast(this.spectate ? '🛡️ Your crew turns the tide!' : '⚠️ The defenders rally!');
      this.defReserve += 4; for (let i = 0; i < 4; i++) this.spawnDefender(false);
      let n = 0;
      for (const u of this.units) if (u.team === 'A' && u.state !== 'dead' && u.state !== 'reserve') u.doom = 0.6 + (n++) * 0.45 + R() * 0.5;
    } else {
      const win = kind === 'win';
      const msg = this.spectate ? (win ? '💥 Your bridge has fallen!' : '🛡️ Your ship held!') :
        win ? (this.mode === 'pillage' ? '🏴‍☠️ Ship plundered clean!' : '💥 Bridge destroyed!') : '⏱️ Time\'s up — back to the ship!';
      this.finish(2.4, msg);
    }
  }
  finish(delay, msg) {
    if (this.phase === 'over') return;
    this.phase = 'over'; this.overT = delay;
    if (msg) this.toast(msg, 9);
  }

  // ---------- player actions ----------
  reserves(filter) { return this.units.filter(u => u.team === 'A' && u.state === 'reserve' && !this.queue.some(q => q.u === u) && (!filter || filter(u))); }
  deployType(type, n) {
    const list = this.reserves(u => type === '*' || u.type === type);
    for (const u of list.slice(0, n)) this.queue.push({ u, method: this.method });
    this.lastDeploy = this.t;
  }
  deploy(u, method) {
    const s = this.side, railA = s * (ZA - 2.7), railD = s * 2.2;
    const go = (x, z, then) => { u.state = 'walk'; u.dest = { x, z }; u.onArrive = then; };
    const transit = (x1, z1, dur, arc, kind, extra = {}) => { u.state = 'transit'; u.tr = { x0: u.x, z0: u.z, x1, z1, dur, t: 0, arc, kind, ...extra }; };
    if (method === 'plank') {
      const p = this.planks.reduce((b, q) => Math.abs(q.x - u.x) < Math.abs(b.x - u.x) ? q : b);
      if (p.t < 0) { p.t = 0; p.mesh.visible = true; }
      go(p.x + (R() - 0.5) * 0.3, railA, () => { u.state = 'wait'; u.waitFor = p; u.after = () => transit(u.x, railD, 3.6 / u.def.speed, 0.05, 'plank'); });
    } else if (method === 'grapple') {
      go(clamp(u.x, -4.4, 5.2), railA, () => transit(u.x, railD, 2.3, -0.7, 'grapple', { fall: R() < 0.15, line: this.rope(u.x, railA, railD) }));
    } else if (method === 'swing') {
      go(0.5 + (R() - 0.5) * 2, s * (ZA - 1.6), () => transit(clamp(u.x + (R() - 0.5) * 6, RECT.x0 + 0.5, RECT.x1 - 0.5), s * 1.0, 1.25, 2.4, 'swing', { hurt: R() < 0.2 ? 0.3 : 0 }));
    } else {
      go(R() < 0.5 ? -2 : 3, s * (ZA - 2.2), () => {
        const tg = this.focus && this.focus.alive ? this.focus : null;
        this.puff(u.x, DECK_Y + 0.6, u.z, '#dddddd', 8, 1.2, 0.8, 0.4); sfx.boom();
        transit(clamp((tg ? tg.x : R() * 8 - 4) + R() * 2 - 1, RECT.x0 + 0.5, RECT.x1 - 0.5), clamp((tg ? tg.z : 0) + R() * 2 - 1, -2, 2), 1.1, 5.5, 'cannon', { hurt: 0.25 });
      });
    }
  }
  rope(x, z0, z1) {
    const g = new T.BufferGeometry().setFromPoints([new T.Vector3(x, DECK_Y + 0.6, z0), new T.Vector3(x, DECK_Y + 0.6, z1)]);
    const l = new T.Line(g, new T.LineBasicMaterial({ color: '#6b4f2a' })); this.root.add(l); return l;
  }
  broadside() {
    if (this.broadsideCd > 0 || this.phase !== 'fight') return;
    this.broadsideCd = 9;
    const alive = this.assets.filter(a => a.alive);
    for (let i = 0; i < 3; i++) {
      const a = (this.focus && this.focus.alive && i === 0) ? this.focus : alive[Math.floor(R() * alive.length)];
      if (a) setTimeout(() => this.phase === 'fight' && this.shipShot(a, () => this.assetDamage(a, 55)), i * 180);
    }
  }
  tap(cx, cy) {
    if (this.spectate || this.phase !== 'fight' || this.focusLeft <= 0) return;
    let best = null, bd = 46;
    for (const a of this.assets) {
      if (!a.alive) continue;
      v3.set(a.x, a.y + 0.6, a.z).project(this.camera);
      const d = Math.hypot((v3.x + 1) / 2 * innerWidth - cx, (1 - v3.y) / 2 * innerHeight - cy);
      if (d < bd) { bd = d; best = a; }
    }
    if (!best || best === this.focus) return;
    this.focus = best; this.focusLeft--; sfx.click();
    this.ring.visible = true; this.ring.scale.setScalar(best.r / 0.7);
    this.el.focus.textContent = `🎯 ${best.name} (${this.focusLeft} left)`;
    for (const u of this.units) if (u.team === 'A') u.think = 0;
  }
  botDeploy(dt) {
    // rival / allied captains and your own first mate send pirates over in human-looking bursts
    this.botNext -= dt;
    const o = this.cfg.outcome, late = this.t > o.tEnd * 0.6;
    if (this.spectate) {
      if (this.botNext <= 0) { this.botNext = late ? 1 : 2.5 + R() * 4; const m = METHODS[Math.floor(R() * R() * 4)].id; this.reserves().slice(0, 1 + Math.floor(R() * 3)).forEach(u => this.queue.push({ u, method: m })); }
    } else {
      const idle = this.t - this.lastDeploy;
      if (this.botNext <= 0 && (idle > 7 || late) && this.reserves(u => !u.ally).length) {
        this.botNext = late ? 0.8 : 2;
        if (!this.mateSaid) { this.mateSaid = true; this.toast('🦜 First mate: "Sending the lads over, Cap\'n!"'); }
        this.reserves(u => !u.ally).slice(0, 1).forEach(u => this.queue.push({ u, method: 'plank' }));
      }
    }
    if (this.allyAt && this.t > this.allyAt) {
      this.allyAt = 0; const al = this.cfg.ally;
      this.toast(`⚓ ${al.name} joins your raid!`);
      al.crew.forEach((c, i) => { const u = this.addUnit('A', c, { x: 6.5 + (i % 3) * 0.7, z: -this.side * (4.6 + Math.floor(i / 3) * 0.7) }, 'reserve', TEAM.ally, true); u.y = 0.4;
        setTimeout(() => { if (u.state === 'reserve' && this.phase === 'fight') { u.state = 'transit'; u.tr = { x0: u.x, z0: u.z, x1: clamp(u.x - 1.5, RECT.x0, RECT.x1), z1: -this.side * 2.1, dur: 1.6, t: 0, arc: 1.2, kind: 'grapple', y0: 0.4 }; } }, 600 + i * 500); });
      this.totalA += al.crew.length;
      const boat = makeShip(al.palette, 1); boat.scale.setScalar(0.42); boat.position.set(8, -0.3, -this.side * 5.4); boat.rotation.y = 0.5; this.root.add(boat); this.allyBoat = boat;
    }
  }

  // ---------- simulation ----------
  aliveA() { let n = 0; for (const u of this.units) if (u.team === 'A' && u.state !== 'dead') n++; return n; }
  hurt(u, dmg) {
    if (u.state === 'dead' || u.state === 'reserve') return;
    if (u.team === 'A') {
      dmg *= this.d;
      if (!this.surge && this.aliveA() <= this.minKeep) { u.hp = Math.max(1, u.hp - dmg); return; }
    }
    u.hp -= dmg;
    if (u.hp <= 0) this.kill(u);
  }
  kill(u) {
    u.state = 'dead'; u.deadT = 0; u.hp = 0;
    if (u.tr?.line) this.root.remove(u.tr.line);
    this.puff(u.x, u.y + 0.5, u.z, '#ffffff', 4, 0.5, 0.5, 0.2);
  }
  pickTargetA(u) {
    let best = null, bd = 3.4;
    for (const e of this.units) if (e.team === 'D' && e.state === 'fight') { const d = Math.hypot(e.x - u.x, e.z - u.z); if (d < bd) { bd = d; best = e; } }
    if (best) return { unit: best };
    if (this.focus && this.focus.alive && u.follows) return { asset: this.focus };
    if (u.assetT && u.assetT.alive) return { asset: u.assetT };
    let ba = null, bs = 1e9;
    for (const a of this.assets) {
      if (!a.alive) continue;
      const sc = Math.hypot(a.x - u.x, a.z - u.z) * (0.6 + R() * 0.8) / (this.mode === 'abandon' && a.isBridge ? 2.5 : 1);
      if (sc < bs) { bs = sc; ba = a; }
    }
    u.assetT = ba;
    return ba ? { asset: ba } : null;
  }
  pickTargetD(u) {
    let best = null, bd = 9;
    for (const e of this.units) if (e.team === 'A' && e.state === 'fight') { const d = Math.hypot(e.x - u.x, e.z - u.z); if (d < bd) { bd = d; best = e; } }
    return best ? { unit: best } : null;
  }
  stepUnit(u, dt) {
    u.cd -= dt; u.moving = false;
    if (u.swing > 0) u.swing = Math.max(0, u.swing - dt * 3.5);
    if (u.doom != null && u.state !== 'dead') {
      u.doom -= dt;
      if (u.doom <= 0) {
        u.doom = null;
        const gun = this.assets.find(a => a.alive && a.def.dmg);
        if (gun && R() < 0.6) this.shot(gun.x, gun.y + 0.8, gun.z, u.x, u.y + 0.4, u.z, 0.3, 0.6, () => { this.explode(u.x, u.y + 0.3, u.z, 0.5); this.kill(u); });
        else this.kill(u);
      }
    }
    switch (u.state) {
      case 'walk': {
        const dx = u.dest.x - u.x, dz = u.dest.z - u.z, d = Math.hypot(dx, dz), st = u.def.speed * 1.4 * dt;
        u.face = Math.atan2(dx, dz); u.moving = true;
        if (d <= st) { u.x = u.dest.x; u.z = u.dest.z; u.onArrive(); } else { u.x += dx / d * st; u.z += dz / d * st; }
        break;
      }
      case 'wait': if (u.waitFor.t >= 1) u.after(); break;
      case 'transit': {
        const tr = u.tr; tr.t += dt / tr.dur;
        const p = Math.min(1, tr.t), y0 = tr.y0 ?? DECK_Y + 0.06;
        u.x = tr.x0 + (tr.x1 - tr.x0) * p; u.z = tr.z0 + (tr.z1 - tr.z0) * p;
        u.y = y0 + (DECK_Y + 0.06 - y0) * p + Math.sin(Math.PI * p) * tr.arc;
        u.face = Math.atan2(tr.x1 - tr.x0, tr.z1 - tr.z0); u.moving = tr.kind === 'plank';
        if (tr.fall && p > 0.5) {
          if (tr.line) this.root.remove(tr.line);
          u.state = 'swim'; u.swimT = 2.6; u.y = -0.2; this.splash(u.x, u.z); u.hp = Math.max(1, u.hp - u.maxHp * 0.3);
        } else if (p >= 1) {
          if (tr.line) this.root.remove(tr.line);
          u.state = 'fight'; u.y = DECK_Y + 0.06; u.think = 0;
          if (tr.hurt) { this.hurt(u, u.maxHp * tr.hurt / Math.max(this.d, 0.01)); this.puff(u.x, u.y + 0.2, u.z, '#e3b577', 5, 0.8, 0.4, 0.18); }
        }
        break;
      }
      case 'swim':
        u.swimT -= dt;
        if (u.swimT <= 0) { u.x = clamp(u.x, -4, 5); u.z = this.side * ZA; u.y = DECK_Y + 0.06; u.state = 'reserve'; this.queue.push({ u, method: 'plank' }); }
        break;
      case 'fight': {
        u.think -= dt;
        const tg = u.target, valid = tg && (tg.unit ? tg.unit.state === 'fight' : tg.asset.alive);
        if (!valid || u.think <= 0) { u.target = u.team === 'A' ? this.pickTargetA(u) : this.pickTargetD(u); u.think = 0.5 + R() * 0.4; }
        const t = u.target;
        let gx, gz, reach;
        if (t) { const e = t.unit || t.asset; gx = e.x; gz = e.z; reach = u.def.range + (t.asset ? t.asset.r : 0); }
        else if (u.post) { gx = u.post.x; gz = u.post.z; reach = 0.3; } else break;
        const dx = gx - u.x, dz = gz - u.z, d = Math.hypot(dx, dz);
        if (d > reach) {
          const st = u.def.speed * dt; u.moving = true; u.face = Math.atan2(dx, dz);
          u.x = clamp(u.x + dx / d * st, RECT.x0, RECT.x1); u.z = clamp(u.z + dz / d * st, RECT.z0, RECT.z1);
          if (t && t.asset && u.x === RECT.x0 && Math.hypot(gx - u.x, gz - u.z) <= reach + 0.9) reach += 0.9;   // quarterdeck edge
        }
        if (t && Math.hypot(gx - u.x, gz - u.z) <= reach + 0.9 * (u.x <= RECT.x0 + 0.01) && u.cd <= 0) {
          u.cd = u.def.rate * (0.85 + R() * 0.3); u.swing = 1; u.face = Math.atan2(dx, dz);
          const apply = () => {
            if (this.surge && u.team === 'A') return;
            if (t.unit) this.hurt(t.unit, u.dmg); else this.assetDamage(t.asset, u.dmg * (u.def.vsAsset || 1));
          };
          if (u.def.range > 1.5) { const e = t.unit || t.asset; sfx.shot(); this.shot(u.x, u.y + 0.6, u.z, e.x, e.y + 0.5, e.z, Math.max(0.08, d / 22), 0.2, apply, 0.07); }
          else apply();
        }
        break;
      }
      case 'dead': u.deadT += dt; break;
    }
  }
  stepGuns(dt) {
    for (const a of this.assets) {
      if (a.shake > 0) a.shake -= dt;
      if (a.mesh.userData.spin) a.mesh.userData.spin.rotation.y += dt * 6;
      if (a.mesh.userData.wheel) a.mesh.userData.wheel.rotation.z += dt * 1.5;
      if (!a.alive || !a.def.dmg) continue;
      a.cd -= dt; if (a.cd > 0) continue;
      let best = null, bd = a.def.range;
      for (const u of this.units) if (u.team === 'A' && (u.state === 'fight' || u.state === 'transit')) { const d = Math.hypot(u.x - a.x, u.z - a.z); if (d < bd) { bd = d; best = u; } }
      if (best) {
        a.cd = a.def.rate * (0.8 + R() * 0.4);
        a.mesh.rotation.y = Math.atan2(best.x - a.x, best.z - a.z);
        if (a.def.range > 4) { sfx.shot(); this.puff(a.x, a.y + 0.9, a.z, '#eeeeee', 2, 0.4, 0.4, 0.2); this.shot(a.x, a.y + 0.8, a.z, best.x, best.y + 0.4, best.z, bd / 16 + 0.1, 0.5, () => this.hurt(best, a.def.dmg), 0.11); }
        else this.hurt(best, a.def.dmg);
      } else if (a.def.range >= 9 && R() < 0.3) {
        a.cd = a.def.rate * 2; const tx = R() * 12 - 6, tz = this.side * (ZA - 3.4 + R() * 1.5);
        a.mesh.rotation.y = Math.atan2(tx - a.x, tz - a.z); sfx.shot();
        this.shot(a.x, a.y + 0.8, a.z, tx, 0.2, tz, 0.7, 1.2, () => this.splash(tx, tz), 0.11);
      } else a.cd = 0.5;
    }
    for (const t of this.traps) {
      if (!t.armed) continue;
      for (const u of this.units) if (u.team === 'A' && u.state === 'fight' && Math.hypot(u.x - t.x, u.z - t.z) < 0.9) {
        t.armed = false; t.mesh.visible = true;
        if (t.def.model === 'keg') { this.explode(t.x, DECK_Y + 0.4, t.z, 0.9); this.root.remove(t.mesh); } else sfx.hit();
        for (const v of this.units) if (v.team === 'A' && v.state === 'fight' && Math.hypot(v.x - t.x, v.z - t.z) < 1.7) this.hurt(v, t.def.dmg);
        break;
      }
    }
  }
  separate() {
    const us = this.units;
    for (let i = 0; i < us.length; i++) {
      const a = us[i]; if (a.state !== 'fight') continue;
      for (let j = i + 1; j < us.length; j++) {
        const b = us[j]; if (b.state !== 'fight') continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d < 0.5 && d > 0.001) { const p = (0.5 - d) / 2 / d; a.x -= dx * p; a.z -= dz * p; b.x += dx * p; b.z += dz * p; }
      }
    }
  }

  // ---------- effects ----------
  puff(x, y, z, color, n, spread, life, size) {
    for (let i = 0; i < n; i++) {
      const mesh = new T.Mesh(SPH, new T.MeshBasicMaterial({ color, transparent: true })); mesh.position.set(x, y, z); mesh.scale.setScalar(size);
      this.root.add(mesh);
      this.parts.push({ mesh, vx: (R() - 0.5) * spread * 2, vy: R() * spread + 0.3, vz: (R() - 0.5) * spread * 2, life, max: life, size });
    }
  }
  explode(x, y, z, s) { this.puff(x, y, z, '#ff9f1c', 7, 2.2 * s, 0.5, 0.35 * s); this.puff(x, y, z, '#ffd60a', 4, 1.4 * s, 0.35, 0.3 * s); this.puff(x, y, z, '#555555', 6, 1.2 * s, 1.1, 0.4 * s); sfx.boom(); }
  splash(x, z) { this.puff(x, 0.2, z, '#e8fbff', 7, 1.6, 0.6, 0.22); sfx.splash(); }
  shot(x0, y0, z0, x1, y1, z1, dur, arc, hit, size = 0.14) {
    const mesh = new T.Mesh(SPH, BALL); mesh.scale.setScalar(size); this.root.add(mesh);
    this.shots.push({ mesh, x0, y0, z0, x1, y1, z1, dur, arc, hit, t: 0 });
  }
  shipShot(a, hit) {
    const x = clamp(a.x + R() * 4 - 2, -5, 6), z = this.side * (ZA - 2.6);
    this.puff(x, DECK_Y + 0.2, z, '#eeeeee', 4, 0.9, 0.6, 0.3); sfx.boom();
    this.shot(x, DECK_Y + 0.2, z, a.x, a.y + 0.5, a.z, 0.55, 1.4, () => { this.puff(a.x, a.y + 0.6, a.z, '#ff9f1c', 4, 1.2, 0.35, 0.25); hit(); }, 0.17);
  }
  coinFly(a, n = 1) {
    v3.set(a.x, a.y + 0.8, a.z).project(this.camera);
    const sx = (v3.x + 1) / 2 * innerWidth, sy = (1 - v3.y) / 2 * innerHeight, tr = this.el.objv.getBoundingClientRect();
    for (let i = 0; i < n; i++) {
      const c = document.createElement('div'); c.className = 'coinfly'; c.textContent = '🪙';
      c.style.transform = `translate(${sx + (R() - 0.5) * 30}px,${sy + (R() - 0.5) * 30}px)`; this.hud.appendChild(c);
      requestAnimationFrame(() => requestAnimationFrame(() => { c.style.transform = `translate(${tr.left + tr.width / 2}px,${tr.top}px) scale(.5)`; c.style.opacity = '0.2'; }));
      setTimeout(() => c.remove(), 750);
    }
    sfx.coin();
  }
  toast(msg, secs = 3.2) { const t = this.el.toast; t.textContent = msg; t.classList.add('show'); clearTimeout(this.toastT); this.toastT = setTimeout(() => t.classList.remove('show'), secs * 1000); }

  // ---------- frame ----------
  update(dtReal) {
    let dt = Math.min(dtReal, 0.1) * this.speed;
    while (dt > 0) { const h = Math.min(dt, 0.05); this.step(h); dt -= h; }
    this.render(dtReal);
  }
  step(dt) {
    if (this.phase === 'done') return;
    if (this.phase === 'intro') {
      this.intro -= dt;
      const p = 1 - Math.max(0, this.intro) / 3.2, e = 1 - Math.pow(1 - p, 3);
      this.shipOff = -46 * (1 - e); this.aShip.position.x = this.shipOff;
      if (this.intro <= 0) { this.phase = 'fight'; this.shipOff = 0; this.toast(this.spectate ? '🚨 Boarders incoming!' : '⚔️ Board \'em! Pick a method, tap your crew.'); }
      return;
    }
    if (this.phase === 'over') { this.overT -= dt; if (this.overT <= 0) { this.phase = 'done'; this.cfg.onEnd(); } this.stepFx(dt); return; }
    this.t += dt; this.coinCd -= dt; this.broadsideCd -= dt;
    if (this.phase === 'fight') { this.directorTick(dt); this.botDeploy(dt); }
    else if (this.phase === 'closing') this.closingTick();
    else if (this.phase === 'surge') {
      if (!this.units.some(u => u.team === 'A' && u.state !== 'dead' && u.state !== 'reserve')) this.finish(1.8, this.spectate ? '🛡️ Boarders repelled — your ship held!' : '☠️ Boarding party wiped out!');
    }
    // deployment queue
    this.queueCd -= dt;
    if (this.queue.length && this.queueCd <= 0 && this.phase !== 'surge') {
      const q = this.queue.shift(); this.queueCd = q.method === 'cannon' ? 1.1 : 0.35;
      if (q.u.state === 'reserve') this.deploy(q.u, q.method);
    }
    for (const p of this.planks) if (p.t >= 0 && p.t < 1) { p.t = Math.min(1, p.t + dt / 1.2); p.mesh.scale.z = p.t; p.mesh.position.z = this.side * (ZA - 2.7 - 1.85 * p.t - 0.4); }
    for (const u of this.units) this.stepUnit(u, dt);
    this.separate(); this.stepGuns(dt); this.stepFx(dt);
  }
  stepFx(dt) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]; s.t += dt / s.dur; const p = Math.min(1, s.t);
      s.mesh.position.set(s.x0 + (s.x1 - s.x0) * p, s.y0 + (s.y1 - s.y0) * p + Math.sin(Math.PI * p) * s.arc, s.z0 + (s.z1 - s.z0) * p);
      if (p >= 1) { this.root.remove(s.mesh); this.shots.splice(i, 1); s.hit && s.hit(); }
    }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]; p.life -= dt;
      p.mesh.position.x += p.vx * dt; p.mesh.position.y += p.vy * dt; p.mesh.position.z += p.vz * dt; p.vy -= dt * 1.5;
      const k = Math.max(0, p.life / p.max); p.mesh.material.opacity = k; p.mesh.scale.setScalar(p.size * (1.6 - k * 0.6));
      if (p.life <= 0) { this.root.remove(p.mesh); p.mesh.material.dispose(); this.parts.splice(i, 1); }
    }
    for (let i = this.units.length - 1; i >= 0; i--) { const u = this.units[i]; if (u.state === 'dead' && u.deadT > 1.6) { this.root.remove(u.mesh); this.units.splice(i, 1); } }
    if (this.fallingMast && this.fallingMast.rotation.x < 1.45) this.fallingMast.rotation.x += dt * (0.3 + this.fallingMast.rotation.x * 2);
  }
  render(dt) {
    const now = performance.now() / 1000;
    for (const u of this.units) {
      const m = u.mesh, off = (u.team === 'A' && (u.state === 'reserve' || u.state === 'walk' || u.state === 'wait') && !u.ally) ? this.shipOff : 0;
      m.position.set(u.x + off, u.y + (u.moving ? Math.abs(Math.sin(now * 11 + u.walkT)) * 0.06 : 0), u.z);
      let dr = u.face - m.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); m.rotation.y += dr * 0.25;
      const P = m.userData.parts;
      if (P.legL) { const sw = u.moving ? Math.sin(now * 11 + u.walkT) * 0.7 : 0; P.legL.rotation.x = sw; P.legR.rotation.x = -sw; }
      if (P.armR) P.armR.rotation.x = -0.5 - Math.sin(u.swing * Math.PI) * 1.7;
      if (u.state === 'dead') { m.rotation.z = Math.min(Math.PI / 2, u.deadT * 6); m.position.y = u.y - Math.max(0, u.deadT - 0.6) * 0.5; m.scale.multiplyScalar(u.deadT > 0.8 ? 0.94 : 1); }
      if (u.state === 'swim') m.position.y = -0.35 + Math.sin(now * 6) * 0.08;
    }
    if (this.focus) { this.ring.position.set(this.focus.x, this.focus.y + 0.15 + Math.sin(now * 5) * 0.08, this.focus.z); this.ring.rotation.z = now * 2; }
    if (this.allyBoat) this.allyBoat.position.y = -0.3 + Math.sin(now * 1.4) * 0.12;
    this.aShip.position.y = Math.sin(now * 0.9) * 0.05; this.aShip.rotation.x = Math.sin(now * 0.7) * 0.012;
    this.orbit.apply();
    this.renderHud();
  }
  renderHud() {
    const { el, cfg } = this, o = cfg.outcome, W = innerWidth, H = innerHeight;
    const left = Math.max(0, o.duration - this.t), s = Math.ceil(left);
    el.timer.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    el.timer.classList.toggle('low', left < 10);
    const nA = this.aliveA(), nD = this.units.filter(u => u.team === 'D' && u.state !== 'dead').length;
    (this.spectate ? el.foe : el.me).textContent = '⚔️ ' + nA; (this.spectate ? el.me : el.foe).textContent = '🛡️ ' + nD;
    const prog = Math.min(this.f, this.progress());
    if (this.mode === 'pillage') {
      const gold = this.phase === 'over' || this.phase === 'done' || this.phase === 'surge' ? o.payout : Math.min(o.payout, Math.round(prog * 2 * cfg.wager));
      const net = gold - cfg.wager;
      el.objl.textContent = 'Booty'; el.objbar.style.width = (prog * 100).toFixed(1) + '%';
      el.objv.textContent = `${net >= 0 ? '+' : '−'}${Math.abs(net)} 🪙`; el.objv.className = 'b-obj-val ' + (net >= 0 ? 'pos' : 'neg');
    } else {
      el.objl.textContent = this.spectate ? 'Your bridge' : 'Enemy bridge'; el.objbar.style.width = ((1 - prog) * 100).toFixed(1) + '%';
      el.objv.textContent = Math.ceil((1 - prog) * 100) + '%';
    }
    for (const a of this.assets) {
      if (!a.alive) continue;
      v3.set(a.x, a.y + (a.isBridge ? 2.9 : 1.5), a.z).project(this.camera);
      const show = v3.z < 1 && (this.mode === 'pillage' || a.isBridge || a.hp < a.maxHp);
      a.tag.style.display = show ? '' : 'none';
      if (show) { a.tag.style.transform = `translate(${((v3.x + 1) / 2 * W).toFixed(1)}px,${((1 - v3.y) / 2 * H).toFixed(1)}px) translate(-50%,-100%)`; a.tbar.style.width = (a.hp / a.maxHp * 100).toFixed(0) + '%'; }
      a.mesh.position.x = a.x + (a.shake > 0 ? (R() - 0.5) * 0.08 : 0);
    }
    if (!this.spectate) {
      const counts = {}; for (const u of this.reserves(u => !u.ally)) counts[u.type] = (counts[u.type] || 0) + 1;
      const key = JSON.stringify(counts);
      if (key !== this.crewKey) {
        this.crewKey = key;
        const total = Object.values(counts).reduce((a, b) => a + b, 0);
        el.crew.innerHTML = total ? Object.entries(counts).map(([t, n]) => `<button data-t="${t}"><i style="background:${PIRATE[t].look.body}">${PIRATE[t].name[0]}</i><b>${PIRATE[t].name.split(' ').slice(-1)[0]}</b><em>×${n}</em></button>`).join('') + `<button data-t="*" class="all"><i>⚔️</i><b>All</b><em>×${total}</em></button>` : '<span class="b-allout">All hands are over the side!</span>';
      }
      el.broad.disabled = this.broadsideCd > 0;
      el.broad.textContent = this.broadsideCd > 0 ? `💣 ${Math.ceil(this.broadsideCd)}s` : '💣 Broadside';
    }
  }
  dispose() {
    this.orbit.dispose(); this.world.scene.remove(this.root); this.hud.innerHTML = ''; clearTimeout(this.toastT);
    this.root.traverse(o => { if (o.geometry && !SHARED.has(o.geometry)) o.geometry.dispose?.(); });
    this.phase = 'done';
  }
}
const SPH = new T.SphereGeometry(1, 8, 6), BALL = new T.MeshBasicMaterial({ color: '#1b1b1f' });
const SHARED = new Set([SPH]);
// how many raiders the director keeps standing until the planned end
function o_minKeep(o) { return o.endKind === 'stifle' ? 1 : 2; }
