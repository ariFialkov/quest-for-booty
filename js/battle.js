// Real-time 3D battle.
// Flow: approach (pick port / starboard) -> first boarding -> fight (overwatch / focused cameras) -> damage assessment.
// The player drags troops and items from a deck onto their own ship or captured deck sections; each troop's
// archetype decides how it boards and what it goes for.
//
// The fight is staged around a pre-drawn outcome (see outcome.js). A hidden "director" scales damage on both
// sides, tops up with ship cannon fire and, when the planned end arrives, closes the fight out, so the final
// booty always equals the drawn payout.
import { T, makePirate, makeAsset, makeRubble, DECK_Y, mat } from './models.js';
import { shipSpec, buildShip, makeBridge, entryPos, sizeOf, clampDeck, cellsMesh, faceOut } from './ships.js';
import { PIRATE, PIRATES, ASSET, BRIDGE, MAINMAST, ITEMS, goldValue, defenderSlots } from './data.js';
import { curveAt } from './outcome.js';
import { Orbit } from './orbit.js';
import { sfx } from './sfx.js';
import { animatePirate, animateAsset, attackInfo } from './anim.js';
import { thumbImg } from './thumbs.js';
import { icon } from './icons.js';
import { showTip, hideTip, assetTip, pirateTip } from './tip.js';

const TEAM = { you: '#35d39a', ally: '#5ab8ff', foe: '#e4483d' };       // sash colours match the name tags
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const R = Math.random;
const v3 = new T.Vector3(), ray = new T.Raycaster(), ndc = new T.Vector2();
const SPH = new T.SphereGeometry(1, 8, 6), BALL = new T.MeshBasicMaterial({ color: '#1b1b1f' });
const CHIP = new T.BoxGeometry(0.16, 0.04, 0.07), BOLT = new T.BoxGeometry(0.05, 0.05, 0.9), WOODM = new T.MeshBasicMaterial({ color: '#7a5230' }), BULLET = new T.MeshBasicMaterial({ color: '#fff3b0' }), ROCK = new T.MeshBasicMaterial({ color: '#6b6f76' }), GLOB = new T.MeshBasicMaterial({ color: '#b8a13c' });

export class Battle {
  constructor(world, camera, canvas, hud, cfg) {
    Object.assign(this, { world, camera, canvas, hud, cfg });
    const o = cfg.outcome;
    this.mode = o.mode; this.f = o.f; this.side = 1; this.spectate = !!cfg.spectate;
    this.t = 0; this.speed = cfg.speed || 1; this.k = 1; this.d = 1; this.apT = 0;
    this.phase = 'approach'; this.units = []; this.assets = []; this.traps = []; this.shots = []; this.parts = [];
    this.lastPlace = 0; this.sel = null; this.drag = null; this.follow = null; this.fAng = 0;
    this.autoCd = 4; this.pendingBall = false; this.surge = false; this.coinCd = 0; this.capT = [0, 0, 0]; this.captured = [false, false, false];
    this.portrait = innerWidth < innerHeight;
    // geometry: both ships are any class, so everything is derived from their specs
    const D = this.D = shipSpec(cfg.defender.level), A = this.A = shipSpec(cfg.attacker.level);
    this.ZA = D.B / 2 + A.B / 2 + (D.wing ? D.wing[2] : 0) + (A.wing ? A.wing[2] : 0) + 2.4;      // attacker ship offset once alongside
    this.LM = Math.max(D.L, A.L); this.startX = -(D.L / 2 + A.L / 2 + 8);
    this.pLo = Math.max(D.qdX, A.qdX) + 1.6; this.pHi = Math.min(D.fcX ?? D.wx1, A.fcX ?? A.wx1) - 1.6;
    const zw = (D.wx1 - D.wx0) / 3; this.zones = ['Stern deck', 'Midship', 'Bow deck'].map((name, i) => ({ name, x0: D.wx0 + zw * i, x1: D.wx0 + zw * (i + 1) }));
    this.dCells = [...D.cells.values()].filter(c => !c.res);
    this.root = new T.Group(); world.scene.add(this.root);
    this.build();
    this.buildHud();
    this.orbit = new Orbit(camera, canvas, { target: { x: 0.5, y: 2.6, z: 2.2 }, az: 0.3, pol: 0.86, r: (this.portrait ? 1.6 : 1.0) * this.LM + 5, minR: 9, maxR: 95, onTap: (x, y) => this.tap(x, y) });
    this.cp = new T.Vector3(this.startX * 2.4, this.LM * 1.6, 0); this.cl = new T.Vector3(this.startX * 0.3, 0, 0);
    this.applyCam(1, 1);
  }

  // ---------- setup ----------
  build() {
    const { cfg, root } = this;
    this.dShip = buildShip(cfg.defender.palette, cfg.defender.level, { furled: true, mastOpacity: 0.4 }); root.add(this.dShip);
    this.aShip = buildShip(cfg.attacker.palette, cfg.attacker.level, { furled: true, mastOpacity: 0.16 }); this.aShip.position.set(this.startX, 0, 0); root.add(this.aShip);
    const D = this.D, lay = cfg.defender.layout;
    const add = (def, pos, weight, r = 0.7, mesh = null) => {
      if (!mesh) { mesh = makeAsset(def.model, cfg.defender.palette); mesh.position.set(pos.x, pos.y, pos.z); mesh.rotation.y = faceOut(pos.z); if (r > 1) mesh.scale.setScalar(1.7); }
      root.add(mesh);
      const a = { def, name: def.name, x: pos.x, y: pos.y, z: pos.z, r, hp: def.hp, maxHp: def.hp, weight, mesh, alive: true, cd: 1 + R() * 2, isBridge: def.id === 'bridge' };
      this.assets.push(a); return a;
    };
    this.bridge = add(BRIDGE, { x: D.bridge.x, y: DECK_Y + D.deckH(D.bridge.x), z: 0 }, BRIDGE.weight, 1.9, makeBridge(cfg.defender.palette, cfg.defender.level));
    this.mastA = add(MAINMAST, { x: D.mastPos[0].x, y: DECK_Y + D.deckH(D.mastPos[0].x), z: 0 }, MAINMAST.weight, 0.6);
    for (const e of lay) { const def = ASSET[e.id]; if (def.kind !== 'trap') add(def, entryPos(D, e), (0.6 + goldValue(def.cost, def.cur) / 4), sizeOf(e.id) > 1 ? 1.3 : 0.7); }
    const tw = this.assets.reduce((s, a) => s + a.weight, 0);
    for (const a of this.assets) a.value = a.weight / tw;
    for (const e of lay.filter(e => ASSET[e.id].kind === 'trap')) {   // hidden until sprung
      const id = e.id, tp = entryPos(D, e);
      const mesh = makeAsset(ASSET[id].model); mesh.visible = false; root.add(mesh);
      const t = { def: ASSET[id], x: tp.x, z: tp.z, y: tp.y, armed: true, mesh };
      mesh.position.set(t.x, t.y + 0.02, t.z); this.traps.push(t);
    }
    // the deck: troops grouped by type, plus items
    const youAttack = !this.spectate, by = new Map();
    for (const c of cfg.attacker.crew) { const h = by.get(c.type) || { key: c.type, type: c.type, tier: c.tier || 0, n: 0 }; h.n++; by.set(c.type, h); }
    this.hand = [...by.values(), ...ITEMS.map(i => ({ ...i, item: true }))];
    this.atkColor = youAttack ? TEAM.you : TEAM.foe;
    this.totalA = cfg.attacker.crew.length;
    // defenders
    const nDef = cfg.defender.crewCount || defenderSlots(cfg.defender.level);
    this.defPool = cfg.defender.crew?.length ? cfg.defender.crew : PIRATES.filter(p => p.unlock <= Math.max(2, cfg.defender.level) && !p.max).map(p => ({ type: p.id, tier: 0 }));
    this.defReserve = nDef; this.defColor = youAttack ? TEAM.foe : TEAM.you; this.defSpawnCd = 6;
    for (let i = 0; i < nDef; i++) this.spawnDefender(true);
    this.minKeep = cfg.outcome.endKind === 'stifle' ? 1 : 2;
    if (cfg.ally) this.allyAt = 10 + R() * 14;
    this.botNext = 1.5;
  }
  /** Port (-1) or starboard (+1): everything that depends on the side is created here. */
  chooseSide(s) {
    if (this.phase !== 'approach') return;
    this.side = s; this.phase = 'intro'; this.intro = 3.6; this.cfg.onEvent?.('side');
    this.el.appr.style.display = 'none'; sfx.click();
    this.planks = [this.pLo + 0.4, (this.pLo + this.pHi) / 2, this.pHi - 0.4].map(x => {
      const za = this.railA(x) + s * 0.5, zd = this.railD(x) - s * 0.5, len = Math.abs(za - zd);
      const p = new T.Mesh(new T.BoxGeometry(0.8, 0.09, len), mat('#e3b577')); p.position.set(x, DECK_Y + 0.62, za); p.visible = false; this.root.add(p);
      return { x, mesh: p, t: -1, za, len };
    });
    const own = cellsMesh([...this.A.cells.values()].filter(c => !c.res), '#4dff88'); own.position.z = s * this.ZA;
    this.zoneMesh = this.zones.map(z => cellsMesh([...this.D.cells.values()].filter(c => c.x >= z.x0 && c.x < z.x1), '#4dff88'));
    this.ownMesh = own; this.aimMesh = cellsMesh([...this.D.cells.values()], '#ff5a5f');
    for (const m of [own, this.aimMesh, ...this.zoneMesh]) { m.visible = false; this.root.add(m); }
    Object.assign(this.orbit, { az: (s > 0 ? 0 : Math.PI) + (this.portrait ? 1.0 : 0.3) }); this.orbit.target.z = s * this.ZA * 0.18;
    this.toast(this.spectate ? 'Sails on the horizon!' : (s > 0 ? 'Coming alongside to starboard...' : 'Coming alongside to port...'));
  }

  addUnit(team, c, pos, state, color, ally = false) {
    const def = PIRATE[c.type], mult = 1 + 0.25 * (c.tier || 0);
    const mesh = makePirate(def.look, color); this.root.add(mesh);
    const u = { team, def, type: c.type, tier: c.tier || 0, hp: def.hp * mult, maxHp: def.hp * mult, dmg: def.dmg * mult, x: pos.x, z: pos.z, y: DECK_Y + 0.06, mesh, state, cd: R(), think: 0, ally,
      face: 0, moving: false, lx: pos.x, lz: pos.z, landT: 9,
      anim: { act: 'idle', t: R() * 9, phase: R() * 6, q: 0, hit: 0, seed: R() * 9, armed: true }, atkInfo: attackInfo(mesh.userData.held?.R) };
    mesh.rotation.y = team === 'A' ? Math.PI : 0;
    this.units.push(u); return u;
  }
  spawnDefender(initial) {
    if (this.defReserve <= 0) return;
    this.defReserve--;
    const c = this.defPool[Math.floor(R() * this.defPool.length)];
    const pc = this.dCells[Math.floor(R() * this.dCells.length)], post = { x: pc.x, z: pc.z }, hx = this.D.hatch.x;
    const u = this.addUnit('D', c, initial ? post : { x: hx, z: (R() - 0.5) }, 'fight', this.defColor);
    u.hp = u.maxHp = u.maxHp * 1.6;
    u.post = post;
    if (!initial) this.puff(hx, this.dY(hx) + 0.4, 0, '#ffffff', 5, 0.6, 0.5, 0.25);
  }

  buildHud() {
    const { cfg } = this, me = this.spectate ? cfg.defender : cfg.attacker, foe = this.spectate ? cfg.attacker : cfg.defender;
    this.hud.innerHTML = `
      <div class="b-top">
        <div class="b-vs">
          <div class="plate glass you"><b>${me.name}</b><span id="b-me"></span></div>
          <div class="b-timer glass" id="b-timer">0:00</div>
          <div class="plate glass foe"><b>${foe.name}</b><span id="b-foe"></span></div>
        </div>
        <div class="b-obj glass"><span id="b-objl"></span><div class="b-bar"><i id="b-objbar"></i>${this.mode === 'pillage' ? '<em class="b-even"></em>' : ''}</div><span class="b-obj-val" id="b-objv"></span></div>
      </div>
      <div class="banner glass" id="b-toast"></div>
      <div class="feed" id="b-feed"></div>
      <div class="vign" id="b-vign"></div>
      <div class="b-tags" id="b-tags"></div>
      <div class="b-approach" id="b-appr" ${this.spectate ? 'style="display:none"' : ''}>
        <p class="glass">Choose your approach</p>
        <div><button class="arrow left" data-s="-1">Port</button><button class="arrow right" data-s="1">Starboard</button></div>
      </div>
      <div class="b-ghost" id="b-ghost"></div>
      <div class="b-bottom" id="b-bottom" style="display:none">
        <div class="b-actions">
          <button class="btn plain sm" id="b-over" style="display:none">${icon('eye')}Overwatch</button>
          ${this.spectate ? `<span class="b-hint glass">Replay: ${foe.name} raids you</span><button class="btn sm" id="b-skip">${icon('skip')}Skip</button>` : '<span class="b-hint glass" id="b-hint"></span>'}
          <button class="btn plain sm" id="b-ff">${icon('ff')}<span>x1</span></button>
        </div>
        ${this.spectate ? '' : '<div class="b-deck" id="b-deck"></div>'}
      </div>`;
    const $ = (id) => this.hud.querySelector('#' + id);
    this.el = { me: $('b-me'), foe: $('b-foe'), timer: $('b-timer'), objl: $('b-objl'), objbar: $('b-objbar'), objv: $('b-objv'), toast: $('b-toast'), tags: $('b-tags'), deck: $('b-deck'), hint: $('b-hint'), ff: $('b-ff'),
      appr: $('b-appr'), ghost: $('b-ghost'), bottom: $('b-bottom'), over: $('b-over'), feed: $('b-feed'), vign: $('b-vign') };
    $('b-ff').onclick = () => { this.speed = this.speed >= 3 ? 1 : this.speed + 1; this.el.ff.lastChild.textContent = 'x' + this.speed; sfx.click(); this.cfg.onEvent?.('ff'); };
    this.el.over.onclick = () => { this.follow = null; sfx.click(); };
    this.el.appr.onclick = (e) => { const b = e.target.closest('button'); if (b) this.chooseSide(+b.dataset.s); };
    if (this.spectate) $('b-skip').onclick = () => { this.skipped = true; this.finish(0); };
    else this.bindDeck();
    for (const a of this.assets) {
      const tag = document.createElement('div'); tag.className = 'tag' + (this.spectate ? ' mine' : '');
      tag.innerHTML = '<div class="tbar"><i></i></div><span></span>';
      this.el.tags.appendChild(tag); a.tag = tag; a.tbar = tag.querySelector('i'); a.tlabel = tag.querySelector('span');
      a.tier = +(/(\d)$/.exec(a.def.id)?.[1] || 1);
      a.labels = { name: `${a.name} · T${a.tier}`, plain: this.mode === 'pillage' ? `${icon('gold')}${Math.max(1, Math.round(a.value * 2 * cfg.wager))}` : a.isBridge ? `${icon('flag')}Bridge` : '' };
    }
    this.ztags = this.zones.map(z => { const t = document.createElement('div'); t.className = 'ztag'; t.innerHTML = `<span>${z.name}</span><div class="tbar"><i></i></div>`; t.style.display = 'none'; this.el.tags.appendChild(t); return t; });
    this.onHover = (e) => this.hover(e); this.onLeave = () => hideTip();
    this.canvas.addEventListener('pointermove', this.onHover); this.canvas.addEventListener('pointerleave', this.onLeave);
    this.deckKey = ''; this.labelMode = '';
  }

  // ---------- deck: drag or tap to place ----------
  bindDeck() {
    const deck = this.el.deck;
    deck.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('button[data-k]'); if (!b || this.phase !== 'fight') return;
      const card = this.hand.find(c => c.key === b.dataset.k); if (!card || card.n <= 0) return;
      this.drag = { card, x0: e.clientX, y0: e.clientY, moved: false, wasSel: this.sel === card };
      this.sel = card; this.deckKey = ''; sfx.click();
      try { deck.setPointerCapture(e.pointerId); } catch {}
    });
    deck.addEventListener('pointermove', (e) => {
      const d = this.drag; if (!d) return;
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 12) { d.moved = true; this.el.ghost.innerHTML = d.card.item ? icon(d.card.icon) : thumbImg('p', d.card.type); this.el.ghost.classList.add('show'); }
      if (d.moved) {
        const p = this.worldAt(e.clientX, e.clientY), ok = p && this.canPlace(d.card, p.x, p.z);
        this.el.ghost.style.transform = `translate(${e.clientX}px,${e.clientY}px) translate(-50%,-120%)`;
        this.el.ghost.classList.toggle('bad', !ok);
      }
    });
    const up = (e) => {
      const d = this.drag; if (!d) return; this.drag = null; this.el.ghost.classList.remove('show');
      if (d.moved) { if (e.type === 'pointerup' && !deck.contains(document.elementFromPoint(e.clientX, e.clientY))) this.tryPlace(d.card, e.clientX, e.clientY); }
      else if (d.wasSel) { this.sel = null; }
      this.deckKey = '';
    };
    deck.addEventListener('pointerup', up); deck.addEventListener('pointercancel', up);
  }
  worldAt(cx, cy) {
    ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1); ray.setFromCamera(ndc, this.camera);
    const o = ray.ray.origin, d = ray.ray.direction; if (Math.abs(d.y) < 1e-4) return null;
    let first = null;
    for (const h of [2.1, 1.1, 0.75, 0]) {                 // try each deck level so raised decks pick correctly
      const t = (DECK_Y + 0.1 + h - o.y) / d.y; if (t <= 0) continue;
      const p = { x: o.x + d.x * t, z: o.z + d.z * t }, zn = this.zoneAt(p.x, p.z);
      if (h === 0) first = p;
      if (zn != null && Math.abs((zn === 'own' ? this.A : this.D).deckH(p.x) - h) < 0.45) return p;
    }
    return first;
  }
  zoneAt(x, z) {
    const A = this.A, D = this.D;
    if (x >= A.wx0 - 0.3 && x <= A.wx1 + 0.3 && Math.abs(z - this.side * this.ZA) <= A.hw(x) - 0.2) return 'own';
    if (x >= D.wx0 - 0.3 && x <= D.wx1 + 0.3 && Math.abs(z) <= D.hw(x) - 0.2) { const i = this.zones.findIndex(q => x < q.x1); return i < 0 ? 2 : i; }
    return null;
  }
  canPlace(card, x, z) {
    const zn = this.zoneAt(x, z); if (zn == null || card.n <= 0) return false;
    if (card.key === 'broadside') return zn !== 'own';
    return zn === 'own' || (typeof zn === 'number' && this.captured[zn]);
  }
  tryPlace(card, cx, cy) {
    if (this.phase !== 'fight') return false;
    const p = this.worldAt(cx, cy);
    if (!p || !this.canPlace(card, p.x, p.z)) { if (p && this.zoneAt(p.x, p.z) != null) this.toast(card.key === 'broadside' ? 'Aim broadsides at the enemy ship' : 'Place on your ship, or a deck section you\'ve captured'); return false; }
    this.place(card, p.x, p.z); return true;
  }
  place(card, x, z) {
    if (card.n <= 0) return;
    card.n--; this.lastPlace = this.t; this.deckKey = ''; if (!this.spectate) this.cfg.onEvent?.('place');
    if (card.n <= 0 && this.sel === card) this.sel = this.hand.find(c => c.n > 0 && !c.item) || null;
    if (card.item) return this.useItem(card, x, z);
    const s = this.side, zn = this.zoneAt(x, z);
    const u = this.addUnit('A', card, { x, z }, 'reserve', this.atkColor);
    this.puff(x, DECK_Y + 0.5 + (zn === 'own' ? this.A : this.D).deckH(x), z, '#ffffff', 5, 0.7, 0.45, 0.22);
    if (zn === 'own') { const q = clampDeck(this.A, { x, z: z - s * this.ZA }); u.x = q.x; u.z = q.z + s * this.ZA; u.y = this.aY(u.x); this.deploy(u, u.def.board); }
    else { const q = clampDeck(this.D, { x, z }); u.state = 'transit'; u.tr = { x0: this.A.mastPos[0].x, z0: s * this.ZA, x1: q.x, z1: q.z, dur: 0.9, t: 0, arc: 2.6, kind: 'swing', y0: DECK_Y + 5 }; }
  }
  useItem(card, x, z) {
    if (card.key === 'broadside') {
      for (let i = 0; i < 3; i++) setTimeout(() => {
        if (this.phase !== 'fight') return;
        const tx = x + (R() - 0.5) * 1.6, tz = z + (R() - 0.5) * 1.6, sx = clamp(tx + R() * 4 - 2, this.A.wx0, this.A.wx1), sz = this.railA(sx), ty = this.dY(tx);
        this.puff(sx, DECK_Y + 0.2, sz, '#eeeeee', 4, 0.9, 0.6, 0.3); sfx.boom();
        this.shot(sx, DECK_Y + 0.2, sz, tx, ty + 0.2, tz, 0.55, 1.4, () => {
          this.explode(tx, ty + 0.4, tz, 0.7);
          for (const a of this.assets) if (a.alive && Math.hypot(a.x - tx, a.z - tz) < 1.5 + a.r) this.assetDamage(a, 55);
          for (const u of this.units) if (u.team === 'D' && u.state === 'fight' && Math.hypot(u.x - tx, u.z - tz) < 1.6) this.hurt(u, 45);
        }, 0.17);
      }, i * 180);
    } else {
      this.puff(x, DECK_Y + 0.6 + (this.zoneAt(x, z) === 'own' ? this.A : this.D).deckH(x), z, '#7bf1a8', 10, 1.4, 0.9, 0.25); sfx.coin();
      for (const u of this.units) if (u.team === 'A' && u.state !== 'dead' && Math.hypot(u.x - x, u.z - z) < 3) { u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.5); this.float(u.x, u.y + 1.3, u.z, `${icon('heart')}+${Math.round(u.maxHp * 0.5)}`, 'good sm'); this.puff(u.x, u.y + 1.1, u.z, '#7bf1a8', 2, 0.3, 0.6, 0.12); }
    }
  }
  tap(cx, cy) {
    if (this.phase !== 'fight' && this.phase !== 'closing' && this.phase !== 'surge') return;
    if (!this.spectate && this.sel && this.sel.n > 0) { const p = this.worldAt(cx, cy); if (p && this.canPlace(this.sel, p.x, p.z)) { this.place(this.sel, p.x, p.z); return; } }
    let best = null, bd = 44;
    for (const u of this.units) {
      if (u.team !== 'A' || u.state === 'dead') continue;
      v3.set(u.x, u.y + 0.6, u.z).project(this.camera);
      const d = Math.hypot((v3.x + 1) / 2 * innerWidth - cx, (1 - v3.y) / 2 * innerHeight - cy);
      if (d < bd) { bd = d; best = u; }
    }
    if (best) { this.follow = best; this.fAng = best.face; sfx.click(); }
    else if (!this.spectate && this.sel) this.tryPlace(this.sel, cx, cy);
  }

    // ---------- geometry helpers ----------
    dY(x) { return DECK_Y + 0.06 + this.D.deckH(x); }                                   // defender deck height at x
    aY(x) { return DECK_Y + 0.06 + this.A.deckH(x); }                                   // attacker deck height at x
    railD(x) { return this.side * (this.D.hw(x) - 0.25); }                              // facing rails of the two ships
    railA(x) { return this.side * (this.ZA - this.A.hw(x) + 0.25); }

    // ---------- director ----------
  progress() {
    if (this.mode === 'pillage') { let s = 0; for (const a of this.assets) s += a.value * (1 - a.hp / a.maxHp); return s; }
    return 1 - this.bridge.hp / this.bridge.maxHp;
  }
  counted(a) { return this.mode === 'pillage' || a.isBridge; }
  assetDamage(a, raw, direct = false) {
    if (!a.alive || this.phase === 'over' || this.phase === 'assess') return;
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
    const mine = this.spectate; this.shakeT = Math.max(this.shakeT || 0, a.isBridge ? 0.6 : 0.28);
    this.float(a.x, a.y + 1.4, a.z, this.mode === 'pillage' && !mine ? `${icon('gold')}+${Math.max(1, Math.round(a.value * 2 * this.cfg.wager))}` : 'Destroyed', (mine ? 'bad' : 'gold') + ' big'); this.feed(`${icon('bomb')}<b>${a.name}</b> destroyed`, mine ? 'bad' : 'good');
    this.root.remove(a.mesh);
    const rub = makeRubble(); rub.position.set(a.x, a.y, a.z); if (a.isBridge) rub.scale.setScalar(2.4); this.root.add(rub);
    this.explode(a.x, a.y + 0.6, a.z, a.isBridge ? 2.2 : 1);
    if (a === this.mastA && this.dShip.userData.masts[0]) this.fallingMast = this.dShip.userData.masts[0];
    if (this.mode === 'pillage' && !this.spectate) this.coinFly(a, 4);
  }
  directorTick(dt) {
    const o = this.cfg.outcome, tFin = o.tEnd - 2.2;
    const lead = Math.min(1, Math.max(0, (this.t - 6) / Math.max(1, tFin - 6)));
    const target = this.f * curveAt(o.curve, lead), deficit = target - this.progress();
    this.k = clamp(0.9 + deficit * 14, 0.04, 6);
    const aliveFrac = this.aliveA() / this.totalA, x = Math.min(1, this.t / o.tEnd);
    const want = o.endKind === 'stifle' ? 1 - 0.8 * Math.pow(x, 1.6) : 1 - 0.45 * x;
    this.d = clamp(1 + (aliveFrac - want) * 8, 0.08, 4);
    this.autoCd -= dt;
    if (this.autoCd <= 0 && deficit > 0.012 && this.t < tFin) { this.autoCd = 2.2 + R() * 1.6; this.directorBall(deficit * 0.7); }
    this.defSpawnCd -= dt;
    const defAlive = this.units.filter(u => u.team === 'D' && u.state !== 'dead').length;
    if (this.defSpawnCd <= 0 && defAlive < 3 + this.cfg.defender.level * 0.5) { this.defSpawnCd = 5 + R() * 4; this.defReserve = Math.max(this.defReserve, 1); this.spawnDefender(false); }
    if (this.t >= tFin) this.phase = 'closing';
  }
  /** Fires a ship cannonball that delivers an exact amount of progress. */
  directorBall(gain) {
    const cands = this.assets.filter(a => a.alive && this.counted(a));
    if (!cands.length) return false;
    const a = cands[Math.floor(R() * cands.length)];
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
      this.toast(this.spectate ? 'Your crew turns the tide!' : 'The defenders rally!');
      this.defReserve += 4; for (let i = 0; i < 4; i++) this.spawnDefender(false);
      let n = 0;
      for (const u of this.units) if (u.team === 'A' && u.state !== 'dead') u.doom = 0.6 + (n++) * 0.45 + R() * 0.5;
    } else {
      const win = kind === 'win';
      const msg = this.spectate ? (win ? 'Your bridge has fallen!' : 'Your ship held!') :
        win ? (this.mode === 'pillage' ? 'Ship plundered clean!' : 'Bridge destroyed!') : 'Time\'s up  -  back to the ship!';
      this.finish(2.4, msg);
    }
  }
  finish(delay, msg) {
    if (this.phase === 'over' || this.phase === 'assess') return;
    this.cheer = this.cfg.outcome.endKind === 'win' ? 'A' : 'D';
    this.phase = 'over'; this.overT = delay; this.follow = null; this.sel = null;
    if (msg) this.toast(msg, 4);
  }
  summary() { const st = this.assets.filter(a => !a.isBridge); return { destroyed: st.filter(a => !a.alive).length, total: st.length, bridge: !this.bridge.alive }; }

  // ---------- boarding ----------
  deploy(u, method) {
    const s = this.side, mid = clamp(u.x, this.pLo, this.pHi);
    const go = (x, z, then) => { u.state = 'walk'; u.dest = { x, z }; u.onArrive = then; };
    const transit = (x1, z1, dur, arc, kind, extra = {}) => { u.state = 'transit'; u.tr = { x0: u.x, z0: u.z, x1, z1, dur, t: 0, arc, kind, y0: u.y, ...extra }; };
    if (method === 'grapple') {
      go(mid, this.railA(mid), () => transit(u.x, this.railD(u.x), 2.3, -0.7, 'grapple', { fall: R() < 0.12, line: this.rope(u.x, this.railA(u.x), this.railD(u.x)) }));
    } else if (method === 'swing') {
      go(mid, this.railA(mid) + s * 0.9, () => { const q = clampDeck(this.D, { x: u.x + (R() - 0.5) * 7, z: this.railD(u.x) - s * 1.4 }); transit(q.x, q.z, 1.25, 2.4, 'swing', { hurt: R() < 0.2 ? 0.25 : 0 }); });
    } else if (method === 'cannon') {
      go(mid, this.railA(mid) + s * 0.6, () => {
        this.puff(u.x, u.y + 0.6, u.z, '#dddddd', 8, 1.2, 0.8, 0.4); sfx.boom();
        const c = this.dCells[Math.floor(R() * this.dCells.length)]; transit(c.x, c.z, 1.1, 5.5, 'cannon', { hurt: 0.2 });
      });
    } else {
      const p = this.planks.reduce((b, q) => Math.abs(q.x - u.x) < Math.abs(b.x - u.x) ? q : b);
      if (p.t < 0) { p.t = 0; p.mesh.visible = true; }
      go(p.x + (R() - 0.5) * 0.3, this.railA(p.x) + s * 0.4, () => { u.state = 'wait'; u.waitFor = p; u.after = () => transit(u.x, this.railD(p.x) - s * 0.4, (p.len + 0.8) / u.def.speed, 0.5, 'plank'); });
    }
  }
  rope(x, z0, z1) {
    const g = new T.BufferGeometry().setFromPoints([new T.Vector3(x, DECK_Y + 0.6, z0), new T.Vector3(x, DECK_Y + 0.6, z1)]);
    const l = new T.Line(g, new T.LineBasicMaterial({ color: '#6b4f2a' })); this.root.add(l); return l;
  }
  autoPlace(n) {
    for (let i = 0; i < n; i++) {
      const cards = this.hand.filter(c => !c.item && c.n > 0); if (!cards.length) return;
      const x = this.pLo - 2 + R() * (this.pHi - this.pLo + 4);
      this.place(cards[Math.floor(R() * cards.length)], x, this.side * this.ZA + (R() - 0.5) * 2 * (this.A.hw(x) - 1.2));
    }
  }
  botDeploy(dt) {
    // rival / allied captains and your own first mate send pirates over in human-looking bursts
    this.botNext -= dt;
    const late = this.t > this.cfg.outcome.tEnd * 0.6;
    if (this.spectate) {
      if (this.botNext <= 0) { this.botNext = late ? 1 : 2.5 + R() * 4; this.autoPlace(1 + Math.floor(R() * 3)); }
    } else if (this.botNext <= 0 && (this.t - this.lastPlace > 9 || late) && this.hand.some(c => !c.item && c.n > 0)) {
      this.botNext = late ? 0.8 : 2.2;
      if (!this.mateSaid) { this.mateSaid = true; this.toast('First mate: "Sending the lads over, Cap\'n!"'); }
      this.autoPlace(1); this.lastPlace = this.t - 9;
    }
    if (this.allyAt && this.t > this.allyAt) {
      this.allyAt = 0; const al = this.cfg.ally;
      this.toast(`${al.name} joins your raid!`);
      const bx = this.D.wx1 * 0.62, bz = -this.side * (this.D.hw(bx) + 2.6);
      al.crew.forEach((c, i) => { const u = this.addUnit('A', c, { x: bx + (i % 3) * 0.7, z: bz - this.side * Math.floor(i / 3) * 0.7 }, 'reserve', TEAM.ally, true); u.y = 0.5;
        setTimeout(() => { if (u.state === 'reserve' && this.phase === 'fight') { const q = clampDeck(this.D, { x: u.x - 1.5, z: -this.side * 99 }); u.state = 'transit'; u.tr = { x0: u.x, z0: u.z, x1: q.x, z1: q.z, dur: 1.6, t: 0, arc: 1.4, kind: 'grapple', y0: 0.5 }; } }, 600 + i * 500); });
      this.totalA += al.crew.length;
      const boat = buildShip(al.palette, 1, { furled: true }); boat.scale.setScalar(0.42); boat.position.set(bx + 1, -0.3, bz - this.side * 1.2); boat.rotation.y = 0.5; this.root.add(boat); this.allyBoat = boat;
    }
  }

  // ---------- simulation ----------
  aliveA() { let n = 0; for (const u of this.units) if (u.team === 'A' && u.state !== 'dead') n++; for (const c of this.hand) if (!c.item) n += c.n; return n; }
  hurt(u, dmg) {
    if (u.state === 'dead' || u.state === 'reserve') return;
    if (dmg > 0) u.anim.hit = 1;                                   // flinch
    if (u.team === 'A') {
      dmg *= this.d;
      if (!this.surge && this.aliveA() <= this.minKeep) { u.hp = Math.max(1, u.hp - dmg); return; }
    }
    u.hp -= dmg;
    if (dmg >= 6 && this.t - (u.fT || 0) > 0.45) { u.fT = this.t; this.float(u.x, u.y + 1.15, u.z, '-' + Math.round(dmg), (u.foe ? '' : 'bad') + ' sm'); }
    if (u.hp <= 0) this.kill(u);
  }
  kill(u) {
    u.state = 'dead'; u.deadT = 0; u.hp = 0;
    const nm = PIRATE[u.type].name; this.float(u.x, u.y + 1.2, u.z, 'KO', u.foe ? 'good' : 'bad'); this.feed(`${icon('skull')}<b>${nm}</b> down`, u.foe ? 'good' : 'bad');
    if (!u.foe && this.el.vign) { this.el.vign.classList.add('on'); setTimeout(() => this.el.vign?.classList.remove('on'), 140); }
    if (u.tag) u.tag.style.display = 'none';
    if (u.tr?.line) this.root.remove(u.tr.line);
    if (this.follow === u) this.follow = null;
    this.puff(u.x, u.y + 0.5, u.z, '#ffffff', 4, 0.5, 0.5, 0.2);
  }
  /** Archetype targeting: each pirate type is drawn to different things. */
  pickTargetA(u) {
    const pref = u.def.pref;
    let best = null, bd = pref === 'crew' ? 8 : 2.2;
    for (const e of this.units) if (e.team === 'D' && e.state === 'fight') { const d = Math.hypot(e.x - u.x, e.z - u.z); if (d < bd) { bd = d; best = e; } }
    if (best) return { unit: best };
    if (u.assetT && u.assetT.alive) return { asset: u.assetT };
    let ba = null, bs = 1e9;
    for (const a of this.assets) {
      if (!a.alive) continue;
      let w = 1;
      if (pref === 'guns' && a.def.dmg) w = 0.3; else if (pref === 'structs' && !a.def.dmg) w = 0.5; else if (pref === 'loot' && a.def.produces) w = 0.25; else if (pref === 'bridge' && a.isBridge) w = 0.15;
      if (this.mode === 'abandon' && a.isBridge) w *= 0.6;
      const sc = Math.hypot(a.x - u.x, a.z - u.z) * (0.75 + R() * 0.5) * w;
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
    if (u.atk) {                                                   // the blow lands / the shot fires part-way through the animation
      const k = u.atk; k.t += dt;
      if (!k.done && k.t >= k.at) { k.done = true; if (u.state === 'fight') k.fire(); }
      if (k.t >= k.dur) u.atk = null;
    }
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
        const dx = u.dest.x - u.x, dz = u.dest.z - u.z, d = Math.hypot(dx, dz), st = u.def.speed * 1.5 * dt; u.y = this.aY(u.x);
        u.face = Math.atan2(dx, dz); u.moving = true;
        if (d <= st) { u.x = u.dest.x; u.z = u.dest.z; u.onArrive(); } else { u.x += dx / d * st; u.z += dz / d * st; }
        break;
      }
      case 'wait': if (u.waitFor.t >= 1) u.after(); break;
      case 'transit': {
        const tr = u.tr; tr.t += dt / tr.dur;
        const p = Math.min(1, tr.t), y0 = tr.y0 ?? DECK_Y + 0.06, y1 = this.dY(tr.x1);
        u.x = tr.x0 + (tr.x1 - tr.x0) * p; u.z = tr.z0 + (tr.z1 - tr.z0) * p;
        u.y = y0 + (y1 - y0) * p + Math.sin(Math.PI * p) * tr.arc;
        u.face = Math.atan2(tr.x1 - tr.x0, tr.z1 - tr.z0); u.moving = tr.kind === 'plank';
        if (tr.fall && p > 0.5) {
          if (tr.line) this.root.remove(tr.line);
          u.state = 'swim'; u.swimT = 2.6; u.y = -0.2; this.splash(u.x, u.z); u.hp = Math.max(1, u.hp - u.maxHp * 0.3);
        } else if (p >= 1) {
          if (tr.line) this.root.remove(tr.line);
          u.state = 'fight'; u.y = y1; u.think = 0; u.landT = 0;
          if (tr.hurt) { this.hurt(u, u.maxHp * tr.hurt / Math.max(this.d, 0.01)); this.puff(u.x, u.y + 0.2, u.z, '#e3b577', 5, 0.8, 0.4, 0.18); }
        }
        break;
      }
      case 'swim':
        u.swimT -= dt;
        if (u.swimT <= 0) { u.x = clamp(u.x, this.pLo, this.pHi); u.z = this.side * this.ZA; u.y = this.aY(u.x); this.deploy(u, 'plank'); }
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
        if (d > reach && !(u.atk && !u.atk.done)) {            // plant the feet during the wind-up
          const st = u.def.speed * dt; u.moving = true; u.face = Math.atan2(dx, dz);
          u.x += dx / d * st; u.z += dz / d * st; clampDeck(this.D, u);
        }
        u.y = this.dY(u.x);
        if (t && Math.hypot(gx - u.x, gz - u.z) <= reach + 0.2 && u.cd <= 0 && !u.atk) {
          u.cd = u.def.rate * (0.85 + R() * 0.3); u.face = Math.atan2(dx, dz);
          const apply = () => {
            if (this.surge && u.team === 'A') return;
            if (t.unit) this.hurt(t.unit, u.dmg); else this.assetDamage(t.asset, u.dmg * (u.def.vsAsset || 1));
          };
          const dur = Math.min(u.atkInfo.dur, u.def.rate * 0.9), e = t.unit || t.asset;
          u.atk = { t: 0, dur, at: u.atkInfo.hit * dur, done: false, fire: () => { if (u.def.range > 1.5) this.fireWeapon(u, e, apply); else { apply(); this.hitFx(u, e, !!t.asset); } } };
        }
        break;
      }
      case 'dead': u.deadT += dt; break;
    }
  }
  /** A pirate's ranged attack leaving the weapon: muzzle flash, smoke and the right kind of projectile. */
  fireWeapon(u, e, apply) {
    const held = u.mesh.userData.held?.R, sc = u.mesh.scale.x, fx = Math.sin(u.face), fz = Math.cos(u.face);
    const mx = u.x + fx * 0.6 * sc, my = u.y + 0.82 * sc, mz = u.z + fz * 0.6 * sc, d = Math.hypot(e.x - u.x, e.z - u.z), ty = e.y + 0.5;
    if (held === 'keg') { this.shot(mx, my + 0.3, mz, e.x, ty, e.z, 0.35 + d / 12, 1.3, () => { this.explode(e.x, ty, e.z, 0.45); apply(); }, 0.1, 'keg'); return; }
    if (held === 'lance' || held === 'harpoon') { if (held === 'harpoon') { this.flash(mx, my, mz, 0.2); sfx.shot(); } this.shot(mx, my + (held === 'lance' ? 0.3 : 0), mz, e.x, ty, e.z, Math.max(0.12, d / 17), 0.25, apply, 1, 'bolt'); return; }
    if (held === 'cannon') { this.flash(mx, my + 0.2, mz, 0.5); this.puff(mx, my + 0.2, mz, '#dddddd', 7, 1.0, 0.9, 0.3); sfx.boom(); this.shot(mx, my + 0.2, mz, e.x, ty, e.z, Math.max(0.15, d / 16), 0.5, () => { this.explode(e.x, ty, e.z, 0.5); apply(); }, 0.13); return; }
    this.flash(mx, my, mz, held === 'blunderbuss' ? 0.4 : 0.24); this.puff(mx, my, mz, '#e6e6e6', held === 'blunderbuss' ? 5 : 2, 0.5, 0.5, 0.14); sfx.shot();
    this.shot(mx, my, mz, e.x, ty, e.z, Math.max(0.06, d / 34), 0.05, apply, 0.05, 'bullet');
  }
  /** Melee contact: splinters off a structure, a puff off a body. */
  hitFx(u, e, isAsset) {
    const k = isAsset ? 0.55 : 0.75, x = u.x + (e.x - u.x) * k, z = u.z + (e.z - u.z) * k, y = u.y + 0.7;
    if (isAsset) { this.debris(x, y, z, 3); sfx.hit(); } else this.puff(x, y, z, '#ffffff', 2, 0.5, 0.22, 0.09);
  }
  /** How each defence fires: projectile kind, speed and arc. */
  gunFire(a, best, bd) {
    const id = a.def.id, yaw = Math.atan2(best.x - a.x, best.z - a.z), big = a.r > 1 ? 1.7 : 1, hit = () => this.hurt(best, a.def.dmg);
    const mz = (len, h) => [a.x + Math.sin(yaw) * len * big, a.y + h * big, a.z + Math.cos(yaw) * len * big], ty = best.y + 0.45;
    const smoke = (m, n, s) => { this.flash(m[0], m[1], m[2], s); this.puff(m[0], m[1], m[2], '#e8e8e8', n, 0.7, 0.8, s * 0.7); };
    switch (id) {
      case 'cannon': case 'figurehead': { const m = mz(0.95, 0.55); smoke(m, 7, 0.45); sfx.boom(); this.shot(m[0], m[1], m[2], best.x, ty, best.z, bd / 17 + 0.1, 0.45, () => { this.puff(best.x, ty, best.z, '#ff9f1c', 3, 0.8, 0.3, 0.2); hit(); }, 0.15); break; }
      case 'swivel': { const m = mz(0.8, 0.95); smoke(m, 2, 0.22); sfx.shot(); this.shot(m[0], m[1], m[2], best.x, ty, best.z, Math.max(0.07, bd / 30), 0.05, hit, 0.06, 'bullet'); break; }
      case 'catapult': case 'trebuchet': sfx.hit(); this.later(0.16, () => { if (!a.alive) return; const m = mz(0.3, id === 'catapult' ? 1.5 : 2.0); this.shot(m[0], m[1], m[2], best.x, ty, best.z, 0.9 + bd / 22, id === 'catapult' ? 3 : 4.2, () => { this.debris(best.x, ty, best.z, 4); this.puff(best.x, ty, best.z, '#bbbbbb', 4, 1, 0.5, 0.25); sfx.boom(); hit(); }, id === 'catapult' ? 0.16 : 0.2, 'rock'); }); break;
      case 'ballista': case 'harpoon': { const m = mz(0.9, 0.8); sfx.shot(); this.shot(m[0], m[1], m[2], best.x, ty, best.z, Math.max(0.1, bd / 22), 0.15, hit, 1.3, 'bolt'); break; }
      case 'oilhose': { const m = mz(0.5, 0.75); this.shot(m[0], m[1], m[2], best.x, best.y + 0.1, best.z, 0.5, 1.0, () => { this.puff(best.x, best.y + 0.1, best.z, '#b8a13c', 4, 0.6, 0.6, 0.16); hit(); }, 0.08, 'glob'); break; }
      case 'tempest': this.flash(best.x, best.y + 1.2, best.z, 0.9); this.flash(best.x, best.y + 0.4, best.z, 0.6); this.puff(best.x, best.y + 0.3, best.z, '#b8a1ff', 5, 1.2, 0.4, 0.2); sfx.boom(); hit(); break;
      case 'kraken': this.later(0.12, () => { this.puff(best.x, best.y + 0.2, best.z, '#e8fbff', 8, 1.6, 0.5, 0.22); this.debris(best.x, best.y + 0.2, best.z, 3); sfx.boom(); hit(); }); break;
      default: if (a.def.range > 4) { const m = mz(0.5, 0.8); sfx.shot(); this.shot(m[0], m[1], m[2], best.x, ty, best.z, bd / 16 + 0.1, 0.5, hit, 0.1); } else { hit(); this.puff(best.x, best.y + 0.6, best.z, '#ffffff', 2, 0.5, 0.25, 0.1); }
    }
  }
  stepGuns(dt) {
    for (const a of this.assets) {
      if (a.shake > 0) a.shake -= dt;
      a.fireT = (a.fireT ?? 9) + dt;
      if (!a.alive || !a.def.dmg) continue;
      let best = null, bd = a.def.range;
      for (const u of this.units) if (u.team === 'A' && (u.state === 'fight' || u.state === 'transit')) { const d = Math.hypot(u.x - a.x, u.z - a.z); if (d < bd) { bd = d; best = u; } }
      a.active = best ? 1 : 0;
      if (best && a.def.range > 4) a.aim = Math.atan2(best.x - a.x, best.z - a.z);       // turrets track their target continuously
      a.cd -= dt; a.reload = 1 - Math.min(1, Math.max(0, a.cd / a.def.rate)); if (a.cd > 0) continue;
      if (best) { a.cd = a.def.rate * (0.8 + R() * 0.4); a.fireT = 0; this.gunFire(a, best, bd); }
      else if (a.def.range >= 9 && R() < 0.3) {                                          // nothing aboard yet: harass the raiders' ship
        a.cd = a.def.rate * 2; a.fireT = 0; const tx = this.A.wx0 + R() * (this.A.wx1 - this.A.wx0), tz = this.side * (this.ZA + (R() - 0.5) * this.A.B * 0.6);
        a.aim = Math.atan2(tx - a.x, tz - a.z);
        this.gunFire(a, { x: tx, y: 0.1, z: tz, state: 'dead' }, Math.hypot(tx - a.x, tz - a.z)); this.later(0.9, () => this.splash(tx, tz));
      } else a.cd = 0.5;
    }
    for (const t of this.traps) {
      if (t.trigT != null) t.trigT += dt;
      if (!t.armed) continue;
      for (const u of this.units) if (u.team === 'A' && u.state === 'fight' && Math.hypot(u.x - t.x, u.z - t.z) < 0.9) {
        t.armed = false; t.mesh.visible = true; t.trigT = 0; this.float(t.x, t.y + 1.3, t.z, `${icon('trap')}${t.def.name}`, this.spectate ? 'good' : 'bad'); this.feed(`${icon('trap')}<b>${t.def.name}</b> sprung`, this.spectate ? 'good' : 'bad');
        if (t.def.id === 'kegs') { this.explode(t.x, t.y + 0.4, t.z, 0.9); this.root.remove(t.mesh); }
        else if (t.def.id === 'smoke') { this.puff(t.x, t.y + 0.6, t.z, '#c9ced6', 14, 1.6, 2.2, 0.5); sfx.splash(); } else sfx.hit();
        for (const v of this.units) if (v.team === 'A' && v.state === 'fight' && Math.hypot(v.x - t.x, v.z - t.z) < 1.7) this.hurt(v, t.def.dmg);
        break;
      }
    }
  }
  later(t, fn) { (this.timers || (this.timers = [])).push({ t, fn }); }
  /** A deck section is captured once your pirates hold it with no defenders left in it. */
  stepZones(dt) {
    for (let i = 0; i < 3; i++) {
      if (this.captured[i]) continue;
      const z = this.zones[i]; let a = 0, d = 0;
      for (const u of this.units) if (u.state === 'fight' && u.x >= z.x0 - 0.01 && u.x <= z.x1 + 0.01) { if (u.team === 'A') a++; else d++; }
      this.capT[i] = a > 0 && d === 0 ? this.capT[i] + dt : 0;
      if (this.capT[i] > 1.5) {
        this.captured[i] = true;
        const mx = (z.x0 + z.x1) / 2, pole = new T.Group(); pole.position.set(mx, this.dY(mx), -this.side * (this.D.hw(mx) - 0.7));
        const p = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 2.2, 6), mat('#6b3a1a')); p.position.y = 1.1; pole.add(p);
        const f = new T.Mesh(new T.BoxGeometry(0.8, 0.5, 0.04), mat(this.atkColor)); f.position.set(0.42, 1.9, 0); pole.add(f); this.root.add(pole);
        this.float(mx, this.dY(mx) + 1.6, 0, 'Captured', (this.spectate ? 'bad' : 'good') + ' big');
        if (!this.spectate) { this.toast(`${z.name} captured`); sfx.coin(); } this.ztags[i].classList.add('done'); this.ztags[i].firstChild.innerHTML = icon('flag') + z.name;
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
  flash(x, y, z, size) { const mesh = new T.Mesh(SPH, new T.MeshBasicMaterial({ color: '#fff3b0', transparent: true })); mesh.position.set(x, y, z); mesh.scale.setScalar(size); this.root.add(mesh); this.parts.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0.09, max: 0.09, size, g: 0 }); }
  debris(x, y, z, n) {
    for (let i = 0; i < n; i++) { const mesh = new T.Mesh(CHIP, new T.MeshBasicMaterial({ color: i % 2 ? '#8a5a2b' : '#c98d4f', transparent: true })); mesh.position.set(x, y, z); mesh.rotation.set(R() * 3, R() * 3, R() * 3); this.root.add(mesh);
      this.parts.push({ mesh, vx: (R() - 0.5) * 3, vy: 1.5 + R() * 2, vz: (R() - 0.5) * 3, life: 0.7, max: 0.7, size: 0.5 + R() * 0.6, g: 9, spin: 8 }); }
  }
  puff(x, y, z, color, n, spread, life, size) {
    for (let i = 0; i < n; i++) {
      const mesh = new T.Mesh(SPH, new T.MeshBasicMaterial({ color, transparent: true })); mesh.position.set(x, y, z); mesh.scale.setScalar(size);
      this.root.add(mesh);
      this.parts.push({ mesh, vx: (R() - 0.5) * spread * 2, vy: R() * spread + 0.3, vz: (R() - 0.5) * spread * 2, life, max: life, size });
    }
  }
  explode(x, y, z, s) { this.shakeT = Math.max(this.shakeT || 0, 0.14 * s); this.puff(x, y, z, '#ff9f1c', 7, 2.2 * s, 0.5, 0.35 * s); this.puff(x, y, z, '#ffd60a', 4, 1.4 * s, 0.35, 0.3 * s); this.puff(x, y, z, '#555555', 6, 1.2 * s, 1.1, 0.4 * s); sfx.boom(); }
  splash(x, z) { this.puff(x, 0.2, z, '#e8fbff', 7, 1.6, 0.6, 0.22); sfx.splash(); }
  shot(x0, y0, z0, x1, y1, z1, dur, arc, hit, size = 0.14, kind = 'ball') {
    const mesh = kind === 'bolt' ? new T.Mesh(BOLT, WOODM) : new T.Mesh(SPH, kind === 'bullet' ? BULLET : kind === 'keg' ? WOODM : kind === 'rock' ? ROCK : kind === 'glob' ? GLOB : BALL);
    mesh.scale.setScalar(size); mesh.position.set(x0, y0, z0); this.root.add(mesh);
    this.shots.push({ mesh, x0, y0, z0, x1, y1, z1, dur, arc, hit, t: 0, kind });
  }
  shipShot(a, hit) {
    const x = clamp(a.x + R() * 4 - 2, this.A.wx0, this.A.wx1), z = this.railA(x);
    this.flash(x, DECK_Y - 0.9, z, 0.5); this.puff(x, DECK_Y - 0.9, z, '#eeeeee', 6, 1.1, 0.9, 0.34); sfx.boom(); this.aRoll = (this.aRoll || 0) + 0.02;   // fired from the gun deck; the hull rocks
    this.shot(x, DECK_Y - 0.9, z, a.x, a.y + 0.5, a.z, 0.55, 1.6, () => { this.puff(a.x, a.y + 0.6, a.z, '#ff9f1c', 4, 1.2, 0.35, 0.25); hit(); }, 0.17);
  }
  coinFly(a, n = 1) {
    v3.set(a.x, a.y + 0.8, a.z).project(this.camera);
    const sx = (v3.x + 1) / 2 * innerWidth, sy = (1 - v3.y) / 2 * innerHeight, tr = this.el.objv.getBoundingClientRect();
    for (let i = 0; i < n; i++) {
      const c = document.createElement('div'); c.className = 'fly'; c.innerHTML = icon('gold');
      c.style.transform = `translate(${sx + (R() - 0.5) * 30}px,${sy + (R() - 0.5) * 30}px)`; this.hud.appendChild(c);
      requestAnimationFrame(() => requestAnimationFrame(() => { c.style.transform = `translate(${tr.left + tr.width / 2}px,${tr.top}px) scale(.5)`; c.style.opacity = '0.2'; }));
      setTimeout(() => c.remove(), 750);
    }
    sfx.coin();
  }
  /** Event banner. Icon and tone are picked from the message. */
  toast(msg, secs = 2.6) {
    const t = this.el.toast, good = /captured|joins|destroyed|plundered|held|repelled|tide/i.test(msg), bad = /rally|wiped|fallen|incoming|horizon|time/i.test(msg);
    const ic = /captured/i.test(msg) ? 'flag' : /joins/i.test(msg) ? 'anchor' : /time/i.test(msg) ? 'clock' : /wiped|fallen|rally/i.test(msg) ? 'skull' : /held|repelled|tide/i.test(msg) ? 'shield' : /first mate/i.test(msg) ? 'parrot' : 'swords';
    t.innerHTML = icon(ic) + `<span>${msg}</span>`; t.className = 'banner glass show' + (good ? ' good' : bad ? ' bad' : ''); clearTimeout(this.toastT); this.toastT = setTimeout(() => t.classList.remove('show'), secs * 1000);
  }
  feed(html, cls = '') { const f = this.el.feed; if (!f) return; const d = document.createElement('div'); d.className = cls; d.innerHTML = html; f.appendChild(d); while (f.children.length > 5) f.firstChild.remove(); setTimeout(() => d.remove(), 4000); }
  /** Floating pop-up at a point in the world: damage, loot, knock-outs, captures. */
  float(x, y, z, html, cls = '') {
    if ((this.nFl || 0) > 14) return;
    v3.set(x, y, z).project(this.camera); if (v3.z > 1 || Math.abs(v3.x) > 1.05) return;
    const d = document.createElement('div'); d.className = 'fl ' + cls; d.innerHTML = html; d.style.transform = `translate(${((v3.x + 1) / 2 * innerWidth).toFixed(0)}px,${((1 - v3.y) / 2 * innerHeight).toFixed(0)}px) translate(-50%,-50%)`;
    this.hud.appendChild(d); this.nFl = (this.nFl || 0) + 1; setTimeout(() => { d.remove(); this.nFl--; }, 1000);
  }
  /** Hover card over any asset or pirate. */
  hover(e) {
    if (e.pointerType !== 'mouse' || this.phase === 'approach' || this.phase === 'intro' || this.drag || this.orbit.pts.size) return hideTip();
    let best = null, bd = 34; const W = innerWidth, H = innerHeight;
    const test = (o, x, y, z) => { v3.set(x, y, z).project(this.camera); if (v3.z > 1) return; const d = Math.hypot((v3.x + 1) / 2 * W - e.clientX, (1 - v3.y) / 2 * H - e.clientY); if (d < bd) { bd = d; best = o; } };
    for (const a of this.assets) if (a.alive) test({ a }, a.x, a.y + 0.6, a.z);
    for (const u of this.units) if (u.state !== 'dead' && u.state !== 'reserve') test({ u }, u.x, u.y + 0.6, u.z);
    if (!best) return hideTip();
    if (best.a) showTip(assetTip(best.a.def, { tier: best.a.tier, hp: best.a.hp / best.a.maxHp }), e.clientX, e.clientY, this.spectate ? '' : 'foe');
    else showTip(pirateTip(best.u.def, { lvl: best.u.tier + 1, hp: Math.max(0, best.u.hp / best.u.maxHp), note: best.u.foe ? 'Enemy' : best.u.ally ? 'Ally' : 'Your crew' }), e.clientX, e.clientY, best.u.foe ? 'foe' : '');
  }


  // ---------- frame ----------
  update(dtReal) {
    let dt = Math.min(dtReal, 0.1) * this.speed;
    while (dt > 0) { const h = Math.min(dt, 0.05); this.step(h); dt -= h; }
    this.render(dtReal);
  }
  step(dt) {
    if (this.phase === 'assess') { this.stepFx(dt); return; }
    if (this.phase === 'approach') { this.apT += dt; if (this.spectate && this.apT > 1.4) this.chooseSide(R() < 0.5 ? 1 : -1); return; }
    if (this.phase === 'intro') {
      this.intro -= dt;
      const p = 1 - Math.max(0, this.intro) / 3.6, e = 1 - Math.pow(1 - p, 3), sm = p * p * (3 - 2 * p);
      this.aShip.position.x = this.startX * (1 - e); this.aShip.position.z = this.side * this.ZA * sm; this.aShip.rotation.y = -this.side * 0.3 * Math.sin(Math.PI * p);
      if (this.intro <= 0) {
        this.phase = 'fight'; this.aShip.position.set(0, 0, this.side * this.ZA); this.aShip.rotation.y = 0; this.el.bottom.style.display = '';
        if (!this.spectate) this.sel = this.hand[0];
        this.toast(this.spectate ? 'Boarders incoming!' : 'Drag your crew onto your deck to send them over!');
      }
      return;
    }
    if (this.phase === 'over') { this.overT -= dt; if (this.overT <= 0) { this.phase = 'assess'; this.el.bottom.style.display = 'none'; this.el.tags.style.display = 'none'; Object.assign(this.orbit, { az: (this.side > 0 ? Math.PI : 0) + 0.6, pol: 0.9, r: this.LM * (this.portrait ? 1.8 : 1.15) }); this.orbit.target.z = 0; this.orbit.target.y = 1; this.cfg.onEnd(this); } this.stepFx(dt); return; }
    this.t += dt; this.coinCd -= dt;
    if (this.timers) for (let i = this.timers.length - 1; i >= 0; i--) { const k = this.timers[i]; k.t -= dt; if (k.t <= 0) { this.timers.splice(i, 1); k.fire ? k.fire() : k.fn(); } }
    if (this.phase === 'fight') { this.directorTick(dt); this.botDeploy(dt); }
    else if (this.phase === 'closing') this.closingTick();
    else if (this.phase === 'surge') {
      if (!this.units.some(u => u.team === 'A' && u.state !== 'dead')) this.finish(1.8, this.spectate ? 'Boarders repelled  -  your ship held!' : 'Boarding party wiped out!');
    }
    for (const p of this.planks) if (p.t >= 0 && p.t < 1) { p.t = Math.min(1, p.t + dt / 1.2); p.mesh.scale.z = p.t; p.mesh.position.z = p.za - this.side * p.len * p.t / 2; }
    for (const u of this.units) this.stepUnit(u, dt);
    this.separate(); this.stepGuns(dt); this.stepZones(dt); this.stepFx(dt);
  }
  stepFx(dt) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]; s.t += dt / s.dur; const p = Math.min(1, s.t);
      v3.set(s.x0 + (s.x1 - s.x0) * p, s.y0 + (s.y1 - s.y0) * p + Math.sin(Math.PI * p) * s.arc, s.z0 + (s.z1 - s.z0) * p);
      if (s.kind === 'bolt') s.mesh.lookAt(v3); else if (s.kind === 'keg' || s.kind === 'rock') s.mesh.rotation.x += dt * 9;
      s.mesh.position.copy(v3);
      if (p >= 1) { this.root.remove(s.mesh); this.shots.splice(i, 1); s.hit && s.hit(); }
    }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]; p.life -= dt;
      p.mesh.position.x += p.vx * dt; p.mesh.position.y += p.vy * dt; p.mesh.position.z += p.vz * dt; p.vy -= dt * (p.g ?? 1.5); if (p.spin) p.mesh.rotation.x += dt * p.spin;
      const k = Math.max(0, p.life / p.max); p.mesh.material.opacity = k; p.mesh.scale.setScalar(p.size * (1.6 - k * 0.6));
      if (p.life <= 0) { this.root.remove(p.mesh); p.mesh.material.dispose(); this.parts.splice(i, 1); }
    }
    for (let i = this.units.length - 1; i >= 0; i--) { const u = this.units[i]; if (u.state === 'dead' && u.deadT > 2.6) { this.root.remove(u.mesh); u.tag?.remove(); this.units.splice(i, 1); } }
    if (this.fallingMast && this.fallingMast.rotation.x < 1.45) this.fallingMast.rotation.x += dt * (0.3 + this.fallingMast.rotation.x * 2);
  }
  /** Camera per screen: approach (top-down), first boarding (down the gap), overwatch (orbit), focused (follow), assessment (slow circle). */
  applyCam(dt, snap) {
    let p;
    if (this.phase === 'approach') p = [this.startX - this.LM * (this.portrait ? 1.5 : 0.8), this.LM * (this.portrait ? 2.6 : 1.35), 0, this.startX * 0.32, 0, 0];
    else if (this.phase === 'intro') { const z = this.side * this.ZA / 2; p = [-(this.D.L / 2 + 11), 5.6, z, this.D.L * 0.3, 3.6, z]; }
    else if (this.follow && this.follow.state !== 'dead') {
      const u = this.follow; let da = u.face - this.fAng; da = Math.atan2(Math.sin(da), Math.cos(da)); this.fAng += da * Math.min(1, dt * 2.5);
      const sx = Math.sin(this.fAng), sz = Math.cos(this.fAng);
      const back = this.portrait ? 6 : 5, up = this.portrait ? 3.6 : 2.9;
      p = [u.x - sx * back, u.y + up, u.z - sz * back, u.x + sx * 3, u.y + 0.7, u.z + sz * 3];
    } else { if (this.phase === 'assess') this.orbit.az += dt * 0.12; p = this.orbit.pose(); }
    const k = snap || 1 - Math.exp(-dt * (this.phase === 'intro' ? 1.6 : 3.2));
    this.cp.x += (p[0] - this.cp.x) * k; this.cp.y += (p[1] - this.cp.y) * k; this.cp.z += (p[2] - this.cp.z) * k;
    this.cl.x += (p[3] - this.cl.x) * k; this.cl.y += (p[4] - this.cl.y) * k; this.cl.z += (p[5] - this.cl.z) * k;
    this.camera.position.copy(this.cp); this.camera.lookAt(this.cl);
    if (this.shakeT > 0) { this.shakeT -= dt; const q = this.shakeT * 1.1; this.camera.position.x += (R() - 0.5) * q; this.camera.position.y += (R() - 0.5) * q; this.camera.position.z += (R() - 0.5) * q; }
  }
  render(dt) {
    const now = performance.now() / 1000, adt = Math.min(dt, 0.1) * this.speed;
    for (const u of this.units) {
      const m = u.mesh;
      const a = u.anim, sc = m.scale.x;
      a.phase += Math.hypot(u.x - u.lx, u.z - u.lz) * 4.3 / sc; u.lx = u.x; u.lz = u.z;      // stride follows distance covered, so feet don't slide
      a.t += adt; a.hit = Math.max(0, a.hit - adt * 4); u.landT += adt;
      let act = 'idle';
      if (u.state === 'dead') { act = 'dead'; a.t = u.deadT; }
      else if (u.state === 'swim') act = 'swim';
      else if (u.state === 'transit') { act = { plank: 'plank', grapple: 'grapple', swing: 'swing', cannon: 'fly' }[u.tr.kind] || 'swing'; a.q = Math.min(1, u.tr.t); }
      else if (u.state === 'walk') act = 'run';
      else if (u.state === 'fight') {
        if (u.atk) { act = 'attack'; a.q = u.atk.t / u.atk.dur; a.kind = u.atkInfo.kind; }
        else if (u.moving) act = 'walk';
        else if (u.landT < 0.4) { act = 'land'; a.q = u.landT / 0.4; }
        else act = this.cheer === u.team && (this.phase === 'over' || this.phase === 'assess') ? 'cheer' : 'guard';
      }
      a.act = act; a.moving = u.moving;
      m.position.set(u.x, u.state === 'swim' ? -0.3 + Math.sin(now * 6) * 0.06 : u.state === 'dead' && u.deadT > 2.0 ? u.y - (u.deadT - 2.0) * 0.9 : u.y, u.z);
      let dr = u.face - m.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); m.rotation.y += dr * Math.min(1, adt * 11);
      animatePirate(m, a, adt);
    }
    for (const a of this.assets) if (a.alive) animateAsset(a.mesh, a.def.id, a, now, adt);
    for (const t of this.traps) if (t.mesh.visible && t.mesh.parent) animateAsset(t.mesh, t.def.id, t, now, adt);
    this.dShip.userData.masts.forEach((mm, i) => { if (mm !== this.fallingMast) mm.rotation.z = Math.sin(now * 0.8 + i) * 0.008; });
    if (this.phase === 'intro' && R() < 0.5) { const sx = this.aShip.position.x - this.A.L / 2, sz = this.aShip.position.z; this.puff(sx, 0.15, sz + (R() - 0.5) * 2, '#e8fbff', 1, 0.5, 0.9, 0.22); this.puff(sx + this.A.L, 0.2, sz + (R() - 0.5) * 3, '#e8fbff', 1, 0.7, 0.6, 0.18); }
    this.aRoll = (this.aRoll || 0) * Math.max(0, 1 - adt * 5);
    if (this.allyBoat) this.allyBoat.position.y = -0.3 + Math.sin(now * 1.4) * 0.12;
    this.aShip.position.y = Math.sin(now * 0.9) * 0.05; this.aShip.rotation.x = Math.sin(now * 0.7) * 0.012 + this.aRoll * this.side;
    // placement zones glow while a card is in hand
    if (this.ownMesh) {
      const on = this.phase === 'fight' && !this.spectate && this.sel && this.sel.n > 0, bs = on && this.sel.key === 'broadside', op = 0.2 + Math.sin(now * 5) * 0.08;
      this.ownMesh.visible = on && !bs; this.ownMesh.material.opacity = op;
      this.aimMesh.visible = !!bs; this.aimMesh.material.opacity = op;
      this.zoneMesh.forEach((m, i) => { m.visible = on && !bs && this.captured[i]; m.material.opacity = op; });
    }
    this.applyCam(dt);
    this.renderHud();
  }
  renderHud() {
    const { el, cfg } = this, o = cfg.outcome, W = innerWidth, H = innerHeight;
    const left = Math.max(0, o.duration - this.t), s = Math.ceil(left);
    el.timer.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    el.timer.classList.toggle('low', left < 10);
    const nA = this.aliveA(), nD = this.units.filter(u => u.team === 'D' && u.state !== 'dead').length;
    const set = (e, h) => { if (e._h !== h) { e._h = h; e.innerHTML = h; } };
    set(this.spectate ? el.foe : el.me, icon('swords') + nA); set(this.spectate ? el.me : el.foe, icon('shield') + nD);
    const prog = Math.min(this.f, this.progress()), ended = this.phase === 'over' || this.phase === 'assess' || this.phase === 'surge';
    if (this.mode === 'pillage') {
      const gold = ended ? o.payout : Math.min(o.payout, Math.round(prog * 2 * cfg.wager)), net = gold - cfg.wager;
      el.objl.textContent = 'Booty'; el.objbar.style.width = (prog * 100).toFixed(1) + '%';
      set(el.objv, `${icon('gold')}${net >= 0 ? '+' : '-'}${Math.abs(net)}`); el.objv.className = 'b-obj-val ' + (net >= 0 ? 'pos' : 'neg');
    } else {
      el.objl.textContent = this.spectate ? 'Your bridge' : 'Enemy bridge'; el.objbar.style.width = ((1 - prog) * 100).toFixed(1) + '%';
      set(el.objv, Math.ceil((1 - prog) * 100) + '%');
    }
    const focused = !!this.follow, lm = focused ? 'name' : 'plain';
    if (lm !== this.labelMode) { this.labelMode = lm; for (const a of this.assets) { a.tlabel.innerHTML = a.labels[lm]; a.tlabel.style.display = a.labels[lm] ? '' : 'none'; } el.over.style.display = focused ? '' : 'none'; }
    const put = (tag, x, y, z) => { v3.set(x, y, z).project(this.camera); const show = v3.z < 1 && Math.abs(v3.x) < 1.1; tag.style.display = show ? '' : 'none'; if (show) tag.style.transform = `translate(${((v3.x + 1) / 2 * W).toFixed(1)}px,${((1 - v3.y) / 2 * H).toFixed(1)}px) translate(-50%,-100%)`; return show; };
    const live = this.phase !== 'approach' && this.phase !== 'intro';
    for (const a of this.assets) {
      if (!a.alive) continue;
      const want = live && (focused || this.mode === 'pillage' || a.isBridge || a.hp < a.maxHp);
      if (!want) { a.tag.style.display = 'none'; } else if (put(a.tag, a.x, a.y + (a.isBridge ? 2.9 : 1.5), a.z)) a.tbar.style.width = (a.hp / a.maxHp * 100).toFixed(0) + '%';
      a.mesh.position.x = a.x + (a.shake > 0 ? (R() - 0.5) * 0.08 : 0);
    }
    el.tags.classList.toggle('far', !focused && this.orbit.r > 34);
    for (const u of this.units) {
      if (!u.tag) {                                                         // name, level and health over every head; enemies in red
        u.foe = this.spectate ? u.team === 'A' : u.team === 'D';
        const tg = document.createElement('div'); tg.className = 'utag' + (u.foe ? ' foe' : u.ally ? ' ally' : '');
        tg.innerHTML = `<span>${PIRATE[u.type].upgrades[u.tier - 1] || PIRATE[u.type].name}<em>${u.tier + 1}</em></span><div class="tbar"><i></i></div>`;
        el.tags.appendChild(tg); u.tag = tg; u.tbar = tg.querySelector('i');
      }
      if (!live || u.state === 'dead' || u.state === 'reserve') { u.tag.style.display = 'none'; continue; }
      if (put(u.tag, u.x, u.y + (u.mesh.userData.rig?.type === 'parrot' ? 1.55 : 1.3 * u.mesh.scale.x), u.z)) u.tbar.style.width = Math.max(0, u.hp / u.maxHp * 100).toFixed(0) + '%';
    }
    this.zones.forEach((z, i) => {                                           // capture progress over each deck section
      const t = this.ztags[i], show = live && (this.captured[i] ? (!this.spectate && this.sel && !this.sel.item) : this.capT[i] > 0);
      if (!show) { t.style.display = 'none'; return; }
      const mx = (z.x0 + z.x1) / 2; if (put(t, mx, this.dY(mx) + 0.4, 0)) t.querySelector('i').style.width = Math.min(100, this.capT[i] / 1.5 * 100).toFixed(0) + '%';
    });
    if (!this.spectate) {
      const key = this.hand.map(c => c.n).join() + (this.sel?.key || '');
      if (key !== this.deckKey) {
        this.deckKey = key;
        el.deck.innerHTML = this.hand.map(c => {
          const p = c.item ? null : PIRATE[c.type];
          return `<button data-k="${c.key}" class="${c === this.sel ? 'on' : ''} ${c.n <= 0 ? 'out' : ''} ${c.item ? 'item' : ''}">${p ? thumbImg('p', c.type) : `<span class="di">${icon(c.icon)}</span>`}<b>${p ? p.name.split(' ').slice(-1)[0] : c.name}</b><em>${c.n}</em></button>`; }).join('');
        const sc = this.sel;
        el.hint.textContent = !sc ? 'Tap a pirate to follow them' : sc.item ? sc.desc : 'Drag onto your deck or a captured section';
      }
    }
  }
  dispose() {
    this.orbit.dispose(); this.world.scene.remove(this.root); hideTip();
    this.canvas.removeEventListener('pointermove', this.onHover); this.canvas.removeEventListener('pointerleave', this.onLeave); this.hud.innerHTML = ''; clearTimeout(this.toastT);
    this.phase = 'assess'; this.disposed = true;
  }
}
