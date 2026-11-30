// App shell: renderer loop, screens (harbour -> scouting -> battle -> damage assessment), menus, round flow.
import { T, makeWorld } from './models.js';
import { CUR, ASSETS, ASSET, PIRATES, PIRATE, PREFS, BOARD_LABEL, ITEMS, HOUSE, PLAYER_PALETTE, PALETTES, CAPTAIN_NAMES, maxWagerForLevel, defenderSlots, raidPartyCap } from './data.js';
import * as St from './state.js';
import { rollAbandon, rollPillage, rollDefense, rollLoot, theoreticalRTP } from './outcome.js';
import { Battle } from './battle.js';
import { Harbor } from './harbor.js';
import { Scout } from './scout.js';
import { shipSpec, MAX_TIER, sizeOf } from './ships.js';
import { sfx } from './sfx.js';
import { thumbImg } from './thumbs.js';
import { tickWind } from './build.js';

const $ = (s, r = document) => r.querySelector(s);
const canvas = $('#c'), home = $('#home'), hud = $('#battle-hud'), scoutEl = $('#scout'), sheet = $('#sheet'), washEl = $('#wash');
const params = new URLSearchParams(location.search);
const fmt = (n) => Math.floor(n).toLocaleString('en-US');

const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
const camera = new T.PerspectiveCamera(42, 1, 0.5, 600);
const world = makeWorld();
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

// ---------- transition: the screen floods, the scene changes underwater, then it drains ----------
function wash(fn) {
  if (washing) return; washing = true; sfx.splash();
  washEl.className = 'wash rise';
  setTimeout(() => { fn(); washEl.className = 'wash drain'; setTimeout(() => { washEl.className = 'wash'; washing = false; }, 750); }, 620);
}

// ---------- toasts + sheets ----------
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200); }
function openSheet(title, body, mount, opts = {}) {
  sheet.innerHTML = `<div class="sheet-card ${opts.cls || ''}"><header><h2>${title}</h2>${opts.noClose ? '' : '<button class="x" aria-label="Close">✕</button>'}</header><div class="sheet-body">${body}</div></div>`;
  sheet.className = 'sheet open' + (opts.bottom ? ' bottom' : '');
  const x = $('.x', sheet); if (x) x.onclick = closeSheet;
  sheet.onclick = (e) => { if (e.target === sheet && !opts.noClose) closeSheet(); };
  mount && mount($('.sheet-body', sheet));
}
function closeSheet() { sheet.className = 'sheet'; sheet.innerHTML = ''; }
const cost = (n, cur) => `${CUR[cur].icon} ${fmt(n)}`;
function setLayer(el) { for (const l of [home, hud, scoutEl]) l.style.display = l === el ? '' : 'none'; }

// ---------- home ----------
function renderTop() {
  const S = St.S, sp = St.spec(), used = sp.free - St.freeCells(), nx = St.nextShip();
  $('#top').innerHTML = `
    <button class="lvl" id="ship-card"><div class="lvl-badge">${S.ship}</div><div class="lvl-info"><b>${sp.name}</b><div class="lvl-bar"><i style="width:${Math.min(100, used / sp.free * 100).toFixed(0)}%"></i></div><small>Deck ${used}/${sp.free} · Wager cap ${maxWagerForLevel(S.ship)} 🪙</small></div>${nx && !S.shipBuild ? '<span class="up">⬆</span>' : ''}</button>
    <div class="chips">${Object.keys(CUR).map(k => `<span class="chip ${k}" data-cur="${k}" title="${CUR[k].name}">${CUR[k].icon}<b>${fmt(S[k])}</b></span>`).join('')}</div>`;
  $('#ship-card').onclick = () => { sfx.click(); shopSheet('ship'); };
  const n = St.openReports(); const b = $('#rep-badge'); b.textContent = n; b.style.display = n ? '' : 'none';
  $('#idle-btn').classList.toggle('on', St.isIdle());
  $('#idle-btn').innerHTML = St.isIdle() ? '🛟 Idle: safe' : '🛟 Go idle';
  $('#mute-btn').textContent = sfx.muted ? '🔇' : '🔊';
  $('#edit-btn').classList.toggle('on', !!stage?.edit); $('#edit-btn').innerHTML = stage?.edit ? '✓ Done' : '🛠 Edit deck';
}
/** Info card for the selected asset: what it is, what it does, and how to move it. */
function renderEditCard(e) {
  const el = $('#edit-card'); renderTop();
  if (!e) { el.style.display = 'none'; return; }
  const a = ASSET[e.id], n = sizeOf(e.id);
  const rows = [];
  if (a.dmg) rows.push(`⚔️ <b>${a.dmg}</b> damage`);
  if (a.range) rows.push(`🎯 <b>${a.range}</b> range (red ring)`);
  if (a.rate) rows.push(`⏱️ every <b>${a.rate}s</b>`);
  if (a.kind !== 'trap') rows.push(`❤️ <b>${a.hp}</b> health`);
  if (a.produces) rows.push(`${CUR[a.produces.cur].icon} <b>+${a.produces.perHour}</b>/h`);
  const role = a.kind === 'trap' ? '🪤 Hidden trap — raiders can\'t see it when scouting' : a.kind === 'gun' ? '🔫 Defence — fires at boarders in range' : a.kind === 'prod' ? '⚙️ Production — tap its tag to collect' : '🧱 Structure — raiders must break it';
  el.innerHTML = `<div class="ec-head">${thumbImg('a', a.id)}<b>${a.name}</b><span class="own">${n}×${n}</span><button class="x dark" id="ec-x">✕</button></div>
    <small class="ec-role">${role}</small><p>${a.desc}</p><div class="ec-stats">${rows.map(r => `<span>${r}</span>`).join('')}</div>
    <small class="ec-tip">${e.done ? '🔨 Under construction. ' : ''}Drag it to move it. Green = fits, red = blocked.</small>`;
  el.style.display = '';
  $('#ec-x').onclick = () => stage?.select?.(null);
}
St.onChange(() => { if (stage instanceof Harbor) renderTop(); });
function flyTo(icon, x, y, sel) {
  const tr = $(sel)?.getBoundingClientRect(); if (!tr) return;
  for (let i = 0; i < 5; i++) {
    const c = document.createElement('div'); c.className = 'coinfly'; c.textContent = icon;
    c.style.transform = `translate(${x + (Math.random() - 0.5) * 40}px,${y + (Math.random() - 0.5) * 30}px)`; document.body.appendChild(c);
    setTimeout(() => { c.style.transform = `translate(${tr.left + 8}px,${tr.top}px) scale(.6)`; c.style.opacity = '0.3'; }, 30 + i * 60);
    setTimeout(() => c.remove(), 900 + i * 60);
  }
}
function showHome() {
  battle = null; stage?.dispose();
  stage = new Harbor(world, camera, canvas, $('#home-tags'), {
    onCollect: (got, x, y) => { sfx.coin(); flyTo(CUR[got.cur].icon, x, y, `.chip[data-cur=${got.cur}]`); },
    onBuilt: (done) => { sfx.win(); toast(done.ship ? `⚓ Your ship is now a ${St.spec().name}! New deck space and unlocks.` : `🔨 ${done.assets.map(b => ASSET[b.id].name).join(', ')} finished!`); renderTop(); },
    onSelect: renderEditCard, onMoved: () => sfx.click(), onBadDrop: () => toast('That spot is blocked — it snaps back.'),
  });
  $('#edit-card').style.display = 'none';
  setLayer(home); renderTop();
}

// ---------- scouting ----------
function showScout() {
  if (St.S.gold < HOUSE.minWager) return toast('Not enough gold to wager. Reset in ℹ️ to restock the demo purse.');
  if (!St.raidParty().length) return toast('Recruit some pirates first!');
  wash(() => {
    battle = null; stage?.dispose(); closeSheet();
    const sc = stage = new Scout(world, camera); setLayer(scoutEl);
    const st = { mode: 'abandon', wager: 0, rival: null };
    const next = () => { st.rival = St.makeRival(St.shipLevel() + Math.floor(Math.random() * 3) - 1); const max = Math.min(st.rival.maxWager, Math.floor(St.S.gold)); st.wager = Math.max(HOUSE.minWager, Math.min(max, Math.round(max / 2 / 5) * 5)); sc.setRival(st.rival); draw(); };
    const draw = () => {
      const r = st.rival, w = st.wager, max = Math.min(r.maxWager, Math.floor(St.S.gold)), winPay = Math.round(w * (2 - HOUSE.fee));
      const guns = r.layout.filter(e => ASSET[e.id].kind === 'gun').length, other = r.layout.filter(e => ASSET[e.id].kind !== 'gun' && ASSET[e.id].kind !== 'trap').length;
      scoutEl.innerHTML = `
        <div class="s-top"><button class="pill" id="s-back">← Harbor</button>
          <div class="rival static s-card"><span class="flag" style="background:${r.palette.flag}">🏴‍☠️</span><span class="r-main"><b>${r.name}</b><small>“${r.ship}” · 🏆 ${r.trophies}</small><small>🔫 ${guns} guns · 🏗️ ${other} structures · 🪤 ?</small></span><span class="r-side"><em>${r.cls} · ${r.level}</em><small>max ${r.maxWager} 🪙</small></span></div>
          <span class="chip gold">🪙<b>${fmt(St.S.gold)}</b></span></div>
        <div class="s-bottom">
          <div class="s-panel">
            <div class="seg two slim" id="mode"><button data-v="abandon" class="${st.mode === 'abandon' ? 'on' : ''}">☠️ Abandon Ship</button><button data-v="pillage" class="${st.mode === 'pillage' ? 'on' : ''}">💰 Pillage</button></div>
            <p class="s-rule">${st.mode === 'abandon' ? 'Destroy the captain\'s bridge before the clock runs out. All or nothing.' : 'Every asset has a price. Plunder half the ship to break even.'}</p>
            <div class="s-wager"><span>Wager</span><input type="range" id="wr" min="${HOUSE.minWager}" max="${max}" step="5" value="${w}"><b class="w-val">${w} 🪙</b></div>
            <div class="payline">${st.mode === 'abandon' ? `Win pays <b>${winPay} 🪙</b> · Lose <b>−${w} 🪙</b>` : `Pays <b>2× wager × share plundered</b> · up to <b>${w * 2} 🪙</b>`}</div>
          </div>
          <div class="s-btns"><button class="btn ghost" id="s-next">Next ship ➜</button><button class="btn big red" id="s-go">⚔️ ATTACK!</button></div>
          <p class="fine light">Outcome is drawn at random when you attack · ℹ️ How it works</p>
        </div>`;
      $('#s-back').onclick = () => wash(showHome);
      $('#s-next').onclick = () => { sfx.click(); next(); };
      $('#mode').onclick = (e) => { const b = e.target.closest('button'); if (b) { st.mode = b.dataset.v; draw(); sfx.click(); } };
      $('#wr').oninput = (e) => { st.wager = +e.target.value; $('.w-val', scoutEl).textContent = st.wager + ' 🪙'; };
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
  if (!St.beginRound({ kind: 'raid', mode: st.mode, wager: st.wager, payout: outcome.payout, loot, f: outcome.f, rival: rival.name, endKind: outcome.endKind })) return toast('Not enough gold.');
  const ally = Math.random() < 0.6 ? { name: 'Cap\'n ' + CAPTAIN_NAMES[Math.floor(Math.random() * CAPTAIN_NAMES.length)], palette: PALETTES[Math.floor(Math.random() * PALETTES.length)],
    crew: Array.from({ length: 3 + Math.floor(Math.random() * 3) }, () => ({ type: ['bo', 'ivan', 'jack'][Math.floor(Math.random() * 3)], tier: 0 })) } : null;
  startBattle({ outcome, wager: st.wager, ally,
    attacker: { name: 'You', palette: PLAYER_PALETTE, level: St.shipLevel(), crew: St.raidParty() },
    defender: { name: rival.name, palette: rival.palette, level: rival.level, layout: rival.layout } });
}
function startBattle(cfg) {
  wash(() => {
    closeSheet(); stage?.dispose(); setLayer(hud);
    cfg.speed = +params.get('speed') || 1;
    cfg.onEnd = endBattle;
    battle = stage = new Battle(world, camera, canvas, hud, cfg);
    window.__battle = battle;
  });
}
function endBattle(b) {
  const r = St.settleRound();
  if (!r) return wash(showHome);
  if (b.skipped) wash(() => { showHome(); resultSheet(r); });
  else resultSheet(r, b.summary());          // damage assessment: the camera circles the ship behind this panel
}
function resultSheet(r, dmg) {
  const net = r.payout - r.wager, good = net > 0, even = net === 0;
  let title, sub;
  if (r.kind === 'defense') { title = good ? '🛡️ SHIP DEFENDED!' : '💥 SHIP OVERRUN'; sub = good ? `${r.rival}'s boarders never reached your bridge.` : `${r.rival} took your bridge.`; }
  else if (r.mode === 'abandon') { title = good ? '🏴‍☠️ VICTORY!' : '☠️ REPELLED'; sub = good ? `You sank ${r.rival}'s pride.` : (r.endKind === 'timeout' ? 'The bridge was still standing when time ran out.' : 'Your boarding party was wiped out.'); }
  else { title = r.f >= 1 ? '💰 CLEAN SWEEP!' : `💰 ${Math.round(r.f * 100)}% PLUNDERED`; sub = good ? 'More than half the ship is yours.' : even ? 'Exactly break-even.' : 'You needed half the ship to break even.'; }
  (good ? sfx.win : sfx.lose)();
  const loot = Object.entries(r.loot || {}).filter(([, v]) => v > 0).map(([k, v]) => `<span class="chip ${k}">${CUR[k].icon}<b>+${v}</b></span>`).join('');
  const leave = (fn) => () => { closeSheet(); if (dmg) wash(fn); else fn(); };
  openSheet(dmg ? `Damage assessment · ${title}` : title, `
    <p class="hint">${sub}${dmg ? ` Structures destroyed: <b>${dmg.destroyed}/${dmg.total}</b> · Bridge <b>${dmg.bridge ? 'destroyed' : 'standing'}</b>.` : ''}</p>
    <div class="result ${good ? 'good' : even ? '' : 'bad'}">
      <div><span>Wager</span><b>${r.wager} 🪙</b></div>
      <div><span>Paid out</span><b>${r.payout} 🪙</b></div>
      <div class="net"><span>Net</span><b>${net >= 0 ? '+' : '−'}${Math.abs(net)} 🪙</b></div>
    </div>
    ${loot ? `<div class="chips center salvage">${loot}</div>` : ''}
    <div class="row"><button class="btn ghost" id="r-home">Harbor</button>${r.kind === 'raid' ? '<button class="btn red" id="r-again">Raid again</button>' : '<button class="btn" id="r-rep">Reports</button>'}</div>`,
  (el) => {
    $('#r-home', el).onclick = leave(dmg ? showHome : () => {});
    const a = $('#r-again', el); if (a) a.onclick = () => { closeSheet(); showScout(); };
    const p = $('#r-rep', el); if (p) p.onclick = leave(dmg ? () => { showHome(); reportsSheet(); } : reportsSheet);
  }, { cls: 'result-card', noClose: !!dmg, bottom: !!dmg });
}

// ---------- defence reports ----------
function reportsSheet() {
  const draw = (el) => {
    const open = St.S.inbox.filter(m => !m.resolved), done = St.S.inbox.filter(m => m.resolved).slice(-6).reverse();
    el.innerHTML = `<p class="hint">Rival captains raid you while you're at sea. You see their wager, then decide your counter-wager <b>before</b> watching how your defences did.</p>
      ${open.length ? open.map(m => `<div class="report" data-id="${m.id}">
        <div class="rival static"><span class="flag" style="background:${m.rival.palette.flag}">🚨</span><span class="r-main"><b>${m.rival.name}</b><small>raided you · Lv ${m.rival.level} · wagered <b>${m.wager} 🪙</b></small></span></div>
        <div class="row three"><button class="btn small ghost" data-a="ins">Insurance<small>risk ${Math.ceil(m.wager / 2)}</small></button><button class="btn small" data-a="pass">Pass<small>risk ${m.wager}</small></button><button class="btn small red" data-a="dbl">Double down<small>risk ${m.wager * 2}</small></button></div>
      </div>`).join('') : '<div class="empty">🌊 Calm seas. No one has dared raid you yet.</div>'}
      ${done.length ? '<h3>Recent</h3>' + done.map(m => `<div class="past ${m.net > 0 ? 'good' : 'bad'}"><span>${m.rival.name}</span><b>${m.net > 0 ? '+' : '−'}${Math.abs(m.net)} 🪙</b></div>`).join('') : ''}`;
    el.querySelectorAll('.report button').forEach(b => b.onclick = () => {
      const m = St.S.inbox.find(x => x.id === +b.closest('.report').dataset.id), a = b.dataset.a;
      const stake = a === 'ins' ? Math.ceil(m.wager / 2) : a === 'dbl' ? m.wager * 2 : m.wager;
      if (St.S.gold < stake) return toast('Not enough gold for that stake.');
      const outcome = rollDefense(stake);                                                // result is fixed here
      St.beginRound({ kind: 'defense', mode: 'abandon', wager: stake, payout: outcome.payout, loot: outcome.win ? { powder: 20 + m.rival.level * 10 } : {}, f: outcome.f, rival: m.rival.name, endKind: outcome.endKind });
      m.resolved = true; m.net = outcome.net; St.save();
      openSheet('🚨 Raid report', `<p class="hint">Stake locked in: <b>${stake} 🪙</b>. Watch how your defences held up, or skip to the result.</p>
        <div class="row"><button class="btn ghost" id="skip">Skip to result</button><button class="btn red" id="watch">▶ Watch replay</button></div>`, (e2) => {
        $('#skip', e2).onclick = () => { closeSheet(); const r = St.settleRound(); renderTop(); resultSheet(r); };
        $('#watch', e2).onclick = () => startBattle({ outcome, wager: stake, spectate: true,
          attacker: { name: m.rival.name, palette: m.rival.palette, level: m.rival.level, crew: m.rival.crew },
          defender: { name: 'You', palette: PLAYER_PALETTE, level: St.shipLevel(), layout: St.built(), crew: St.raidParty(), crewCount: Math.min(defenderSlots(St.shipLevel()), Math.max(3, St.crewCount())) } });
      }, { noClose: true });
    });
  };
  openSheet('📜 Raid reports', '', draw);
}

// ---------- shipyard + crew ----------
function shopSheet(tab = 'defense') {
  const tabs = { ship: '🚢 Ship', defense: '🛡️ Defences', construction: '🏗️ Build', special: '✨ Special' };
  const draw = (el) => {
    const lvl = St.shipLevel();
    let body;
    if (tab === 'ship') {
      const cur = St.spec(), nx = St.nextShip(), sb = St.S.shipBuild;
      const un = nx ? St.unlocksAt(nx.tier) : null;
      body = `<div class="shipnow">${thumbImg('s', cur.tier, 'th big')}<div class="lvl-badge">${cur.tier}</div><div><b>${cur.name}</b><small>${cur.L}m hull · ${cur.masts.length} mast${cur.masts.length > 1 ? 's' : ''} · ${cur.free} deck cells · wager cap ${maxWagerForLevel(cur.tier)} 🪙</small></div></div>
        ${nx ? `<div class="card shipnext"><div class="c-head">${thumbImg('s', nx.tier, 'th big')}<b>Refit to ${nx.name}</b><span class="own">Class ${nx.tier}</span></div>
          <p>Your ship is the heart of everything: a bigger class adds deck space, new areas and attachments, and unlocks new defences and crew.</p>
          <div class="ec-stats"><span>📐 Deck cells <b>${cur.free} → ${nx.free}</b></span><span>🪙 Wager cap <b>${maxWagerForLevel(cur.tier)} → ${maxWagerForLevel(nx.tier)}</b></span><span>⚔️ Raid party <b>${raidPartyCap(cur.tier)} → ${raidPartyCap(nx.tier)}</b></span><span>🛡️ Defenders <b>${defenderSlots(cur.tier)} → ${defenderSlots(nx.tier)}</b></span></div>
          <small class="stat"><b>Adds:</b> ${nx.adds.join(' · ')}</small>
          ${un.assets.length ? `<small class="stat"><b>Unlocks:</b> ${un.assets.map(a => a.name).join(', ')}</small>` : ''}
          ${un.crew.length ? `<small class="stat"><b>New crew:</b> ${un.crew.map(p => p.name).join(', ')}</small>` : ''}
          <div class="c-buy">${sb ? '<span class="lock">🔨 Refit in progress…</span>' :
            `<button class="btn" data-up="0" ${St.canAfford(nx.cost, 'silver') ? '' : 'disabled'}>${cost(nx.cost, 'silver')}</button><button class="btn gold" data-up="1" ${St.S.gold >= St.goldPrice(nx.cost, 'silver') ? '' : 'disabled'}>🪙 ${St.goldPrice(nx.cost, 'silver')}</button><span class="lock">⏱ ${nx.secs}s</span>`}</div></div>` :
          '<div class="empty">🏆 The Leviathan is the largest ship afloat.</div>'}`;
    } else body = `<p class="hint">Deck space: <b>${St.freeCells()}</b> cells free. New builds drop onto a free spot — drag them wherever you like afterwards.</p><div class="cards">${ASSETS.filter(a => a.cat === tab).map(a => {
        const have = St.assetCount(a.id), locked = lvl < a.unlock, full = have >= a.max;
        const stat = a.produces ? `+${a.produces.perHour}/h ${CUR[a.produces.cur].icon}` : a.kind === 'trap' ? `🪤 hidden · ${a.dmg} dmg` : a.dmg ? `⚔️ ${a.dmg} · 🎯 ${a.range} · ❤️ ${a.hp}` : `❤️ ${a.hp}`;
        return `<div class="card ${locked ? 'locked' : ''}"><div class="c-head">${thumbImg('a', a.id)}<b>${a.name}</b><span class="own">${have}/${a.max}</span></div><p>${a.desc}</p><small class="stat">${stat} · 📐 ${a.size}×${a.size} · 🔨 ${St.buildSeconds(a)}s</small>
          <div class="c-buy">${locked ? `<span class="lock">🔒 Needs a ${shipSpec(a.unlock).name}</span>` : full ? '<span class="lock">Maxed</span>' :
            `<button class="btn small" data-id="${a.id}" ${St.canAfford(a.cost, a.cur) ? '' : 'disabled'}>${cost(a.cost, a.cur)}</button><button class="btn small gold" data-id="${a.id}" data-g="1" ${St.S.gold >= St.goldPrice(a.cost, a.cur) ? '' : 'disabled'}>🪙 ${St.goldPrice(a.cost, a.cur)}</button>`}</div></div>`; }).join('')}</div>`;
    el.innerHTML = `<div class="tabs">${Object.entries(tabs).map(([k, v]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('')}</div>${body}`;
    $('.tabs', el).onclick = (e) => { const b = e.target.closest('button'); if (b) { tab = b.dataset.t; draw(el); } };
    el.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { if (St.startShipUpgrade(b.dataset.up === '1')) { sfx.coin(); closeSheet(); toast(`⚓ Refitting to a ${St.nextShip().name}…`); stage?.rebuild?.(); renderTop(); } });
    el.querySelectorAll('.c-buy button[data-id]').forEach(b => b.onclick = () => {
      const r = St.buyAsset(b.dataset.id, !!b.dataset.g);
      if (r === 'nospace') return toast('No free deck space for that — move things around or refit to a bigger ship.');
      if (typeof r === 'string') return;
      sfx.coin(); closeSheet(); toast(`🔨 Building your ${ASSET[r.id].name} — drag it where you want it.`); stage?.rebuild?.(); stage?.select?.(r);
    });
  };
  openSheet('⚓ Shipyard', '', draw);
}
function crewSheet() {
  const draw = (el) => {
    const lvl = St.shipLevel();
    el.innerHTML = `<p class="hint">All ${St.crewCount()} of your pirates can raid (up to ${raidPartyCap(lvl)} per raid). ${defenderSlots(lvl)} stay on deck to defend. Each type boards its own way and goes for its own kind of target.</p>
      <div class="cards">${PIRATES.map(p => {
        const c = St.S.crew[p.id], n = c?.n || 0, locked = lvl < p.unlock, full = n >= (p.max || 12), canUp = c && n && c.tier < p.upgrades.length;
        return `<div class="card ${locked ? 'locked' : ''}"><div class="c-head">${thumbImg('p', p.id)}<b>${n ? St.pirateTitle(p.id) : p.name}</b><span class="own">×${n}</span></div><p>${p.desc}</p>
          <small class="stat">⚔️ ${p.dmg} · ❤️ ${p.hp} · 🎯 ${p.range} · 👟 ${p.speed}</small>
          <small class="stat">${PREFS[p.pref].icon} Goes for: <b>${PREFS[p.pref].label}</b> · ${BOARD_LABEL[p.board]}</small>
          <div class="c-buy">${locked ? `<span class="lock">🔒 Needs a ${shipSpec(p.unlock).name}</span>` : `
            ${full ? '' : `<button class="btn small" data-id="${p.id}" data-a="buy" ${St.canAfford(p.cost, p.costCur) ? '' : 'disabled'}>Recruit ${cost(p.cost, p.costCur)}</button>`}
            ${canUp ? `<button class="btn small gold" data-id="${p.id}" data-a="up" ${St.canAfford(St.upgradeCost(p.id), p.costCur) ? '' : 'disabled'}>⬆ ${p.upgrades[c.tier]} ${cost(St.upgradeCost(p.id), p.costCur)}</button>` : ''}`}</div></div>`; }).join('')}</div>`;
    el.querySelectorAll('.c-buy button').forEach(b => b.onclick = () => {
      const ok = b.dataset.a === 'buy' ? St.buyPirate(b.dataset.id) : St.upgradePirate(b.dataset.id);
      if (ok) { sfx.coin(); stage?.rebuild?.(); draw(el); }
    });
  };
  openSheet('🏴‍☠️ Crew', '', draw);
}
function infoSheet() {
  const r = theoreticalRTP(), pc = (x) => (x * 100).toFixed(1) + '%';
  openSheet('ℹ️ How it works', `
    <h3>The game</h3>
    <p>Your ship is your base. Crew work the stills, mills and mines — tap a building's tag to collect. Tap any asset to see what it does, then drag it to rearrange your deck. Build defences in the Shipyard, and refit to a bigger ship class there to unlock more deck space, defences and crew. Then hit <b>Attack</b> to scout a rival.</p>
    <ul><li><b>In battle</b> — drag troops from the deck at the bottom onto your own ship, or onto any enemy deck section you've captured. Each pirate type boards its own way and picks its own targets. Items: ${ITEMS.map(i => `${i.icon} ${i.name}`).join(', ')}. Tap a pirate to follow them; tap Overwatch to pull back.</li>
    <li><b>☠️ Abandon Ship</b> — destroy the captain's bridge inside ${HOUSE.abandonSeconds}s. Win pays your wager × ${(2 - HOUSE.fee).toFixed(2)} (a ${HOUSE.fee * 100}% fee comes out of winnings).</li>
    <li><b>💰 Pillage</b> — each asset is worth a share of the ship. You're paid 2× your wager × the share plundered, so half the ship is break-even.</li>
    <li><b>📜 Defence</b> — when you're raided you see the rival's wager, then Pass, Double down or take Insurance before the replay.</li></ul>
    <h3>Fair play</h3>
    <div class="fair">
      <p><b>Every result is a random draw.</b> It is made the moment you place a wager, before the battle starts. What you do during the battle — which troops you place, where, and when — is for show and does <b>not</b> change what you win or lose. Your ship class and deck layout set wager limits and how battles look; they do not change the odds.</p>
      <p><b>Rival and allied captains are computer-controlled.</b> There are no other human players in a battle.</p>
      <p>Abandon Ship win chance: <b>${pc(HOUSE.abandonWinProb)}</b> · return to player <b>${pc(r.abandon)}</b><br>Pillage return to player: <b>${pc(r.pillage)}</b><br>Defence win chance: <b>${pc(HOUSE.defendWinProb)}</b> · return to player <b>${pc(r.defense)}</b></p>
      <p>Gold in this build is play money with no cash value.</p>
    </div>
    <h3>Currencies</h3>
    <ul><li>🪙 <b>Gold</b> — wagered and won in battles; buys anything.</li><li>🥈 <b>Silver</b> — from mines; buys construction.</li><li>🧨 <b>Gunpowder</b> — from mills and defences; buys defences.</li><li>🥃 <b>Rum</b> — from stills; recruits and upgrades pirates.</li><li>💎 <b>Jewels</b> — rare; buys specials.</li></ul>
    <h3>Your log</h3>
    <p>Rounds: ${St.S.stats.raids} · Wagered: ${fmt(St.S.stats.wagered)} 🪙 · Paid out: ${fmt(St.S.stats.paid)} 🪙</p>
    <button class="btn ghost wide" id="reset">Reset demo save</button>`,
  (el) => { $('#reset', el).onclick = () => { if (confirm('Wipe your ship and start over?')) { St.resetGame(); closeSheet(); showHome(); } }; });
}

// ---------- boot ----------
St.load();
St.tickProduction(); St.completeBuilds();
const settled = St.settleRound();                 // a round interrupted by closing the app still pays what was drawn
St.pumpIncoming(); St.save();
$('#sail').onclick = () => { sfx.click(); showScout(); };
$('#nav-shop').onclick = () => { sfx.click(); shopSheet(); };
$('#nav-crew').onclick = () => { sfx.click(); crewSheet(); };
$('#nav-rep').onclick = () => { sfx.click(); reportsSheet(); };
$('#nav-info').onclick = () => { sfx.click(); infoSheet(); };
$('#idle-btn').onclick = () => { St.toggleIdle(); toast(St.isIdle() ? `Ship idle: nobody can raid you for ${HOUSE.idleHours}h.` : 'Back in open water — you can be raided.'); };
$('#mute-btn').onclick = () => { sfx.toggle(); renderTop(); };
$('#edit-btn').onclick = () => { sfx.click(); stage?.setEdit?.(!stage.edit); renderTop(); };
showHome();
requestAnimationFrame(frame);
if (settled) toast(`Your last round was settled: ${settled.payout - settled.wager >= 0 ? '+' : '−'}${Math.abs(settled.payout - settled.wager)} 🪙`);
else if (!St.S.seenIntro) { St.S.seenIntro = true; St.save(); infoSheet(); }
setInterval(() => {
  St.tickProduction();
  if (St.pumpIncoming() && stage instanceof Harbor) toast('🚨 A rival captain raided your ship! Check Reports.');
  St.save();
}, 5000);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.__qfb = St;
window.__stage = () => stage;
