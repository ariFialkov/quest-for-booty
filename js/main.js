// App shell: renderer loop, screens (harbour -> scouting -> battle -> damage assessment), menus, round flow.
import { T, makeWorld } from './models.js';
import { CUR, ASSETS, ASSET, PIRATES, PIRATE, PREFS, BOARD_LABEL, HOUSE, PLAYER_PALETTE, PALETTES, CAPTAIN_NAMES, maxWagerForLevel, defenderSlots, raidPartyCap } from './data.js';
import * as St from './state.js';
import { rollAbandon, rollPillage, rollDefense, rollLoot, theoreticalRTP } from './outcome.js';
import { Battle } from './battle.js';
import { Harbor } from './harbor.js';
import { Scout } from './scout.js';
import { shipSpec, sizeOf, buildShip } from './ships.js';
import { sfx } from './sfx.js';
import { thumbImg } from './thumbs.js';
import { tickWind } from './build.js';
import { icon } from './icons.js';
import { pill, assetPills, ROLE, hideTip } from './tip.js';
import { Tutorial } from './tutorial.js';
import { logoHTML } from './logo.js';

const $ = (s, r = document) => r.querySelector(s);
const canvas = $('#c'), home = $('#home'), hud = $('#battle-hud'), scoutEl = $('#scout'), sheet = $('#sheet'), washEl = $('#wash');
const params = new URLSearchParams(location.search);
const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const cost = (n, cur) => `${icon(CUR[cur].icon)}${fmt(n)}`;
const signed = (n) => `${n >= 0 ? '+' : '-'}${fmt(Math.abs(n))}`;

const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
const camera = new T.PerspectiveCamera(42, 1, 0.5, 600);
const world = makeWorld();
for (let i = 0; i < 3; i++) { const tier = 1 + Math.floor(Math.random() * 3), sh = buildShip(PALETTES[(i * 2 + 1) % PALETTES.length], tier, { sails: 'set' }); world.addTraffic(sh, shipSpec(tier).L, shipSpec(tier).B); }   // other sails on the horizon
let stage = null, battle = null, washing = false;
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  world.tick(now / 1000); tickWind(now / 1000);
  stage?.update(dt);
  renderer.render(world.scene, camera);
  requestAnimationFrame(frame);
}
const tut = new Tutorial({ raid: () => { St.S.nextAttackAt = 0; St.S.gold = Math.max(St.S.gold, 100); St.pumpIncoming(); St.save(); renderTop(); } });

// ---------- transition: the screen floods, the scene changes underwater, then it drains ----------
function wash(fn) {
  if (washing) return; washing = true; sfx.splash(); hideTip();
  washEl.className = 'wash rise';                 // the flood carries the logo up in a stream of bubbles, then drains away
  setTimeout(() => { fn(); setTimeout(() => { washEl.className = 'wash drain'; setTimeout(() => { washEl.className = 'wash'; washing = false; }, 750); }, 950); }, 640);
}

washEl.innerHTML = `<div class="wash-logo">${logoHTML('bubbly')}</div>` + Array.from({ length: 22 }, (_, i) => { const sz = 10 + Math.random() * 34; return `<b class="bub" style="left:${(4 + Math.random() * 92).toFixed(1)}%;width:${sz.toFixed(0)}px;height:${sz.toFixed(0)}px;--d:${(Math.random() * 0.7).toFixed(2)}s;--t:${(1.1 + Math.random() * 0.8).toFixed(2)}s;--x:${((Math.random() - 0.5) * 60).toFixed(0)}px"></b>`; }).join('');

// ---------- title screen: the logo over a live battle ----------
const splashEl = $('#splash');
function startDemo() {
  const a = St.makeRival(2 + Math.floor(Math.random() * 2)), d = St.makeRival(2 + Math.floor(Math.random() * 2));
  stage?.dispose(); setLayer(null); sfx.quiet = true;
  stage = new Battle(world, camera, canvas, hud, { outcome: rollAbandon(10), wager: 10, spectate: true, demo: true, speed: 1,     // nothing is staked: this draw never touches the purse
    attacker: { name: a.name, palette: a.palette, level: a.level, crew: a.crew, layout: a.layout }, defender: { name: d.name, palette: d.palette, level: d.level, layout: d.layout },
    onEnd: () => { if (splashEl.style.display !== 'none') startDemo(); } });
}
function showSplash() {
  const tips = ['Hoisting the colours', 'Counting the doubloons', 'Waking the parrot', 'Sharpening cutlasses', 'Ready, Cap\'n'];
  splashEl.innerHTML = `${logoHTML()}<div class="sp-foot"><div class="sp-tip" id="sp-tip">${tips[0]}</div><div class="sp-bar" id="sp-bar"><i></i></div></div>`;
  splashEl.style.display = ''; startDemo();
  let pct = 0; const bar = $('#sp-bar i'), tip = $('#sp-tip');
  const fonts = (document.fonts?.ready || Promise.resolve()).then(() => { pct = Math.max(pct, 40); });
  const iv = setInterval(() => { pct = Math.min(100, pct + 9); bar.style.width = pct + '%'; tip.textContent = tips[Math.min(tips.length - 1, Math.floor(pct / 25))]; if (pct >= 100) { clearInterval(iv); fonts.then(ready); } }, 190);
  const ready = () => { $('.sp-foot', splashEl).innerHTML = `<button class="btn red attack" id="sp-go">${icon('swords')}Set sail</button>`; $('#sp-go').onclick = enter; };
  const enter = () => { sfx.quiet = false; sfx.click(); wash(() => { splashEl.style.display = 'none'; showHome(); afterBoot(); }); };
}
function afterBoot() {
  if (settled) toast(`Last round settled: ${signed(settled.payout - settled.wager)}`, 'gold');
  if (!Tutorial.seen) setTimeout(() => tut.start(), 1600);                    // first run on this device
}

// ---------- toasts + sheets ----------
let toastT;
function toast(msg, ic = 'flag') { const t = $('#toast'); t.innerHTML = icon(ic) + `<span>${msg}</span>`; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800); }
function openSheet(title, ic, body, mount, opts = {}) {
  sheet.innerHTML = `<div class="sheet-card panel ${opts.cls || ''}"><header><h2>${icon(ic)}${title}</h2>${opts.noClose ? '' : `<button class="xbtn" aria-label="Close">${icon('x')}</button>`}</header><div class="sheet-body">${body}</div></div>`;
  sheet.className = 'sheet open' + (opts.bottom ? ' bottom' : '');
  const x = $('.xbtn', sheet); if (x) x.onclick = closeSheet;
  sheet.onclick = (e) => { if (e.target === sheet && !opts.noClose) closeSheet(); };
  mount && mount($('.sheet-body', sheet));
}
function closeSheet() { sheet.className = 'sheet'; sheet.innerHTML = ''; }
function setLayer(el) { for (const l of [home, hud, scoutEl]) l.style.display = l === el ? '' : 'none'; }      // null hides them all

// ---------- home ----------
function renderTop() {
  const S = St.S, sp = St.spec(), used = sp.free - St.freeCells(), nx = St.nextShip();
  $('#ship-card').innerHTML = `${thumbImg('s', S.ship)}<span class="cls">${S.ship}</span><div><b>${sp.name}</b><div class="bar"><i style="width:${Math.min(100, used / sp.free * 100).toFixed(0)}%"></i></div><small>${icon('grid')}${used}/${sp.free}</small></div>${nx && !S.shipBuild ? `<span class="upflag">${icon('up')}</span>` : ''}`;
  $('#chips').innerHTML = Object.keys(CUR).map(k => `<span class="chip ${k}" data-cur="${k}" title="${CUR[k].name}">${icon(CUR[k].icon)}<b>${fmt(S[k])}</b></span>`).join('');
  const n = St.openReports();
  $('#nav-rep').innerHTML = `${icon('scroll')}Raids${n ? `<i class="badge">${n}</i>` : ''}`;
  $('#idle-btn').classList.toggle('on', St.isIdle()); $('#idle-btn').dataset.tip = St.isIdle() ? 'Idle: safe from raids' : 'Go idle: no raids for 72h';
  $('#mute-btn').innerHTML = icon(sfx.muted ? 'mute' : 'sound');
  $('#edit-btn').classList.toggle('on', !!stage?.edit); $('#edit-btn').innerHTML = icon(stage?.edit ? 'check' : 'edit');
}
function staticChrome() {
  $('#nav-shop').innerHTML = icon('anchor') + 'Shipyard'; $('#nav-crew').innerHTML = icon('crew') + 'Crew';
  $('#sail').innerHTML = icon('swords') + 'Attack'; $('#idle-btn').innerHTML = icon('buoy'); $('#help-btn').innerHTML = icon('help');
}
/** Info card for the selected asset. */
function renderEditCard(e) {
  const el = $('#edit-card'); renderTop();
  if (!e) { el.style.display = 'none'; return; }
  const a = ASSET[e.id], r = ROLE[a.kind] || ROLE.struct;
  el.innerHTML = `${thumbImg('a', a.id)}<div class="ec-main"><b>${a.name}</b><em>${icon(r[0])}${r[1]}${a.kind === 'trap' ? ' · raiders can\'t see it' : ''}</em><div class="pills">${assetPills(a)}</div><div class="ec-tip">${icon(e.done ? 'hammer' : 'drag')}${e.done ? 'Building. ' : ''}Drag to move</div></div><button class="xbtn" id="ec-x">${icon('x')}</button>`;
  el.style.display = '';
  $('#ec-x').onclick = () => stage?.select?.(null);
}
St.onChange(() => { if (stage instanceof Harbor) renderTop(); });
function flyTo(ic, x, y, sel) {
  const tr = $(sel)?.getBoundingClientRect(); if (!tr) return;
  for (let i = 0; i < 5; i++) {
    const c = document.createElement('div'); c.className = 'fly'; c.innerHTML = icon(ic);
    c.style.transform = `translate(${x + (Math.random() - 0.5) * 40}px,${y + (Math.random() - 0.5) * 30}px)`; document.body.appendChild(c);
    setTimeout(() => { c.style.transform = `translate(${tr.left + 6}px,${tr.top}px) scale(.6)`; c.style.opacity = '0.3'; }, 30 + i * 60);
    setTimeout(() => c.remove(), 900 + i * 60);
  }
}
function showHome() {
  battle = null; stage?.dispose();
  stage = new Harbor(world, camera, canvas, $('#home-tags'), {
    onCollect: (got, x, y) => { sfx.coin(); flyTo(CUR[got.cur].icon, x, y, `.chip[data-cur=${got.cur}]`); tut.emit('collect'); },
    onBuilt: (done) => { sfx.win(); toast(done.ship ? `Refit complete: ${St.spec().name}` : `${done.assets.map(b => ASSET[b.id].name).join(', ')} built`, done.ship ? 'ship' : 'hammer'); renderTop(); },
    onSelect: renderEditCard, onMoved: () => { sfx.click(); tut.emit('move'); }, onBadDrop: () => toast('Blocked spot', 'warn'),
  });
  $('#edit-card').style.display = 'none';
  setLayer(home); renderTop(); tut.emit('home');
}

// ---------- scouting ----------
function showScout() {
  if (St.S.gold < HOUSE.minWager) return toast('Not enough gold to wager', 'gold');
  if (!St.raidParty().length) return toast('Recruit some crew first', 'crew');
  wash(() => {
    battle = null; stage?.dispose(); closeSheet();
    const sc = stage = new Scout(world, camera); setLayer(scoutEl); tut.emit('scout');
    const st = { mode: 'abandon', wager: 0, rival: null };
    const next = () => { st.rival = St.makeRival(St.shipLevel() + Math.floor(Math.random() * 3) - 1); const max = Math.min(st.rival.maxWager, Math.floor(St.S.gold)); st.wager = Math.max(HOUSE.minWager, Math.min(max, Math.round(max / 2 / 5) * 5)); sc.setRival(st.rival); draw(); };
    const draw = () => {
      const r = st.rival, w = st.wager, max = Math.min(r.maxWager, Math.floor(St.S.gold)), winPay = Math.round(w * (2 - HOUSE.fee));
      const guns = r.layout.filter(e => ASSET[e.id].kind === 'gun').length, other = r.layout.filter(e => ASSET[e.id].kind !== 'gun' && ASSET[e.id].kind !== 'trap').length;
      scoutEl.innerHTML = `
        <div class="s-top"><button class="rbtn" id="s-back">${icon('back')}</button>
          <div class="rival panel"><span class="rflag" style="background:${r.palette.flag}">${icon('skull')}</span><div class="rv-main"><b>${r.name}</b><small><span>${icon('gun')}${guns}</span><span>${icon('wall')}${other}</span><span>${icon('trap')}?</span><span>${icon('trophy')}${r.trophies}</span></small></div><span class="rv-cls">${r.cls}</span></div>
          <span class="chip gold">${icon('gold')}<b>${fmt(St.S.gold)}</b></span></div>
        <div class="s-bottom">
          <div class="s-panel panel">
            <div class="seg" id="mode"><button data-v="abandon" class="${st.mode === 'abandon' ? 'on' : ''}">${icon('skull')}Abandon Ship</button><button data-v="pillage" class="${st.mode === 'pillage' ? 'on' : ''}">${icon('gold')}Pillage</button></div>
            <p class="s-rule">${st.mode === 'abandon' ? 'Destroy the bridge before time runs out. All or nothing.' : 'Paid for every asset you wreck. Half the ship breaks even.'}</p>
            <div class="s-wager"><input type="range" id="wr" min="${HOUSE.minWager}" max="${max}" step="5" value="${w}"><b class="w-val">${icon('gold')}<i style="font-style:normal">${w}</i></b></div>
            <div class="payline">${st.mode === 'abandon' ? `<span class="w">Win ${icon('gold')}${winPay}</span><span class="l">Lose ${icon('gold')}${w}</span>` : `<span class="w">Up to ${icon('gold')}${w * 2}</span><span class="l">Stake ${icon('gold')}${w}</span>`}</div>
          </div>
          <div class="s-btns"><button class="btn plain" id="s-next">${icon('spyglass')}Next ship</button><button class="btn red attack" id="s-go">${icon('swords')}Attack</button></div>
        </div>`;
      $('#s-back').onclick = () => wash(showHome);
      $('#s-next').onclick = () => { sfx.click(); next(); };
      $('#mode').onclick = (e) => { const b = e.target.closest('button'); if (b) { st.mode = b.dataset.v; draw(); sfx.click(); } };
      $('#wr').oninput = (e) => { st.wager = +e.target.value; $('.w-val i', scoutEl).textContent = st.wager; };
      $('#wr').onchange = draw;
      $('#s-go').onclick = () => startRaid(st.rival, st);
    };
    next();
  });
}
function startRaid(rival, st) {
  if (washing) return;
  const outcome = st.mode === 'abandon' ? rollAbandon(st.wager) : rollPillage(st.wager);   // result is fixed here
  const loot = rollLoot(rival.level, outcome.f);
  if (!St.beginRound({ kind: 'raid', mode: st.mode, wager: st.wager, payout: outcome.payout, loot, f: outcome.f, rival: rival.name, endKind: outcome.endKind })) return toast('Not enough gold', 'gold');
  tut.emit('attack');
  const ally = Math.random() < 0.6 ? { name: 'Cap\'n ' + CAPTAIN_NAMES[Math.floor(Math.random() * CAPTAIN_NAMES.length)], palette: PALETTES[Math.floor(Math.random() * PALETTES.length)],
    crew: Array.from({ length: 3 + Math.floor(Math.random() * 3) }, () => ({ type: ['bo', 'ivan', 'jack'][Math.floor(Math.random() * 3)], tier: 0 })) } : null;
  startBattle({ outcome, wager: st.wager, ally,
    attacker: { name: 'You', palette: PLAYER_PALETTE, level: St.shipLevel(), crew: St.raidParty(), layout: St.built() },
    defender: { name: rival.name, palette: rival.palette, level: rival.level, layout: rival.layout } });
}
function startBattle(cfg) {
  wash(() => {
    closeSheet(); stage?.dispose(); setLayer(hud);
    cfg.speed = +params.get('speed') || 1;
    cfg.onEnd = endBattle; cfg.onEvent = (ev) => tut.emit(ev);
    battle = stage = new Battle(world, camera, canvas, hud, cfg);
    window.__battle = battle;
  });
}
function endBattle(b) {
  const r = St.settleRound(); tut.emit('end');
  if (!r) return wash(showHome);
  if (b.skipped) wash(() => { showHome(); resultSheet(r); });
  else resultSheet(r, b.summary());          // damage assessment: the camera circles the ship behind this panel
}
function resultSheet(r, dmg) {
  const net = r.payout - r.wager, good = net > 0, even = net === 0;
  let title, sub, ic;
  if (r.kind === 'defense') { title = good ? 'Ship defended' : 'Ship overrun'; ic = good ? 'shield' : 'skull'; sub = good ? `${r.rival} never reached your bridge` : `${r.rival} took your bridge`; }
  else if (r.mode === 'abandon') { title = good ? 'Victory' : 'Repelled'; ic = good ? 'trophy' : 'skull'; sub = good ? `${r.rival}'s bridge is gone` : (r.endKind === 'timeout' ? 'Out of time' : 'Boarding party lost'); }
  else { title = r.f >= 1 ? 'Clean sweep' : `${Math.round(r.f * 100)}% plundered`; ic = 'gold'; sub = good ? 'More than half the ship' : even ? 'Break-even' : 'Half the ship breaks even'; }
  (good ? sfx.win : sfx.lose)();
  const loot = Object.entries(r.loot || {}).filter(([, v]) => v > 0).map(([k, v]) => `<span class="pill">${icon(CUR[k].icon)}<b>+${v}</b></span>`).join('');
  const leave = (fn) => () => { closeSheet(); if (dmg) wash(fn); else fn(); };
  openSheet(title, ic, `
    <div class="net ${good ? 'good' : even ? '' : 'bad'}">${icon('gold')}${signed(net)}</div>
    <p class="sub">${sub}</p>
    <div class="center" style="margin-top:8px">${pill('gold', 'Stake ' + r.wager)}${pill('gold', 'Paid ' + r.payout)}${dmg ? pill('wall', `${dmg.destroyed}/${dmg.total}`) + pill('flag', dmg.bridge ? 'Bridge down' : 'Bridge held') : ''}${loot}</div>
    <div class="row"><button class="btn plain" id="r-home">${icon('anchor')}Harbour</button>${r.kind === 'raid' ? `<button class="btn red" id="r-again">${icon('swords')}Raid again</button>` : `<button class="btn" id="r-rep">${icon('scroll')}Raids</button>`}</div>`,
  (el) => {
    $('#r-home', el).onclick = leave(dmg ? showHome : () => {});
    const a = $('#r-again', el); if (a) a.onclick = () => { closeSheet(); showScout(); };
    const p = $('#r-rep', el); if (p) p.onclick = leave(dmg ? () => { showHome(); reportsSheet(); } : reportsSheet);
  }, { noClose: !!dmg, bottom: !!dmg });
}

// ---------- defence reports ----------
function reportsSheet() {
  tut.emit('open:reports');
  const draw = (el) => {
    const open = St.S.inbox.filter(m => !m.resolved), done = St.S.inbox.filter(m => m.resolved).slice(-8).reverse();
    el.innerHTML = `${open.length ? open.map(m => `<div class="report" data-id="${m.id}">
        ${thumbImg('s', m.rival.level)}<div class="rp-main"><b>${m.rival.name}</b><small>${m.rival.cls} raided you · staked ${icon('gold')}${m.wager}</small></div>
        <div class="rp-btns"><button class="btn plain sm col" data-a="ins">Insure<small>${icon('gold')}${Math.ceil(m.wager / 2)}</small></button><button class="btn sm col" data-a="pass">Pass<small>${icon('gold')}${m.wager}</small></button><button class="btn red sm col" data-a="dbl">Double<small>${icon('gold')}${m.wager * 2}</small></button></div>
      </div>`).join('') : `<div class="empty">${icon('shield')}No one has raided you</div>`}
      ${done.length ? '<h3>Recent</h3><div class="center">' + done.map(m => `<span class="past ${m.net > 0 ? 'good' : 'bad'}">${icon(m.net > 0 ? 'shield' : 'skull')}${signed(m.net)}</span>`).join('') + '</div>' : ''}`;
    el.querySelectorAll('.report button').forEach(b => b.onclick = () => {
      const m = St.S.inbox.find(x => x.id === +b.closest('.report').dataset.id), a = b.dataset.a;
      const stake = a === 'ins' ? Math.ceil(m.wager / 2) : a === 'dbl' ? m.wager * 2 : m.wager;
      if (St.S.gold < stake) return toast('Not enough gold', 'gold');
      const outcome = rollDefense(stake);                                                // result is fixed here
      St.beginRound({ kind: 'defense', mode: 'abandon', wager: stake, payout: outcome.payout, loot: outcome.win ? { powder: 20 + m.rival.level * 10 } : {}, f: outcome.f, rival: m.rival.name, endKind: outcome.endKind });
      m.resolved = true; m.net = outcome.net; St.save();
      openSheet('Raid report', 'scroll', `<p class="sub">Staked ${icon('gold')}${stake}</p>
        <div class="row"><button class="btn plain" id="skip">${icon('skip')}Result</button><button class="btn red" id="watch">${icon('eye')}Watch</button></div>`, (e2) => {
        $('#skip', e2).onclick = () => { closeSheet(); const r = St.settleRound(); renderTop(); resultSheet(r); };
        $('#watch', e2).onclick = () => startBattle({ outcome, wager: stake, spectate: true,
          attacker: { name: m.rival.name, palette: m.rival.palette, level: m.rival.level, crew: m.rival.crew, layout: m.rival.layout },
          defender: { name: 'You', palette: PLAYER_PALETTE, level: St.shipLevel(), layout: St.built(), crew: St.raidParty(), crewCount: Math.min(defenderSlots(St.shipLevel()), Math.max(3, St.crewCount())) } });
      }, { noClose: true });
    });
  };
  openSheet('Raids', 'scroll', '', draw);
}

// ---------- shipyard + crew: image tiles, tap one for its detail strip ----------
const lockNote = (tier) => `<span class="lockd">${icon('lock')}${shipSpec(tier).name}</span>`;
function shopSheet(tab = 'defense') {
  tut.emit('open:shop');
  const tabs = { ship: ['ship', 'Ship'], defense: ['shield', 'Defence'], construction: ['hammer', 'Build'], special: ['star', 'Special'] };
  let sel = null;
  const draw = (el) => {
    const lvl = St.shipLevel();
    let body;
    if (tab === 'ship') {
      const cur = St.spec(), nx = St.nextShip(), sb = St.S.shipBuild, un = nx ? St.unlocksAt(nx.tier) : null;
      body = nx ? `<div class="refit"><figure class="now">${thumbImg('s', cur.tier)}<figcaption>${cur.name}<small>Class ${cur.tier}</small></figcaption></figure>${icon('next')}<figure>${thumbImg('s', nx.tier)}<figcaption>${nx.name}<small>Class ${nx.tier}</small></figcaption></figure></div>
        <div class="center" style="margin:8px 0">${pill('grid', `${cur.free} <small>to</small> ${nx.free}`, 'up')}${pill('gold', `${maxWagerForLevel(cur.tier)} <small>to</small> ${maxWagerForLevel(nx.tier)}`, 'up')}${pill('swords', `${raidPartyCap(cur.tier)} <small>to</small> ${raidPartyCap(nx.tier)}`, 'up')}${pill('shield', `${defenderSlots(cur.tier)} <small>to</small> ${defenderSlots(nx.tier)}`, 'up')}</div>
        <p class="sub">${nx.adds.join(' · ')}</p>
        ${un.assets.length + un.crew.length ? `<h3>Unlocks</h3><div class="unlocks">${un.assets.map(a => thumbImg('a', a.id)).join('')}${un.crew.map(p => thumbImg('p', p.id)).join('')}</div>` : ''}
        <div class="row">${sb ? `<button class="btn plain" disabled>${icon('hammer')}Refitting</button>` : `<button class="btn" data-up="0" ${St.canAfford(nx.cost, 'silver') ? '' : 'disabled'}>${cost(nx.cost, 'silver')}</button><button class="btn gold" data-up="1" ${St.S.gold >= St.goldPrice(nx.cost, 'silver') ? '' : 'disabled'}>${cost(St.goldPrice(nx.cost, 'silver'), 'gold')}</button>`}</div>
        <p class="sub" style="margin-top:6px">${icon('clock')} ${nx.secs}s</p>`
        : `<div class="refit"><figure>${thumbImg('s', cur.tier)}<figcaption>${cur.name}<small>The largest ship afloat</small></figcaption></figure></div>`;
    } else {
      const list = ASSETS.filter(a => a.cat === tab); if (!sel || ASSET[sel]?.cat !== tab) sel = (list.find(a => lvl >= a.unlock && St.assetCount(a.id) < a.max) || list[0]).id;
      const a = ASSET[sel], have = St.assetCount(a.id), locked = lvl < a.unlock, full = have >= a.max, r = ROLE[a.kind] || ROLE.struct;
      body = `<div class="tiles">${list.map(t => { const h = St.assetCount(t.id), lk = lvl < t.unlock;
          return `<button class="tile ${lk ? 'locked' : ''} ${t.id === sel ? 'sel' : ''}" data-id="${t.id}">${thumbImg('a', t.id)}<b>${t.name}</b>${lk ? lockNote(t.unlock) : `<span class="cost ${St.canAfford(t.cost, t.cur) ? '' : 'no'}">${cost(t.cost, t.cur)}</span>`}<em class="cnt ${h ? 'has' : ''}">${h}/${t.max}</em></button>`; }).join('')}</div>
        <div class="detail">${thumbImg('a', a.id)}<div class="d-main"><b>${a.name}</b><p>${a.desc}</p><div class="pills">${pill(r[0], r[1])}${assetPills(a)}${pill('grid', `${a.size}x${a.size}`)}${pill('hammer', St.buildSeconds(a) + 's')}</div></div>
          <div class="d-buy">${locked ? lockNote(a.unlock) : full ? `<span class="lockd">${icon('check')}Maxed</span>` : `<button class="btn sm" data-buy="0" ${St.canAfford(a.cost, a.cur) ? '' : 'disabled'}>${cost(a.cost, a.cur)}</button><button class="btn gold sm" data-buy="1" ${St.S.gold >= St.goldPrice(a.cost, a.cur) ? '' : 'disabled'}>${cost(St.goldPrice(a.cost, a.cur), 'gold')}</button>`}</div></div>`;
    }
    el.innerHTML = `<div class="tabs">${Object.entries(tabs).map(([k, v]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${icon(v[0])}<span>${v[1]}</span></button>`).join('')}</div>${body}`;
    $('.tabs', el).onclick = (e) => { const b = e.target.closest('button'); if (b) { tab = b.dataset.t; sfx.click(); draw(el); } };
    el.querySelectorAll('.tile').forEach(b => b.onclick = () => { sel = b.dataset.id; sfx.click(); const y = el.scrollTop; draw(el); el.scrollTop = y; });
    el.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { if (St.startShipUpgrade(b.dataset.up === '1')) { sfx.coin(); closeSheet(); toast(`Refitting to ${St.nextShip().name}`, 'ship'); stage?.rebuild?.(); renderTop(); } });
    el.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
      const r = St.buyAsset(sel, b.dataset.buy === '1');
      if (r === 'nospace') return toast('Deck is full: rearrange or refit', 'grid');
      if (typeof r === 'string') return;
      sfx.coin(); closeSheet(); stage?.rebuild?.(); stage?.select?.(r); tut.emit('buy');
    });
  };
  openSheet('Shipyard', 'anchor', '', draw);
}
function crewSheet() {
  let sel = PIRATES.find(p => St.S.crew[p.id]?.n)?.id || 'bo';
  const draw = (el) => {
    const lvl = St.shipLevel(), p = PIRATE[sel], c = St.S.crew[sel], n = c?.n || 0, locked = lvl < p.unlock, full = n >= (p.max || 12), canUp = c && n && c.tier < p.upgrades.length;
    el.innerHTML = `<div class="center" style="margin-bottom:8px">${pill('crew', St.crewCount() + ' crew')}${pill('swords', raidPartyCap(lvl) + ' raid')}${pill('shield', defenderSlots(lvl) + ' defend')}</div>
      <div class="tiles">${PIRATES.map(t => { const tn = St.S.crew[t.id]?.n || 0, lk = lvl < t.unlock;
        return `<button class="tile ${lk ? 'locked' : ''} ${t.id === sel ? 'sel' : ''}" data-id="${t.id}">${thumbImg('p', t.id)}<b>${tn ? St.pirateTitle(t.id) : t.name}</b>${lk ? lockNote(t.unlock) : `<span class="cost ${St.canAfford(t.cost, t.costCur) ? '' : 'no'}">${cost(t.cost, t.costCur)}</span>`}<em class="cnt ${tn ? 'has' : ''}">${tn}</em></button>`; }).join('')}</div>
      <div class="detail">${thumbImg('p', p.id)}<div class="d-main"><b>${n ? St.pirateTitle(p.id) : p.name}</b><p>${p.desc}</p><div class="pills">${pill('dmg', p.dmg)}${pill('heart', p.hp)}${pill('range', p.range)}${pill('speed', p.speed)}${pill(PREFS[p.pref].icon, PREFS[p.pref].label)}${pill('board', BOARD_LABEL[p.board])}</div></div>
        <div class="d-buy">${locked ? lockNote(p.unlock) : `${full ? '' : `<button class="btn sm" data-a="buy" ${St.canAfford(p.cost, p.costCur) ? '' : 'disabled'}>${icon('plus')}${cost(p.cost, p.costCur)}</button>`}${canUp ? `<button class="btn gold sm" data-a="up" ${St.canAfford(St.upgradeCost(p.id), p.costCur) ? '' : 'disabled'}>${icon('up')}${cost(St.upgradeCost(p.id), p.costCur)}</button>` : ''}`}</div></div>`;
    el.querySelectorAll('.tile').forEach(b => b.onclick = () => { sel = b.dataset.id; sfx.click(); const y = el.scrollTop; draw(el); el.scrollTop = y; });
    el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { const ok = b.dataset.a === 'buy' ? St.buyPirate(sel) : St.upgradePirate(sel); if (ok) { sfx.coin(); stage?.rebuild?.(); const y = el.scrollTop; draw(el); el.scrollTop = y; } });
  };
  openSheet('Crew', 'crew', '', draw);
}
function helpSheet() {
  const r = theoreticalRTP(), pc = (x) => (x * 100).toFixed(1) + '%';
  openSheet('Help', 'help', `
    <div class="row" style="margin-top:0"><button class="btn" id="h-tut">${icon('parrot')}Tutorial</button><button class="btn plain" id="h-reset">${icon('x')}Reset save</button></div>
    <h3>Modes</h3>
    <ul class="rules"><li>${icon('skull')}<span><b>Abandon Ship</b> · destroy the bridge in ${HOUSE.abandonSeconds}s. Win pays stake x ${(2 - HOUSE.fee).toFixed(2)}.</span></li>
    <li>${icon('gold')}<span><b>Pillage</b> · paid 2 x stake x share plundered. Half the ship breaks even.</span></li>
    <li>${icon('scroll')}<span><b>Raids</b> · see the rival's stake, then insure, pass or double before the replay.</span></li></ul>
    <h3>Fair play</h3>
    <div class="fair"><ul class="rules">
      <li>${icon('star')}<span><b>Every result is a random draw</b>, made when you place the stake. Your moves in battle do not change the payout.</span></li>
      <li>${icon('crew')}<span><b>Rivals and allies are computer-controlled.</b></span></li>
      <li>${icon('trophy')}<span>Abandon Ship: win ${pc(HOUSE.abandonWinProb)}, return ${pc(r.abandon)} · Pillage: return ${pc(r.pillage)} · Raids: win ${pc(HOUSE.defendWinProb)}, return ${pc(r.defense)}</span></li>
      <li>${icon('gold')}<span>Gold here is play money.</span></li></ul></div>
    <p class="sub" style="margin-top:10px">${St.S.stats.raids} rounds · staked ${fmt(St.S.stats.wagered)} · paid ${fmt(St.S.stats.paid)}</p>`,
  (el) => {
    $('#h-tut', el).onclick = () => { closeSheet(); if (!(stage instanceof Harbor)) return; tut.start(); };
    $('#h-reset', el).onclick = () => { if (confirm('Wipe your ship and start over?')) { St.resetGame(); closeSheet(); showHome(); } };
  });
}

// ---------- boot ----------
St.load();
St.tickProduction(); St.completeBuilds();
const settled = St.settleRound();                 // a round interrupted by closing the app still pays what was drawn
St.pumpIncoming(); St.save();
staticChrome();
$('#sail').onclick = () => { sfx.click(); showScout(); };
$('#nav-shop').onclick = () => { sfx.click(); shopSheet(); };
$('#nav-crew').onclick = () => { sfx.click(); crewSheet(); };
$('#nav-rep').onclick = () => { sfx.click(); reportsSheet(); };
$('#ship-card').onclick = () => { sfx.click(); shopSheet('ship'); };
$('#help-btn').onclick = () => { sfx.click(); helpSheet(); };
$('#idle-btn').onclick = () => { St.toggleIdle(); toast(St.isIdle() ? `Idle: safe for ${HOUSE.idleHours}h` : 'Back in open water', 'buoy'); };
$('#mute-btn').onclick = () => { sfx.toggle(); renderTop(); };
$('#edit-btn').onclick = () => { sfx.click(); stage?.setEdit?.(!stage.edit); renderTop(); };
requestAnimationFrame(frame);
if (params.get('speed')) { showHome(); afterBoot(); } else showSplash();      // ?speed= skips the title screen (used by automated runs)
setInterval(() => {
  St.tickProduction();
  if (St.pumpIncoming() && stage instanceof Harbor) { toast('A rival raided your ship', 'warn'); renderTop(); }
  St.save();
}, 5000);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.__qfb = St; window.__stage = () => stage; window.__tut = tut;
