// Real-time 3D battle.
// Flow: approach (pick port / starboard) -> first boarding -> fight (overwatch / focused cameras) -> damage assessment.
// The player drags troops and items from a deck onto their own ship or captured deck sections; each troop's
// archetype decides how it boards and what it goes for.
//
// The fight is staged around a pre-drawn outcome (see outcome.js). A hidden "director" scales damage on both
// sides, tops up with ship cannon fire and, when the planned end arrives, closes the fight out, so the final
// booty always equals the drawn payout.
import { T, makePirate, makeAsset, makeRubble, DECK_Y, mat } from './models.js';
import { shipSpec, buildShip, makeBridge, entryPos, sizeOf, clampDeck, cellsMesh, faceOut, fixedObstacles } from './ships.js';
import { steerMove, pushOut, blocked } from './nav.js';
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
// Where each weapon's shot leaves it: [part, x, y, z] in that part's local space.
const MUZZLE = { swivel: ['barrel', 0, 0, 0.74], cannon: ['barrel', 0, 0, 0.9], figurehead: ['barrel', 0, 0, 0.55], ballista: ['turret', 0, 0.14, 0.98], harpoon: ['turret', 0, 0.02, 1.18], catapult: ['arm', 0, 0.06, -0.93], trebuchet: ['arm', 0, -0.44, -0.68], oilhose: ['nozzle', 0, 0.12, 0.26] };
const GUN_LEN = { pistol: 0.22, musket: 0.72, blunderbuss: 0.4, harpoon: 0.5, scope: 0.3 };
const vA = new T.Vector3(), vD = new T.Vector3(), vM = new T.Vector3();
const COLS = {}, col = (h) => COLS[h] || (COLS[h] = new T.Color(h));
const RING = new T.RingGeometry(0.78, 1, 28).rotateX(-Math.PI / 2), PLANK = new T.BoxGeometry(1.1, 0.1, 0.26), TRACER = new T.MeshBasicMaterial({ color: '#ffe9a0', transparent: true, blending: T.AdditiveBlending, depthWrite: false });
const es = (q) => { q = Math.min(1, Math.max(0, q)); return q * q * (3 - 2 * q); };
const SPH = new T.SphereGeometry(1, 8, 6), BALL = new T.MeshBasicMaterial({ color: '#1b1b1f' });
const CHIP = new T.BoxGeometry(0.16, 0.04, 0.07), BOLT = new T.BoxGeometry(0.05, 0.05, 0.9), WOODM = new T.MeshBasicMaterial({ color: '#7a5230' }), BULLET = new T.MeshBasicMaterial({ color: '#fff3b0' }), ROCK = new T.MeshBasicMaterial({ color: '#6b6f76' }), GLOB = new T.MeshBasicMaterial({ color: '#b8a13c' });

export class Battle {
  constructor(world, camera, canvas, hud, cfg) {
    Object.assign(this, { world, camera, canvas, hud, cfg });
    const o = cfg.outcome;
    this.mode = o.mode; this.f = o.f; this.side = 1; this.spectate = !!cfg.spectate;
    this.t = 0; this.speed = cfg.speed || 1; this.k = 1; this.d = 1; this.apT = 0;
    this.phase = 'approach'; this.units = []; this.assets = []; this.traps = []; this.shots = []; this.parts = []; this.smolder = [];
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
    this.dShip = buildShip(cfg.defender.palette, cfg.defender.level, { sails: 'set', mastOpacity: 0.999 }); root.add(this.dShip);
    this.aShip = buildShip(cfg.attacker.palette, cfg.attacker.level, { sails: 'set', mastOpacity: 0.999 }); this.aShip.position.set(this.startX, 0, 0); root.add(this.aShip);
    const D = this.D, lay = cfg.defender.layout;
    const add = (def, pos, weight, r = 0.7, mesh = null) => {
      if (!mesh) { mesh = makeAsset(def.model, cfg.defender.palette); mesh.position.set(pos.x, pos.y, pos.z); mesh.rotation.y = faceOut(pos.z); if (r > 1) mesh.scale.setScalar(1.7); }
      this.dShip.add(mesh);
      const a = { def, name: def.name, x: pos.x, y: pos.y, z: pos.z, r, hp: def.hp, maxHp: def.hp, weight, mesh, alive: true, cd: 1 + R() * 2, isBridge: def.id === 'bridge' };
      this.assets.push(a); return a;
    };
    this.bridge = add(BRIDGE, { x: D.bridge.x, y: DECK_Y + D.deckH(D.bridge.x), z: 0 }, BRIDGE.weight, 1.9, makeBridge(cfg.defender.palette, cfg.defender.level));
    this.mastA = add(MAINMAST, { x: D.mastPos[0].x, y: DECK_Y + D.deckH(D.mastPos[0].x), z: 0 }, MAINMAST.weight, 0.6);
    for (const e of lay) { const def = ASSET[e.id]; if (def.kind !== 'trap') add(def, entryPos(D, e), (0.6 + goldValue(def.cost, def.cur) / 4), sizeOf(e.id) > 1 ? 1.3 : 0.7); }
    // colliders on the defender's deck
    this.obsD = fixedObstacles(D);
    for (const a of this.assets) if (!a.isBridge && a !== this.mastA) { a.ob = { x: a.x, z: a.z, r: a.r > 1 ? 0.86 : 0.42 }; this.obsD.push(a.ob); }
    this.freeD = this.dCells.filter(c => !this.obsD.some(o => Math.hypot(o.x - c.x, o.z - c.z) < o.r + 0.3));
    // the attacker's own deck keeps its bridge and everything built on it: cover, obstacles and working guns
    const A = this.A, apal = cfg.attacker.palette; this.own = [];
    this.aShip.add(makeBridge(apal, cfg.attacker.level));
    for (const e of cfg.attacker.layout || []) {
      const def = ASSET[e.id]; if (def.kind === 'trap') continue;
      const q = entryPos(A, e), big = sizeOf(e.id) > 1, mesh = makeAsset(def.id, apal); mesh.position.set(q.x, q.y + 0.02, q.z); if (big) mesh.scale.setScalar(1.7); this.aShip.add(mesh);
      this.own.push({ def, mesh, lx: q.x, lz: q.z, x: q.x, z: q.z, y: q.y, r: big ? 0.86 : 0.42, fireT: 9 });
    }
    this.ports = []; for (let x = A.qdX - 1.5; x < A.x0 + A.L * 0.8; x += 2) this.ports.push(x);       // gun-deck ports along the hull
    const tw = this.assets.reduce((s, a) => s + a.weight, 0);
    for (const a of this.assets) a.value = a.weight / tw;
    for (const e of lay.filter(e => ASSET[e.id].kind === 'trap')) {   // hidden until sprung
      const id = e.id, tp = entryPos(D, e);
      const mesh = makeAsset(ASSET[id].model); mesh.visible = false; this.dShip.add(mesh);
      const t = { def: ASSET[id], x: tp.x, z: tp.z, y: tp.y, armed: true, mesh };
      mesh.position.set(t.x, t.y + 0.02, t.z); this.traps.push(t);
    }
    // the deck: troops grouped by type, plus items
    const youAttack = !this.spectate, by = new Map();
    for (const c of cfg.attacker.crew) { const h = by.get(c.type) || { key: c.type, type: c.type, tier: c.tier || 0, n: 0, per: PIRATE[c.type].pair ? 2 : 1 }; h.n++; by.set(c.type, h); }
    this.hand = [...by.values(), ...ITEMS.map(i => ({ ...i, item: true }))];
    this.atkColor = youAttack ? TEAM.you : TEAM.foe;
    this.totalA = cfg.attacker.crew.reduce((n, c) => n + (PIRATE[c.type].pair ? 2 : 1), 0);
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
    this.side = s; this.phase = 'intro'; this.intro = 4.8; this.cfg.onEvent?.('side');
    // own-deck objects in battle coordinates; guns turn to face the enemy
    for (const o of this.own) { o.z = o.lz + s * this.ZA; o.mesh.rotation.y = s > 0 ? Math.PI : 0; }
    this.obsA = [...fixedObstacles(this.A).map(o => ({ ...o, z: o.z + s * this.ZA })), ...this.own];
    this.ownGuns = this.own.filter(o => o.def.kind === 'gun' && o.def.range > 4 && MUZZLE[o.def.id]);
    this.el.appr.style.display = 'none'; sfx.click();
    this.planks = [this.pLo + 0.4, (this.pLo + this.pHi) / 2, this.pHi - 0.4].map(x0 => {
      const x = this.clearX(x0, (q) => this.railA(q) + s * 0.4);
      const za = this.railA(x) + s * 0.5, zd = this.railD(x) - s * 0.5, len = Math.abs(za - zd);
      const p = new T.Mesh(new T.BoxGeometry(0.8, 0.09, len), mat('#e3b577')); p.position.set(x, DECK_Y + 0.62, za); p.visible = false; this.root.add(p);
      return { x, mesh: p, t: -1, za, len };
    });
    const own = cellsMesh([...this.A.cells.values()].filter(c => !c.res), '#4dff88');
    this.zoneMesh = this.zones.map(z => cellsMesh([...this.D.cells.values()].filter(c => c.x >= z.x0 && c.x < z.x1), '#4dff88'));
    this.ownMesh = own; this.aimMesh = cellsMesh([...this.D.cells.values()], '#ff5a5f');
    for (const m of [this.aimMesh, ...this.zoneMesh]) { m.visible = false; this.dShip.add(m); }
    own.visible = false; this.aShip.add(own);
    Object.assign(this.orbit, { az: (s > 0 ? 0 : Math.PI) + (this.portrait ? 1.0 : 0.3) }); this.orbit.target.z = s * this.ZA * 0.18;
    this.toast(this.spectate ? 'Sails on the horizon!' : (s > 0 ? 'Coming alongside to starboard...' : 'Coming alongside to port...'));
  }

  addUnit(team, c, pos, state, color, ally = false, variant = 0) {
    const def = PIRATE[c.type], mult = (1 + 0.25 * (c.tier || 0)) * (def.pair ? 0.72 : 1);        // a pair shares one card, so each is a bit lighter
    const mesh = makePirate(def.look, color, variant); this.root.add(mesh);
    const u = { team, def, type: c.type, tier: c.tier || 0, hp: def.hp * mult, maxHp: def.hp * mult, dmg: def.dmg * mult, x: pos.x, z: pos.z, y: DECK_Y + 0.06, mesh, state, cd: R(), think: 0, ally,
      face: 0, moving: false, lx: pos.x, lz: pos.z, landT: 9, bias: R() < 0.5 ? 1 : -1, hunt: R() < 0.5, slot: null,
      anim: { act: 'idle', t: R() * 9, phase: R() * 6, q: 0, hit: 0, seed: R() * 9, armed: true }, atkInfo: attackInfo(mesh.userData.held?.R) };
    mesh.rotation.y = team === 'A' ? Math.PI : 0;
    this.units.push(u); return u;
  }
  spawnDefender(initial) {
    if (this.defReserve <= 0) return;
    this.defReserve--;
    const c = this.defPool[Math.floor(R() * this.defPool.length)];
    const pc = this.freeD[Math.floor(R() * this.freeD.length)] || this.dCells[0], post = { x: pc.x, z: pc.z }, hx = this.D.hatch.x;
    const u = this.addUnit('D', c, initial ? post : { x: hx, z: (R() - 0.5) }, 'fight', this.defColor);
    u.hp = u.maxHp = u.maxHp * 1.6;
    u.post = post;
    if (u.def.pair) { const b = this.addUnit('D', c, { x: u.x + 0.5, z: u.z + 0.3 }, 'fight', this.defColor, false, 1); b.hp = b.maxHp = b.maxHp * 1.6; b.post = { x: post.x + 0.8, z: post.z }; b.bro = u; u.bro = b; }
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
      a.labels = { name: `${a.name} · T${a.tier}`, plain: this.mode === 'pillage' ? `${icon('gold')}${this.money(Math.max(1, Math.round(a.value * 2 * cfg.wager)))}` : a.isBridge ? `${icon('flag')}Bridge` : '' };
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
    const pair = PIRATE[card.type].pair, made = [];
    for (let i = 0; i < (pair ? 2 : 1); i++) {
      const ox = pair ? (i ? 0.38 : -0.38) : 0, u = this.addUnit('A', card, { x: x + ox, z }, 'reserve', this.atkColor, false, i); made.push(u);
      this.puff(x + ox, DECK_Y + 0.5 + (zn === 'own' ? this.A : this.D).deckH(x), z, '#ffffff', 5, 0.7, 0.45, 0.22);
      if (zn === 'own') { const q = clampDeck(this.A, { x: x + ox, z: z - s * this.ZA }); u.x = q.x; u.z = q.z + s * this.ZA; pushOut(u, this.obsA); u.y = this.aY(u.x); this.deploy(u, u.def.board); }
      else { const q = clampDeck(this.D, { x: x + ox, z }); pushOut(q, this.obsD); u.state = 'transit'; u.tr = { x0: this.A.mastPos[0].x, z0: s * this.ZA, x1: q.x, z1: q.z, dur: 0.9 + i * 0.25, t: 0, arc: 2.6, kind: 'swing', y0: DECK_Y + 5 }; }
    }
    if (pair) { made[0].bro = made[1]; made[1].bro = made[0]; }
  }
  useItem(card, x, z) {
    if (card.key === 'broadside') {
      for (let i = 0; i < 3; i++) setTimeout(() => {
        if (this.phase !== 'fight') return;
        const tx = x + (R() - 0.5) * 1.6, tz = z + (R() - 0.5) * 1.6, ty = this.dY(tx);
        this.shipFire(tx, ty + 0.2, tz, () => {
          this.explode(tx, ty + 0.4, tz, 0.7);
          for (const a of this.assets) if (a.alive && Math.hypot(a.x - tx, a.z - tz) < 1.5 + a.r) this.assetDamage(a, 55);
          for (const u of this.units) if (u.team === 'D' && u.state === 'fight' && Math.hypot(u.x - tx, u.z - tz) < 1.6) this.hurt(u, 45);
        });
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
    this.float(a.x, a.y + 1.4, a.z, this.mode === 'pillage' && !mine ? `${icon('gold')}+${this.money(Math.max(1, Math.round(a.value * 2 * this.cfg.wager)))}` : 'Destroyed', (mine ? 'bad' : 'gold') + ' big'); this.feed(`${icon('bomb')}<b>${a.name}</b> destroyed`, mine ? 'bad' : 'good');
    this.dShip.remove(a.mesh); if (a.ob) a.ob.dead = true;
    const rub = makeRubble(); rub.position.set(a.x, a.y, a.z); if (a.isBridge) rub.scale.setScalar(2.4); this.dShip.add(rub);
    this.explode(a.x, a.y + 0.6, a.z, a.isBridge ? 2.4 : 1.1); this.smolder.push({ x: a.x, y: a.y, z: a.z, t: a.isBridge ? 30 : 9, s: a.isBridge ? 1.8 : 0.9 });
    if (a.isBridge) for (let i = 0; i < 3; i++) this.later(0.15 + i * 0.18, () => this.explode(a.x + (R() - 0.5) * 2.4, a.y + 0.5 + R() * 1.4, a.z + (R() - 0.5) * 2.4, 1.2));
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
    const o = this.cfg.outcome, kind = o.endKind;
    if (kind === 'stifle') {
      this.phase = 'surge'; this.surge = true; this.d = 3;
      this.toast(this.spectate ? 'Your crew turns the tide!' : 'The defenders rally!');
      this.defReserve += 4; for (let i = 0; i < 4; i++) this.spawnDefender(false);
      let n = 0;
      for (const u of this.units) if (u.team === 'A' && u.state !== 'dead') u.doom = 0.6 + (n++) * 0.45 + R() * 0.5;
    } else {
      const win = kind === 'win';
      const msg = this.spectate ? (win ? 'Your bridge has fallen!' : 'Your ship held!') :
        win ? (this.mode === 'pillage' ? 'Ship plundered clean!' + (o.bonus > 0 ? `  Captain's hoard: +${this.money(o.bonus)}` : '') : `Bridge destroyed!  Captain's chest: ${this.money(o.payout)}`) : 'Time\'s up  -  back to the ship!';
      this.finish(win ? 7.6 : 2.4, msg);
      if (win) this.startSink();
    }
  }
  /** She's finished: the crew get clear while she burns, blows apart and goes under. */
  startSink() {
    const s = this.side, mine = [], D = this.D;
    this.sink = { t: 0, next: 0.2, fa: 0, sp: 0, fires: Array.from({ length: 8 }, () => [(R() - 0.5) * D.L * 0.8, DECK_Y + 0.3 + R() * 1.6, (R() - 0.5) * D.B * 0.55]) };
    this.smolder.length = 0; this.el.tags.style.display = 'none'; this.el.bottom.style.display = 'none';
    for (const p of this.planks) p.mesh.visible = false;
    for (const u of this.units) { if (u.tr?.line) { this.root.remove(u.tr.line); u.tr.line = null; } if (u.team === 'A' && u.state !== 'dead' && !(u.ally && u.state === 'reserve')) mine.push(u); }
    mine.forEach((u, i) => {                                         // boarders swing home to a spot along their own rail
      u.atk = null; u.doom = null;
      const hx = clamp((mine.length > 1 ? i / (mine.length - 1) - 0.5 : 0) * this.A.L * 0.55 + (R() - 0.5), this.pLo, this.pHi), q = clampDeck(this.A, { x: hx, z: -s * this.A.hw(hx) * (0.25 + R() * 0.4) });
      if (u.state === 'walk' || u.state === 'reserve' || u.state === 'wait') { u.state = 'home'; u.face = s > 0 ? Math.PI : 0; return; }
      u.ret = { delay: 0.15 + Math.min(i * 0.17, 1.5) + R() * 0.2, t: 0, dur: 1.25 + R() * 0.3, hx: q.x, hz: q.z + s * this.ZA, arc: 2.2 + R() * 0.8 };
    });
    for (const u of this.units) if (u.team === 'D' && u.state !== 'dead')                                             // her crew take to the water on the far side
      u.ret = { delay: 0.3 + R() * 1.7, t: 0, dur: 0.8, dive: true, tx: u.x + (R() - 0.5) * 3, tz: -s * (D.hw(u.x) + 1.6 + R() * 3), arc: 1.5 };
    Object.assign(this.orbit, { pol: 0.98, r: this.LM * (this.portrait ? 1.75 : 1.15) + 5 }); this.orbit.target.z = s * this.ZA * 0.3;
    this.sinkToast = false;
  }
  stepSink(dt) {
    const k = this.sink, s = this.side, D = this.D, M = this.dShip.matrix; k.t += dt;
    const at = (p) => v3.set(p[0], p[1], p[2]).applyMatrix4(M);
    if (!this.sinkToast && k.t > 1.5) { this.sinkToast = true; this.toast(this.spectate ? 'Abandon ship!' : 'She\'s going down!', 4); }
    for (const u of this.units) {
      const r = u.ret; if (!r) continue;
      if (r.delay > 0) { r.delay -= dt; if (r.delay <= 0) { r.from = u.mesh.position.clone(); u.state = r.dive ? 'dive' : 'retreat'; u.atk = null; u.face = r.dive ? (s > 0 ? Math.PI : 0) : (s > 0 ? 0 : Math.PI); } continue; }
      r.t += dt / r.dur;
      if (r.t >= 1) {
        u.ret = null;
        if (r.dive) { u.state = 'swim'; u.x = r.tx; u.z = r.tz; this.spout(r.tx, r.tz, 0.6); }
        else { u.state = 'home'; u.x = r.hx; u.z = r.hz; u.y = this.aY(r.hx); u.face = s > 0 ? Math.PI : 0; u.landT = 0; }
      }
    }
    if (k.t < 5.6) {                                                  // she blows apart from stem to stern
      k.next -= dt;
      if (k.next <= 0) {
        k.next = 0.14 + R() * 0.3;
        const p = at([(R() - 0.5) * D.L * 0.85, DECK_Y + R() * 2, (R() - 0.5) * D.B * 0.6]);
        if (p.y > 0.3) this.explode(p.x, p.y, p.z, 0.8 + R() * 1.2); else this.spout(p.x, p.z, 1.2);
        const a = this.assets.find(q => q.alive && !q.blown && q.mesh.parent === this.dShip);
        if (a) { a.blown = true; const w = at([a.x, a.y + 0.6, a.z]); this.explode(w.x, w.y, w.z, 0.9); this.dShip.remove(a.mesh); const rub = makeRubble(); rub.position.set(a.x, a.y, a.z); this.dShip.add(rub); }
      }
      k.fa += dt;
      while (k.fa > 0.045) { k.fa -= 0.045; const p = at(k.fires[Math.floor(R() * k.fires.length)]); if (p.y > 0.15) { this.fire(p.x, p.y, p.z, 1.9, 2); if (R() < 0.22) this.smoke(p.x, p.y + 1.2, p.z, 1.3, 1, '#4a4a4e', '#18181c'); } else if (R() < 0.3) this.fx(p.x, 0.15, p.z, { c0: '#ffffff', size: 0.3, life: 0.9, vy: 1.6, g: -0.4, grow: 2, op: 0.7, opt: true }); }
    }
    if (k.t > 1.2) this.dShip.userData.masts.forEach((m, i) => { const dir = i % 2 ? -1 : 1; if (Math.abs(m.rotation.x) < 1.35) m.rotation.x += dir * dt * (0.22 + Math.abs(m.rotation.x) * 1.6); });
    if (k.t > 2.6 && k.t < 6.9) { k.sp -= dt; if (k.sp <= 0) { k.sp = 0.13; const x = (R() - 0.5) * D.L * 0.9, sd = R() < 0.5 ? 1 : -1; this.spout(x, sd * (D.hwHull(x) + 0.3), 0.55 + R() * 0.4); } }   // the sea boils round her as she settles
    if (!k.gone && k.t > 6.5) {                                       // gone: a last eruption and a field of wreckage
      k.gone = true; this.dShip.visible = false; this.shakeT = 0.5;
      for (let i = 0; i < 9; i++) this.spout((R() - 0.5) * D.L * 0.8, (R() - 0.5) * D.B, 1.2 + R() * 0.8);
      this.ring(0, 0.15, 0, D.L * 0.22, '#e8fbff');
      this.flotsam = [];
      for (let i = 0; i < 12; i++) { const m = new T.Mesh(PLANK, WOODM); m.position.set((R() - 0.5) * D.L * 0.8, 0, (R() - 0.5) * D.B * 1.3); m.rotation.y = R() * 3; m.scale.setScalar(0.6 + R() * 0.9); this.root.add(m); this.flotsam.push(m); }
    }
  }
  finish(delay, msg) {
    if (this.phase === 'over' || this.phase === 'assess') return;
    this.cheer = this.cfg.outcome.endKind === 'win' ? 'A' : 'D';
    this.phase = 'over'; this.overT = delay; this.follow = null; this.sel = null;
    if (msg) this.toast(msg, 4);
  }
  money(n) { return this.cfg.fmt ? this.cfg.fmt(n) : String(n); }
  /** The prize the screen is showing right now; the shell passes each change on to the platform. */
  show(v) { if (v !== this.shownWin) { this.shownWin = v; this.cfg.onShown?.(v); } }
  summary() { const st = this.assets.filter(a => !a.isBridge); return { destroyed: st.filter(a => !a.alive).length, total: st.length, bridge: !this.bridge.alive }; }

  // ---------- boarding ----------
  deploy(u, method) {
    const s = this.side, mid = this.clearX(clamp(u.x, this.pLo, this.pHi), (q) => this.railA(q) + s * 0.5);
    const go = (x, z, then) => { u.state = 'walk'; u.dest = { x, z }; u.onArrive = then; u.stuck = 0; };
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
  aliveA() { let n = 0; for (const u of this.units) if (u.team === 'A' && u.state !== 'dead') n++; for (const c of this.hand) if (!c.item) n += c.n * (c.per || 1); return n; }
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
  /** How many of a team are already on this target (so the rest spread out). */
  engaged(e, team, me) { let n = 0; for (const o of this.units) if (o !== me && o.team === team && o.state === 'fight' && o.target && (o.target.unit || o.target.asset) === e) n++; return n; }
  /** Archetype targeting: each pirate type is drawn to different things, and avoids piling onto a crowded target. */
  pickTargetA(u) {
    const pref = u.def.pref, melee = u.def.range <= 1.5, b = u.bro;
    if (b && b.state === 'fight' && b.target?.unit?.state === 'fight' && Math.hypot(b.target.unit.x - u.x, b.target.unit.z - u.z) < 6) return { unit: b.target.unit };   // brothers back each other up
    let best = null, bs = 1e9; const aggro = pref === 'crew' ? 9 : melee ? 2.4 : 3.2;
    for (const e of this.units) if (e.team === 'D' && e.state === 'fight') { const d = Math.hypot(e.x - u.x, e.z - u.z); if (d > aggro) continue; const sc = d * (1 + 0.5 * this.engaged(e, 'A', u)); if (sc < bs) { bs = sc; best = e; } }
    if (best) return { unit: best };
    if (u.assetT && u.assetT.alive) return { asset: u.assetT };
    let ba = null; bs = 1e9;
    for (const a of this.assets) {
      if (!a.alive) continue;
      let w = 1;
      if (pref === 'guns' && a.def.dmg) w = 0.3; else if (pref === 'structs' && !a.def.dmg) w = 0.5; else if (pref === 'loot' && a.def.produces) w = 0.25; else if (pref === 'bridge' && a.isBridge) w = 0.15;
      if (this.mode === 'abandon' && a.isBridge) w *= 0.6;
      const sc = Math.hypot(a.x - u.x, a.z - u.z) * (0.75 + R() * 0.5) * w * (1 + 0.3 * this.engaged(a, 'A', u));
      if (sc < bs) { bs = sc; ba = a; }
    }
    u.assetT = ba;
    return ba ? { asset: ba } : null;
  }
  /** Defenders: hunters go looking for boarders, guards hold their post until someone comes close to it. */
  pickTargetD(u) {
    const b = u.bro; if (b && b.state === 'fight' && b.target?.unit?.state === 'fight' && Math.hypot(b.target.unit.x - u.x, b.target.unit.z - u.z) < 6) return { unit: b.target.unit };
    let best = null, bs = 1e9;
    for (const e of this.units) if (e.team === 'A' && e.state === 'fight') {
      const d = Math.hypot(e.x - u.x, e.z - u.z), dp = u.post ? Math.hypot(e.x - u.post.x, e.z - u.post.z) : d;
      if (!(u.hunt ? d < 13 : (dp < 5.5 || d < 3 || u.def.range > 1.5 && d < u.def.range))) continue;
      const sc = d * (1 + 0.45 * this.engaged(e, 'D', u)); if (sc < bs) { bs = sc; best = e; }
    }
    return best ? { unit: best } : null;
  }
  /** Where around the target this fighter stands: slots are spread round it so a group surrounds instead of stacking. */
  slotPoint(u, e, isAsset, k = u.slot) {
    const ang = k * Math.PI * 2 / u.slotN, melee = u.def.range <= 1.5;
    const rad = isAsset ? e.r * 0.92 + (melee ? 0.5 : u.def.range * 0.75) : melee ? 0.78 : u.def.range * 0.78;
    const px = e.x + Math.sin(ang) * rad, pz = e.z + Math.cos(ang) * rad, q = clampDeck(this.D, { x: px, z: pz });
    q.off = Math.hypot(q.x - px, q.z - pz) > 0.25; return q;
  }
  takeSlot(u, t) {
    const e = t.unit || t.asset, melee = u.def.range <= 1.5;
    u.slotN = t.asset ? 8 : melee ? 6 : 10;
    const step = Math.PI * 2 / u.slotN, base = Math.atan2(u.x - e.x, u.z - e.z), used = new Set();
    for (const o of this.units) if (o !== u && o.team === u.team && o.state === 'fight' && o.slot != null && o.target && (o.target.unit || o.target.asset) === e && (o.def.range <= 1.5) === melee) used.add(o.slot % u.slotN);
    let best = 0, bs = 1e9;
    for (let k = 0; k < u.slotN; k++) { const da = Math.abs(Math.atan2(Math.sin(k * step - base), Math.cos(k * step - base))); const sc = da + (used.has(k) ? 4 : 0) + (this.slotPoint(u, e, !!t.asset, k).off ? 6 : 0); if (sc < bs) { bs = sc; best = k; } }
    u.slot = best;
  }
  /** A nearby spot along the rail that is not inside one of your own deck objects. */
  clearX(x, zf) { for (const d of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.6, -2.6]) { const xx = x + d, zz = zf(xx); if (!this.obsA.some(o => Math.hypot(o.x - xx, o.z - zz) < o.r + 0.34)) return xx; } return x; }
  /** World position of a weapon's muzzle on an asset. */
  muzzle(mesh, id) {
    const m = MUZZLE[id], part = (m && mesh.userData.parts?.[m[0]]) || mesh; part.updateWorldMatrix(true, false);
    vM.set(m ? m[1] : 0, m ? m[2] : 0.8, m ? m[3] : 0).applyMatrix4(part.matrixWorld); return [vM.x, vM.y, vM.z];
  }
  /** World position of the end of a pirate's weapon (gun muzzle, throwing hand, shoulder cannon). */
  handPoint(u, held) {
    const R2 = u.mesh.userData.rig;
    if (!R2 || R2.type !== 'human') return [u.x + Math.sin(u.face) * 0.5, u.y + 0.8, u.z + Math.cos(u.face) * 0.5];
    const part = held === 'cannon' ? R2.armR : R2.foreR; part.updateWorldMatrix(true, false);
    if (held === 'cannon') vM.set(0, 0.06, 0.58); else if (GUN_LEN[held]) vM.set(0, -0.27 - GUN_LEN[held], 0.05); else vM.set(0, -0.17, 0.04);
    vM.applyMatrix4(part.matrixWorld); return [vM.x, vM.y, vM.z];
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
      case 'walk': {                                            // on the home deck, heading for the rail; goes round deck objects
        const px = u.x, pz = u.z, d = Math.hypot(u.dest.x - u.x, u.dest.z - u.z); u.y = this.aY(u.x); u.moving = true;
        if (d <= 0.14 || u.stuck > 1.2) { if (d < 0.9) { u.x = u.dest.x; u.z = u.dest.z; } u.onArrive(); break; }
        const h = steerMove(u, u.dest.x, u.dest.z, u.def.speed * 1.5, dt, this.obsA, null, u.bias); if (h != null) u.face = h;
        u.stuck = Math.hypot(u.x - px, u.z - pz) < u.def.speed * dt * 0.3 ? (u.stuck || 0) + dt : 0;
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
          u.state = 'fight'; pushOut(u, this.obsD); u.y = y1; u.think = 0; u.landT = 0;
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
        if (!valid || u.think <= 0) {
          const nt = u.team === 'A' ? this.pickTargetA(u) : this.pickTargetD(u), was = tg && (tg.unit || tg.asset), now2 = nt && (nt.unit || nt.asset);
          u.target = nt; u.think = 0.5 + R() * 0.4;
          if (nt && (now2 !== was || u.slot == null || !valid)) this.takeSlot(u, nt); else if (!nt) u.slot = null;
        }
        const t = u.target, e = t && (t.unit || t.asset), melee = u.def.range <= 1.5;
        let gx, gz, reach = 0.3, skip = null;
        if (e) { const g = this.slotPoint(u, e, !!t.asset); gx = g.x; gz = g.z; reach = u.def.range + (t.asset ? t.asset.r : 0.15); skip = t.asset ? t.asset.ob : null; }
        else if (u.post) { gx = u.post.x; gz = u.post.z; } else break;
        const dg = Math.hypot(gx - u.x, gz - u.z), winding = u.atk && !u.atk.done;
        // close to an own side of the target (melee) or hold at range (guns); feet stay planted during a wind-up
        if (dg > 0.22 && !winding) {
          const h = steerMove(u, gx, gz, u.def.speed * (e ? 1 : 0.6), dt, this.obsD, skip, u.bias); clampDeck(this.D, u);
          u.moving = true; if (h != null) u.face = h;
        }
        const de = e ? Math.hypot(e.x - u.x, e.z - u.z) : 9;
        if (e && (!u.moving || de <= reach)) u.face = Math.atan2(e.x - u.x, e.z - u.z);
        if (e && !u.moving && !melee && de > reach) u.slot = null;                                       // boxed in out of range: pick a new spot
        u.y = this.dY(u.x);
        if (e && de <= reach + 0.2 && u.cd <= 0 && !u.atk) {
          u.cd = u.def.rate * (0.85 + R() * 0.3);
          const apply = () => {
            if (this.surge && u.team === 'A') return;
            if (t.unit) this.hurt(t.unit, u.dmg); else this.assetDamage(t.asset, u.dmg * (u.def.vsAsset || 1));
          };
          const dur = Math.min(u.atkInfo.dur, u.def.rate * 0.9);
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
    const [mx, my, mz] = this.handPoint(u, held), d = Math.hypot(e.x - u.x, e.z - u.z), ty = e.y + 0.5;
    if (held === 'keg') { this.shot(mx, my, mz, e.x, ty, e.z, 0.35 + d / 12, 1.3, () => { this.explode(e.x, ty, e.z, 0.45); apply(); }, 0.1, 'keg'); return; }
    if (held === 'lance' || held === 'harpoon') { if (held === 'harpoon') { this.flash(mx, my, mz, 0.2); sfx.shot(); } this.shot(mx, my, mz, e.x, ty, e.z, Math.max(0.12, d / 17), 0.25, apply, 1, 'bolt'); return; }
    if (held === 'cannon') { this.flash(mx, my, mz, 0.5); this.puff(mx, my, mz, '#dddddd', 7, 1.0, 0.9, 0.3); sfx.boom(); this.shot(mx, my, mz, e.x, ty, e.z, Math.max(0.15, d / 16), 0.5, () => { this.explode(e.x, ty, e.z, 0.5); apply(); }, 0.13); return; }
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
    const mz = () => this.muzzle(a.mesh, id), ty = best.y + 0.45;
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
      for (const u of this.units) {
        if (u.team !== 'A') continue;
        const boarded = u.state === 'fight' || u.state === 'transit', onDeck = !u.ally && (u.state === 'walk' || u.state === 'wait');
        if (!boarded && !onDeck) continue;
        const d = Math.hypot(u.x - a.x, u.z - a.z); if (d >= bd) continue;
        if (onDeck && blocked(a.x, a.z, u.x, u.z, this.obsA, 0.25)) continue;                 // behind cover on their own deck: no shot
        bd = d; best = u;
      }
      a.active = best ? 1 : 0;
      if (best && a.def.range > 4) a.aim = Math.atan2(best.x - a.x, best.z - a.z);       // turrets track their target continuously
      a.cd -= dt; a.reload = 1 - Math.min(1, Math.max(0, a.cd / a.def.rate)); if (a.cd > 0) continue;
      if (best && a.aim != null && a.def.range > 4) { const tr = a.mesh.userData.parts?.turret, cur = tr ? tr.rotation.y + a.mesh.rotation.y : a.mesh.rotation.y; if (Math.abs(Math.atan2(Math.sin(a.aim - cur), Math.cos(a.aim - cur))) > 0.22) continue; }   // wait until the barrel is on target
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
        if (t.def.id === 'kegs') { this.explode(t.x, t.y + 0.4, t.z, 0.9); this.dShip.remove(t.mesh); }
        else if (t.def.id === 'smoke') { this.puff(t.x, t.y + 0.6, t.z, '#c9ced6', 14, 1.6, 2.2, 0.5); sfx.splash(); } else sfx.hit();
        for (const v of this.units) if (v.team === 'A' && v.state === 'fight' && Math.hypot(v.x - t.x, v.z - t.z) < 1.7) this.hurt(v, t.def.dmg);
        break;
      }
    }
  }
  /** Stray broadsides while the fight rages: shots that go wide and throw up water around both ships. Purely for show. */
  chaos(dt) {
    this.chaosCd = (this.chaosCd ?? 2) - dt; if (this.chaosCd > 0 || this.t < 3) return;
    this.chaosCd = 0.7 + R() * 1.3;
    const s = this.side, fromD = R() < 0.5, S = fromD ? this.D : this.A, x = (R() - 0.5) * S.L * 0.7;
    const z0 = fromD ? s * S.hwHull(x) * 1.03 : s * (this.ZA - S.hwHull(x) * 1.03), y0 = DECK_Y - 1.0;
    const tx = x + (R() - 0.5) * 14, tz = fromD ? s * (this.ZA + this.A.B * 0.5 + 2.5 + R() * 9) : -s * (this.D.B * 0.5 + 2.5 + R() * 9);
    this.flash(x, y0, z0, 0.45); this.smoke(x, y0, z0, 0.7, 3, '#f0f0f0', '#9a9a9a');
    this.shot(x, y0, z0, tx, 0.1, tz, 0.7 + R() * 0.3, 3.2 + R() * 1.5, () => this.spout(tx, tz, 1 + R() * 0.5), 0.15);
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
        const f = new T.Mesh(new T.BoxGeometry(0.8, 0.5, 0.04), mat(this.atkColor)); f.position.set(0.42, 1.9, 0); pole.add(f); this.dShip.add(pole);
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
  /** One particle. c0 -> c1 colour over its life; grow scales it up (or down) as it ages; add = glowing. */
  fx(x, y, z, o) {
    if (o.opt && this.parts.length > 380) return;                 // cosmetic extras are dropped first when the screen is busy
    const mesh = new T.Mesh(o.geo || SPH, new T.MeshBasicMaterial({ color: o.c0, transparent: true, depthWrite: false, blending: o.add ? T.AdditiveBlending : T.NormalBlending, side: o.geo ? T.DoubleSide : T.FrontSide }));
    mesh.position.set(x, y, z); mesh.scale.setScalar(o.size); this.root.add(mesh);
    this.parts.push({ mesh, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, life: o.life, max: o.life, size: o.size, g: o.g ?? 1.5, drag: o.drag || 0, grow: o.grow ?? 0.6, c0: o.c1 ? col(o.c0) : null, c1: o.c1 ? col(o.c1) : null, op: o.op ?? 1 });
  }
  flash(x, y, z, size) {
    this.fx(x, y, z, { c0: '#fff6c8', add: true, size: size * 1.25, life: 0.09, g: 0, grow: 0.5 });
    this.fx(x, y, z, { c0: '#ffb23c', add: true, size: size * 2.1, life: 0.13, g: 0, grow: 0.3, op: 0.5, opt: true });
    this.sparks(x, y, z, 2, size * 1.6);
  }
  debris(x, y, z, n) {
    for (let i = 0; i < n; i++) { const mesh = new T.Mesh(CHIP, new T.MeshBasicMaterial({ color: i % 2 ? '#8a5a2b' : '#c98d4f', transparent: true })); mesh.position.set(x, y, z); mesh.rotation.set(R() * 3, R() * 3, R() * 3); this.root.add(mesh);
      this.parts.push({ mesh, vx: (R() - 0.5) * 3, vy: 1.5 + R() * 2, vz: (R() - 0.5) * 3, life: 0.7, max: 0.7, size: 0.5 + R() * 0.6, g: 9, spin: 8 }); }
  }
  puff(x, y, z, color, n, spread, life, size) {
    for (let i = 0; i < n; i++) this.fx(x, y, z, { c0: color, size, life: life * (0.8 + R() * 0.4), vx: (R() - 0.5) * spread * 2, vy: R() * spread + 0.3, vz: (R() - 0.5) * spread * 2, drag: 1.2 });
  }
  /** Flames: white-hot, cooling through orange to red as they lick upward. */
  fire(x, y, z, s, n) {
    for (let i = 0; i < n; i++) this.fx(x + (R() - 0.5) * 0.4 * s, y, z + (R() - 0.5) * 0.4 * s, { c0: '#fff3b0', c1: '#e4301a', add: true, size: (0.2 + R() * 0.16) * s, life: 0.35 + R() * 0.3, vx: (R() - 0.5) * 0.8 * s - 0.6, vy: (1.4 + R() * 1.8) * s, vz: (R() - 0.5) * 0.8 * s, g: -1.5, grow: -0.7, opt: true });
  }
  /** Smoke: billows up, swells and trails away astern. */
  smoke(x, y, z, s, n, c0 = '#5a5a5e', c1 = '#1c1c20') {
    for (let i = 0; i < n; i++) this.fx(x + (R() - 0.5) * 0.5 * s, y, z + (R() - 0.5) * 0.5 * s, { c0, c1, size: (0.24 + R() * 0.18) * s, life: 1.3 + R() * 1.1, vx: (R() - 0.5) * 0.9 * s - 1.6, vy: (0.9 + R() * 1.1) * s, vz: (R() - 0.5) * 0.9 * s, g: -0.5, drag: 0.7, grow: 1.7, op: 0.42, opt: true });
  }
  sparks(x, y, z, n, s = 1) {
    for (let i = 0; i < n; i++) { const a = R() * 6.283, e = R() * 1.3, v = (3 + R() * 5) * s; this.fx(x, y, z, { c0: '#fff3b0', c1: '#ff6a1a', add: true, size: 0.045 + R() * 0.04, life: 0.35 + R() * 0.45, vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v + 1, vz: Math.sin(a) * Math.cos(e) * v, g: 10, grow: -0.5, opt: true }); }
  }
  ring(x, y, z, s, c0 = '#fff3b0') { this.fx(x, y, z, { geo: RING, c0, add: true, size: 0.5 * s, life: 0.4, g: 0, grow: 5, opt: true }); }
  /** A proper bang: flash, a fireball that rolls out and cools into smoke, sparks, splinters and a shockwave. */
  explode(x, y, z, s) {
    this.shakeT = Math.max(this.shakeT || 0, 0.16 * s);
    this.fx(x, y, z, { c0: '#ffffff', add: true, size: 0.9 * s, life: 0.11, g: 0, grow: 1.2 });
    for (let i = 0; i < 7; i++) { const a = R() * 6.283, v = (1 + R() * 2.2) * s; this.fx(x, y, z, { c0: '#ffe27a', c1: '#d8321a', add: true, size: (0.32 + R() * 0.2) * s, life: 0.4 + R() * 0.25, vx: Math.cos(a) * v, vy: (0.4 + R() * 2) * s, vz: Math.sin(a) * v, g: -1, drag: 2.2, grow: 0.9 }); }
    this.smoke(x, y + 0.2 * s, z, 1.1 * s, Math.round(2 + s)); this.sparks(x, y, z, Math.round(5 + 5 * s), 0.8 + s * 0.3); this.debris(x, y, z, Math.round(2 + 3 * s));
    if (s >= 0.7) this.ring(x, y + 0.1, z, s);
    sfx.boom();
  }
  /** A shot into the sea: a column of water, a foam ring and falling spray. */
  spout(x, z, s = 1) {
    for (let i = 0; i < Math.round(9 * s); i++) this.fx(x + (R() - 0.5) * 0.4 * s, 0.1, z + (R() - 0.5) * 0.4 * s, { c0: '#ffffff', c1: '#bfeeff', size: (0.16 + R() * 0.16) * s, life: 0.7 + R() * 0.5, vx: (R() - 0.5) * 1.6 * s, vy: (3 + R() * 4.5) * s, vz: (R() - 0.5) * 1.6 * s, g: 10, grow: 0.8, opt: true });
    this.ring(x, 0.12, z, 1.3 * s, '#e8fbff'); sfx.splash();
  }
  splash(x, z) { this.spout(x, z, 0.8); }
  shot(x0, y0, z0, x1, y1, z1, dur, arc, hit, size = 0.14, kind = 'ball') {
    const mesh = kind === 'bolt' ? new T.Mesh(BOLT, WOODM) : kind === 'bullet' ? new T.Mesh(BOLT, TRACER) : new T.Mesh(SPH, kind === 'bullet' ? BULLET : kind === 'keg' ? WOODM : kind === 'rock' ? ROCK : kind === 'glob' ? GLOB : BALL);
    mesh.scale.setScalar(kind === 'bullet' ? 0.75 : size); mesh.position.set(x0, y0, z0); this.root.add(mesh);
    this.shots.push({ mesh, x0, y0, z0, x1, y1, z1, dur, arc, hit, t: 0, kind });
  }
  /** The raiding ship fires on a point: from one of its own deck guns if one bears, otherwise from a gun-deck port. */
  shipFire(tx, ty, tz, hit) {
    const s = this.side, guns = this.ownGuns.filter(o => Math.hypot(o.x - tx, o.z - tz) < o.def.range + 7), o = guns.length && R() < 0.75 ? guns[Math.floor(R() * guns.length)] : null;
    this.aRoll = (this.aRoll || 0) + 0.02;                                                    // the hull rocks with the shot
    if (o) {
      const id = o.def.id, lob = id === 'catapult' || id === 'trebuchet', bolt = id === 'ballista' || id === 'harpoon';
      o.aim = Math.atan2(tx - o.x, tz - o.z); o.active = 1;
      this.later(0.28, () => { o.fireT = 0; this.later(lob ? 0.16 : 0, () => {
        const m = this.muzzle(o.mesh, id);
        if (lob || bolt) sfx.shot(); else { this.flash(m[0], m[1], m[2], id === 'swivel' ? 0.25 : 0.45); this.puff(m[0], m[1], m[2], '#eeeeee', id === 'swivel' ? 2 : 6, 0.9, 0.8, id === 'swivel' ? 0.16 : 0.3); sfx.boom(); }
        this.shot(m[0], m[1], m[2], tx, ty, tz, lob ? 1.0 : bolt ? 0.4 : 0.5, lob ? 3.4 : bolt ? 0.3 : 1.1, hit, lob ? 0.17 : bolt ? 1.3 : id === 'swivel' ? 0.08 : 0.16, lob ? 'rock' : bolt ? 'bolt' : 'ball');
      }); });
      return;
    }
    const px = this.ports.reduce((b, x) => Math.abs(x - tx) < Math.abs(b - tx) ? x : b, this.ports[0] ?? 0), y = DECK_Y - 1.0, z = s * (this.ZA - this.A.hwHull(px) * 1.04);
    this.flash(px, y, z, 0.5); this.puff(px, y, z, '#eeeeee', 6, 1.1, 0.9, 0.34); sfx.boom();
    this.shot(px, y, z, tx, ty, tz, 0.55, 1.5, hit, 0.17);
  }
  shipShot(a, hit) { this.shipFire(a.x, a.y + 0.5, a.z, () => { this.puff(a.x, a.y + 0.6, a.z, '#ff9f1c', 4, 1.2, 0.35, 0.25); hit(); }); }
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
    const at = (x, y, z, up) => { v3.set(x, y, z).project(this.camera); return [(v3.x + 1) / 2 * W, (1 - v3.y) / 2 * H - up]; };
    if (best.a) { const a = best.a, q = at(a.x, a.y + (a.isBridge ? 3.0 : 1.55), a.z, 24); showTip(assetTip(a.def, { tier: a.tier }), q[0], q[1], this.spectate ? '' : 'foe'); }
    else { const u = best.u, q = at(u.x, u.y + 1.3 * u.mesh.scale.x, u.z, 22); showTip(pirateTip(u.def, { lvl: u.tier + 1, note: u.foe ? 'Enemy' : u.ally ? 'Ally' : 'Your crew' }), q[0], q[1], u.foe ? 'foe' : ''); }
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
      const es = (q) => { q = Math.min(1, Math.max(0, q)); return q * q * (3 - 2 * q); };
      const path = (q) => [this.startX * (1 - es((q - 0.16) / 0.84)), this.side * this.ZA * es(q / 0.46)];   // sideways clear of her stern, then forward
      const p = 1 - Math.max(0, this.intro) / 4.8, [px, pz] = path(p), [nx, nz] = path(Math.min(1, p + 0.02));
      this.aShip.position.x = px; this.aShip.position.z = pz;
      const yaw = (nx - px) + Math.abs(nz - pz) > 1e-4 ? -Math.atan2(nz - pz, Math.max(1e-3, nx - px)) * 0.8 * (1 - es((p - 0.82) / 0.18)) : 0;      // the bow follows the turn
      let dy = yaw - this.aShip.rotation.y; this.aShip.rotation.y += dy * Math.min(1, dt * 4);
      if (this.intro <= 0) {
        this.phase = 'fight'; this.aShip.position.x = 0; this.aShip.position.z = this.side * this.ZA; this.aShip.rotation.y = 0; this.el.bottom.style.display = '';
        this.dShip.userData.setSails('low'); this.aShip.userData.setSails('low');           // courses come in for the fight; both ships keep way on
        if (!this.spectate) this.sel = this.hand[0];
        this.toast(this.spectate ? 'Boarders incoming!' : 'Drag your crew onto your deck to send them over!');
      }
      return;
    }
    if (this.phase === 'over') { if (this.sink) this.stepSink(dt); this.overT -= dt; if (this.overT <= 0) { this.phase = 'assess'; this.el.bottom.style.display = 'none'; this.el.tags.style.display = 'none'; Object.assign(this.orbit, { az: (this.side > 0 ? Math.PI : 0) + 0.6, pol: 0.9, r: this.LM * (this.portrait ? 1.8 : 1.15) }); this.orbit.target.z = this.sink ? this.side * this.ZA * 0.55 : 0; this.orbit.target.y = 1; this.cfg.onEnd(this); } this.stepFx(dt); return; }
    this.t += dt; this.coinCd -= dt;
    if (this.timers) for (let i = this.timers.length - 1; i >= 0; i--) { const k = this.timers[i]; k.t -= dt; if (k.t <= 0) { this.timers.splice(i, 1); k.fire ? k.fire() : k.fn(); } }
    this.chaos(dt);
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
      if (s.kind === 'bolt' || s.kind === 'bullet') s.mesh.lookAt(v3); else if (s.kind === 'keg' || s.kind === 'rock') s.mesh.rotation.x += dt * 9;
      s.mesh.position.copy(v3);
      if (s.kind === 'ball' || s.kind === 'rock' || s.kind === 'keg') { s.trail = (s.trail || 0) + dt; if (s.trail > 0.045) { s.trail = 0; this.fx(v3.x, v3.y, v3.z, { c0: s.kind === 'keg' ? '#ffb23c' : '#d8d8d8', size: 0.09, life: 0.45, g: -0.3, grow: 1.6, op: 0.7, opt: true }); } }   // smoke trail
      if (p >= 1) {
        this.root.remove(s.mesh); this.shots.splice(i, 1);
        if (s.kind === 'bullet') this.sparks(v3.x, v3.y, v3.z, 3, 0.5); else if (s.kind === 'ball') { this.fire(v3.x, v3.y, v3.z, 0.7, 3); this.sparks(v3.x, v3.y, v3.z, 4, 0.8); }
        s.hit && s.hit();
      }
    }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]; p.life -= dt;
      p.mesh.position.x += p.vx * dt; p.mesh.position.y += p.vy * dt; p.mesh.position.z += p.vz * dt; p.vy -= dt * (p.g ?? 1.5); if (p.spin) p.mesh.rotation.x += dt * p.spin;
      if (p.drag) { const d = Math.max(0, 1 - dt * p.drag); p.vx *= d; p.vy *= d; p.vz *= d; }
      const k = Math.max(0, p.life / p.max); p.mesh.material.opacity = Math.min(1, k * 1.6) * (p.op ?? 1); p.mesh.scale.setScalar(Math.max(0.01, p.size * (1 + (1 - k) * (p.grow ?? 0.6))));
      if (p.c1) p.mesh.material.color.lerpColors(p.c1, p.c0, k * k);
      if (p.life <= 0) { this.root.remove(p.mesh); p.mesh.material.dispose(); this.parts.splice(i, 1); }
    }
    for (let i = this.units.length - 1; i >= 0; i--) { const u = this.units[i]; if (u.state === 'dead' && u.deadT > 2.6) { this.root.remove(u.mesh); u.tag?.remove(); this.units.splice(i, 1); } }
    if (!this.sink && this.phase !== 'assess') {
      this.burnT = (this.burnT || 0) + dt;
      if (this.burnT > 0.11) {                                      // battered gear catches fire; wreckage smoulders
        this.burnT = 0;
        for (const a of this.assets) if (a.alive && a.hp < a.maxHp * 0.5 && R() < 0.5) { const q = 1.2 - a.hp / a.maxHp, r = (a.r || 0.6) * 0.5; this.fire(a.x + (R() - 0.5) * r, a.y + 0.5, a.z + (R() - 0.5) * r, 0.7 * q * (a.isBridge ? 1.8 : 1), 1); if (R() < 0.3) this.smoke(a.x, a.y + 1, a.z, 0.8 * q, 1); }
        for (let i = this.smolder.length - 1; i >= 0; i--) { const m = this.smolder[i]; m.t -= 0.11; if (R() < 0.3) this.smoke(m.x, m.y + 0.3, m.z, m.s, 1); if (R() < 0.12) this.fire(m.x, m.y + 0.2, m.z, 0.5 * m.s, 1); if (m.t <= 0) this.smolder.splice(i, 1); }
      }
    }
    if (this.fallingMast && this.fallingMast.rotation.x < 1.45) this.fallingMast.rotation.x += dt * (0.3 + this.fallingMast.rotation.x * 2);
  }
  /** Camera per screen: approach (top-down), first boarding (down the gap), overwatch (orbit), focused (follow), assessment (slow circle). */
  applyCam(dt, snap) {
    let p;
    if (this.phase === 'approach') p = [this.startX - this.LM * (this.portrait ? 1.5 : 0.8), this.LM * (this.portrait ? 2.6 : 1.35), 0, this.startX * 0.32, 0, 0];
    else if (this.phase === 'intro') { const z = this.side * this.ZA / 2; p = [this.startX - this.A.L * 0.5 - 7, 7 + this.LM * 0.14, z, this.D.L * 0.25, 2.4, z]; }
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
    const now = performance.now() / 1000, adt = Math.min(dt, 0.1) * this.speed, sZA = this.side * this.ZA;
    // both ships heave, roll and pitch on the swell (out of phase with each other)
    // both ships are under way the whole time: a flat-out chase, then a running fight. They ride the swell and throw wakes.
    const W = this.world, chase = this.phase === 'approach' || this.phase === 'intro', fighting = this.phase === 'fight' || this.phase === 'closing' || this.phase === 'surge';
    W.setSpeed(chase ? 9.5 : fighting ? 4.5 : this.phase === 'over' ? 3 : 1.6);
    if (this.phase === 'approach') this.aShip.position.x = this.startX + Math.sin(now * 0.7) * 0.9;          // hunting on her tail
    this.aRoll = (this.aRoll || 0) * Math.max(0, 1 - adt * 5);
    const rk = chase ? 1 : 0.5;
    W.ride(this.dShip, this.D.L, this.D.B, rk);
    if (this.sink) {                                               // she shudders, heels over, lifts her bow and slides under
      const st = this.sink.t, q = es((st - 2.2) / 4.3), sh = st < 6 ? Math.sin(now * 31) * 0.012 * Math.min(1, st) : 0;
      this.dShip.position.y -= q * q * (DECK_Y + 6.5); this.dShip.rotation.x += -this.side * (es(st / 2.5) * 0.1 + q * 0.5) + sh; this.dShip.rotation.z += q * 0.3 + sh;
    }
    this.dShip.updateMatrix();
    if (this.flotsam) for (const f of this.flotsam) { f.position.x -= adt * 1.1; f.position.y = W.waveH(f.position.x, f.position.z) * 0.8 + 0.02; f.rotation.y += adt * 0.2; }
    W.ride(this.aShip, this.A.L, this.A.B, rk, this.aRoll * this.side + this.aShip.rotation.y * 0.35); this.aShip.updateMatrix();   // heels into the turn
    if (!this.sink || this.sink.t < 2.5) W.wake(this.dShip, this.D.L, this.D.B, dt); W.wake(this.aShip, this.A.L, this.A.B, dt, this.phase === 'intro' ? 5 : 0);
    for (const [sh, tgt] of [[this.dShip, fighting || this.phase === 'over' ? 0.4 : 1], [this.aShip, fighting || this.phase === 'over' ? 0.16 : 1]]) {   // rigging fades back once the fight is on
      const mm = sh.userData.mastMats; if (!mm) continue; const o = mm.solid.opacity + (tgt - mm.solid.opacity) * Math.min(1, dt * 2.5);
      mm.solid.opacity = mm.sail.opacity = o; mm.line.opacity = o * 0.6; mm.solid.depthWrite = mm.sail.depthWrite = o > 0.9;
    }
    for (const o of this.own) animateAsset(o.mesh, o.def.id, o, now, adt);
    for (const u of this.units) {
      const m = u.mesh;
      const a = u.anim, sc = m.scale.x;
      a.phase += Math.hypot(u.x - u.lx, u.z - u.lz) * 4.3 / sc; u.lx = u.x; u.lz = u.z;      // stride follows distance covered, so feet don't slide
      a.t += adt; a.hit = Math.max(0, a.hit - adt * 4); u.landT += adt;
      let act = 'idle';
      if (u.state === 'dead') { act = 'dead'; a.t = u.deadT; }
      else if (u.state === 'swim') act = 'swim';
      else if (u.state === 'retreat') { act = 'swing'; a.q = Math.min(1, u.ret?.t || 0); }
      else if (u.state === 'dive') { act = 'fly'; a.q = Math.min(1, u.ret?.t || 0); }
      else if (u.state === 'home') act = u.landT < 0.4 ? 'land' : 'cheer';
      else if (u.state === 'transit') { act = { plank: 'plank', grapple: 'grapple', swing: 'swing', cannon: 'fly' }[u.tr.kind] || 'swing'; a.q = Math.min(1, u.tr.t); }
      else if (u.state === 'walk') act = 'run';
      else if (u.state === 'fight') {
        if (u.atk && !this.sink) { act = 'attack'; a.q = u.atk.t / u.atk.dur; a.kind = u.atkInfo.kind; }
        else if (u.moving) act = 'walk';
        else if (u.landT < 0.4) { act = 'land'; a.q = u.landT / 0.4; }
        else act = this.cheer === u.team && (this.phase === 'over' || this.phase === 'assess') ? 'cheer' : 'guard';
      }
      a.act = act; a.moving = u.moving;
      const yy = u.state === 'dead' && u.deadT > 2.0 ? u.y - (u.deadT - 2.0) * 0.9 : u.y;
      if (u.state === 'swim') m.position.set(u.x, -0.3 + Math.sin(now * 6) * 0.06, u.z);
      else if ((u.state === 'retreat' || u.state === 'dive') && u.ret?.from) {                 // an arc from where they stood to safety
        const r = u.ret, e = es(r.t);
        if (r.dive) vA.set(r.tx, -0.3, r.tz); else vA.set(r.hx, this.aY(r.hx), r.hz - sZA).applyMatrix4(this.aShip.matrix);
        m.position.lerpVectors(r.from, vA, e); m.position.y += Math.sin(Math.PI * Math.min(1, r.t)) * r.arc;
      }
      else if (u.ally && u.state === 'reserve') m.position.set(u.x, yy, u.z);
      else {                                                      // stand on whichever deck they are on; blend while crossing
        const w = u.state === 'transit' ? Math.min(1, u.tr.t) : (u.state === 'fight' || u.state === 'dead') ? 1 : 0;
        vD.set(u.x, yy, u.z).applyMatrix4(this.dShip.matrix);
        if (w < 1) { if (u.ally) vA.set(u.x, yy, u.z); else vA.set(u.x, yy, u.z - sZA).applyMatrix4(this.aShip.matrix); vD.lerpVectors(vA, vD, w); }
        m.position.copy(vD);
      }
      let dr = u.face - m.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); m.rotation.y += dr * Math.min(1, adt * 11);
      animatePirate(m, a, adt);
    }
    for (const a of this.assets) if (a.alive) animateAsset(a.mesh, a.def.id, a, now, adt);
    for (const t of this.traps) if (t.mesh.visible && t.mesh.parent) animateAsset(t.mesh, t.def.id, t, now, adt);
    this.dShip.userData.masts.forEach((mm, i) => { if (mm !== this.fallingMast) mm.rotation.z = Math.sin(now * 0.8 + i) * 0.008; });
    if (this.allyBoat) this.allyBoat.position.y = -0.3 + this.world.waveH(this.allyBoat.position.x, this.allyBoat.position.z) * 0.6;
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
      const gold = ended ? o.payout : Math.min(o.payout, Math.round(prog * 2 * cfg.wager)), net = gold - cfg.wager;       // the prize is the platform's; this only paces how it is revealed
      this.show(gold);
      el.objl.textContent = 'Booty'; el.objbar.style.width = (prog * 100).toFixed(1) + '%';
      set(el.objv, `${icon('gold')}${net >= 0 ? '+' : '-'}${this.money(Math.abs(net))}`); el.objv.className = 'b-obj-val ' + (net >= 0 ? 'pos' : 'neg');
    } else {
      el.objl.textContent = this.spectate ? 'Your bridge' : 'Enemy bridge'; el.objbar.style.width = ((1 - prog) * 100).toFixed(1) + '%';
      set(el.objv, Math.ceil((1 - prog) * 100) + '%');
      this.show(this.phase === 'over' || this.phase === 'assess' ? o.payout : 0);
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
