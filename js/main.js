// App shell: renderer loop, screens, menus, round flow.
import { T, makeWorld } from './models.js';
import { CUR, ASSETS, ASSET, PIRATES, PIRATE, HOUSE, PLAYER_PALETTE, PALETTES, CAPTAIN_NAMES, maxWagerForLevel, defenderSlots, raidPartyCap } from './data.js';
import * as St from './state.js';
import { rollAbandon, rollPillage, rollDefense, rollLoot, theoreticalRTP } from './outcome.js';
import { Battle } from './battle.js';
import { Harbor } from './harbor.js';
import { sfx } from './sfx.js';

const $ = (s, r = document) => r.querySelector(s);
const canvas = $('#c'), home = $('#home'), hud = $('#battle-hud'), sheet = $('#sheet');
const params = new URLSearchParams(location.search);
const fmt = (n) => Math.floor(n).toLocaleString('en-US');

const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
const camera = new T.PerspectiveCamera(42, 1, 0.5, 600);
const world = makeWorld();
let stage = null, battle = null;
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  world.tick(now / 1000);
  stage?.update(dt);
  renderer.render(world.scene, camera);
  requestAnimationFrame(frame);
}

// ---------- toasts + sheets ----------
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200); }
function openSheet(title, body, mount, opts = {}) {
  sheet.innerHTML = `<div class="sheet-card ${opts.cls || ''}"><header><h2>${title}</h2>${opts.noClose ? '' : '<button class="x" aria-label="Close">✕</button>'}</header><div class="sheet-body">${body}</div></div>`;
  sheet.classList.add('open');
  const x = $('.x', sheet); if (x) x.onclick = closeSheet;
  sheet.onclick = (e) => { if (e.target === sheet && !opts.noClose) closeSheet(); };
  mount && mount($('.sheet-body', sheet));
}
function closeSheet() { sheet.classList.remove('open'); sheet.innerHTML = ''; }
const cost = (n, cur) => `${CUR[cur].icon} ${fmt(n)}`;

// ---------- home ----------
function renderTop() {
  const lp = St.levelProgress(), S = St.S;
  $('#top').innerHTML = `
    <div class="lvl"><div class="lvl-badge">${lp.level}</div><div class="lvl-info"><b>Your Ship</b><div class="lvl-bar"><i style="width:${(lp.pct * 100).toFixed(0)}%"></i></div><small>Max wager vs you: ${maxWagerForLevel(lp.level)} 🪙</small></div></div>
    <div class="chips">${Object.keys(CUR).map(k => `<span class="chip ${k}" title="${CUR[k].name}">${CUR[k].icon}<b>${fmt(S[k])}</b></span>`).join('')}</div>`;
  const n = St.openReports(); const b = $('#rep-badge'); b.textContent = n; b.style.display = n ? '' : 'none';
  $('#idle-btn').classList.toggle('on', St.isIdle());
  $('#idle-btn').innerHTML = St.isIdle() ? '🛟 Idle: safe' : '🛟 Go idle';
  $('#mute-btn').textContent = sfx.muted ? '🔇' : '🔊';
}
St.onChange(() => { if (!battle) renderTop(); });
function showHome() {
  battle = null; stage?.dispose();
  stage = new Harbor(world, camera, canvas);
  hud.style.display = 'none'; home.style.display = '';
  renderTop();
}

// ---------- raid flow ----------
function raidSheet() {
  if (St.S.gold < HOUSE.minWager) return toast('Not enough gold to wager. Reset in ℹ️ to restock the demo purse.');
  if (!St.raidParty().length) return toast('Recruit some pirates first!');
  let rivals = St.scoutRivals();
  const draw = (el) => {
    el.innerHTML = `<p class="hint">Pick a ship to raid. You only get a quick look through the spyglass — traps stay hidden.</p>
    <div class="rivals">${rivals.map((r, i) => {
      const guns = r.assets.filter(id => ASSET[id].kind === 'gun').length, other = r.assets.filter(id => ASSET[id].kind !== 'gun' && ASSET[id].kind !== 'trap').length;
      return `<button class="rival" data-i="${i}"><span class="flag" style="background:${r.palette.flag}">🏴‍☠️</span>
        <span class="r-main"><b>${r.name}</b><small>“${r.ship}” · 🏆 ${r.trophies}</small><small>🔫 ${guns} guns · 🏗️ ${other} structures · 🪤 ?</small></span>
        <span class="r-side"><em>Lv ${r.level}</em><small>max ${r.maxWager} 🪙</small></span></button>`; }).join('')}</div>
    <button class="btn ghost wide" id="rescout">🔭 Scout again</button>`;
    $('#rescout', el).onclick = () => { rivals = St.scoutRivals(); draw(el); sfx.click(); };
    el.querySelectorAll('.rival').forEach(b => b.onclick = () => { sfx.click(); wagerSheet(rivals[+b.dataset.i]); });
  };
  openSheet('⚔️ Set Sail', '', draw);
}
function wagerSheet(rival) {
  const max = Math.min(rival.maxWager, Math.floor(St.S.gold));
  const st = { mode: 'abandon', wager: Math.max(HOUSE.minWager, Math.min(max, Math.round(max / 2 / 5) * 5)), side: 1 };
  const draw = (el) => {
    const w = st.wager, winPay = Math.round(w * (2 - HOUSE.fee));
    el.innerHTML = `
      <div class="rival static"><span class="flag" style="background:${rival.palette.flag}">🏴‍☠️</span><span class="r-main"><b>${rival.name}</b><small>“${rival.ship}”</small></span><span class="r-side"><em>Lv ${rival.level}</em></span></div>
      <h3>Game mode</h3>
      <div class="seg two" id="mode">
        <button data-v="abandon" class="${st.mode === 'abandon' ? 'on' : ''}"><b>☠️ Abandon Ship</b><small>Destroy the captain's bridge before the clock runs out. All or nothing.</small></button>
        <button data-v="pillage" class="${st.mode === 'pillage' ? 'on' : ''}"><b>💰 Pillage</b><small>Every asset has a price. Plunder half the ship to break even.</small></button>
      </div>
      <h3>Wager <span class="w-val">${w} 🪙</span></h3>
      <input type="range" id="wr" min="${HOUSE.minWager}" max="${max}" step="5" value="${w}">
      <div class="quick" id="quick"><button data-f="0">Min</button><button data-f="0.25">¼</button><button data-f="0.5">½</button><button data-f="1">Max</button></div>
      <h3>Approach</h3>
      <div class="seg two slim" id="side"><button data-v="1" class="${st.side === 1 ? 'on' : ''}">⬅️ Port side</button><button data-v="-1" class="${st.side === -1 ? 'on' : ''}">Starboard ➡️</button></div>
      <div class="payline">${st.mode === 'abandon'
        ? `Win pays <b>${winPay} 🪙</b> (+${winPay - w}) · Lose <b>−${w} 🪙</b>`
        : `Pays <b>2× wager × share plundered</b> · up to <b>${w * 2} 🪙</b>`}</div>
      <button class="btn big red wide" id="go">ATTACK!</button>
      <p class="fine">Outcome is drawn at random when you attack. See ℹ️ How it works.</p>`;
    $('#mode', el).onclick = (e) => { const b = e.target.closest('button'); if (b) { st.mode = b.dataset.v; draw(el); sfx.click(); } };
    $('#side', el).onclick = (e) => { const b = e.target.closest('button'); if (b) { st.side = +b.dataset.v; draw(el); sfx.click(); } };
    $('#wr', el).oninput = (e) => { st.wager = +e.target.value; $('.w-val', el).textContent = st.wager + ' 🪙'; };
    $('#wr', el).onchange = () => draw(el);
    $('#quick', el).onclick = (e) => { const b = e.target.closest('button'); if (b) { st.wager = Math.max(HOUSE.minWager, Math.round(max * +b.dataset.f / 5) * 5); draw(el); } };
    $('#go', el).onclick = () => startRaid(rival, st);
  };
  openSheet('🧭 Plan the raid', '', draw);
}
function startRaid(rival, st) {
  const outcome = st.mode === 'abandon' ? rollAbandon(st.wager) : rollPillage(st.wager);   // result is fixed here
  const loot = rollLoot(rival.level, outcome.f);
  if (!St.beginRound({ kind: 'raid', mode: st.mode, wager: st.wager, payout: outcome.payout, loot, f: outcome.f, rival: rival.name, endKind: outcome.endKind })) return toast('Not enough gold.');
  const lvl = St.shipLevel();
  const ally = Math.random() < 0.6 ? { name: 'Cap\'n ' + CAPTAIN_NAMES[Math.floor(Math.random() * CAPTAIN_NAMES.length)], palette: PALETTES[Math.floor(Math.random() * PALETTES.length)],
    crew: Array.from({ length: 3 + Math.floor(Math.random() * 3) }, () => ({ type: ['bo', 'ivan', 'jack'][Math.floor(Math.random() * 3)], tier: 0 })) } : null;
  startBattle({ outcome, side: st.side, wager: st.wager, ally,
    attacker: { name: 'You', palette: PLAYER_PALETTE, level: lvl, crew: St.raidParty() },
    defender: { name: rival.name, palette: rival.palette, level: rival.level, assets: rival.assets } });
}
function startBattle(cfg) {
  closeSheet(); stage?.dispose();
  home.style.display = 'none'; hud.style.display = '';
  cfg.speed = +params.get('speed') || 1;
  cfg.onEnd = endBattle;
  battle = stage = new Battle(world, camera, canvas, hud, cfg);
  window.__battle = battle;
}
function endBattle() {
  const r = St.settleRound();
  showHome();
  if (r) resultSheet(r);
}
function resultSheet(r) {
  const net = r.payout - r.wager, good = net > 0, even = net === 0;
  let title, sub;
  if (r.kind === 'defense') { title = good ? '🛡️ SHIP DEFENDED!' : '💥 SHIP OVERRUN'; sub = good ? `${r.rival}'s boarders never reached your bridge.` : `${r.rival} took your bridge.`; }
  else if (r.mode === 'abandon') { title = good ? '🏴‍☠️ VICTORY!' : '☠️ REPELLED'; sub = good ? `You sank ${r.rival}'s pride.` : (r.endKind === 'timeout' ? 'The bridge was still standing when time ran out.' : 'Your boarding party was wiped out.'); }
  else { title = r.f >= 1 ? '💰 CLEAN SWEEP!' : `💰 ${Math.round(r.f * 100)}% PLUNDERED`; sub = good ? 'More than half the ship is yours.' : even ? 'Exactly break-even.' : 'You needed half the ship to break even.'; }
  (good ? sfx.win : sfx.lose)();
  const loot = Object.entries(r.loot || {}).filter(([, v]) => v > 0).map(([k, v]) => `<span class="chip ${k}">${CUR[k].icon}<b>+${v}</b></span>`).join('');
  openSheet(title, `
    <p class="hint">${sub}</p>
    <div class="result ${good ? 'good' : even ? '' : 'bad'}">
      <div><span>Wager</span><b>${r.wager} 🪙</b></div>
      <div><span>Paid out</span><b>${r.payout} 🪙</b></div>
      <div class="net"><span>Net</span><b>${net >= 0 ? '+' : '−'}${Math.abs(net)} 🪙</b></div>
    </div>
    ${loot ? `<h3>Salvage</h3><div class="chips center">${loot}</div>` : ''}
    <div class="row"><button class="btn ghost" id="r-home">Harbor</button>${r.kind === 'raid' ? '<button class="btn red" id="r-again">Raid again</button>' : '<button class="btn" id="r-rep">Reports</button>'}</div>`,
  (el) => { $('#r-home', el).onclick = closeSheet; const a = $('#r-again', el); if (a) a.onclick = raidSheet; const p = $('#r-rep', el); if (p) p.onclick = reportsSheet; }, { cls: 'result-card' });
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
        $('#watch', e2).onclick = () => startBattle({ outcome, side: Math.random() < 0.5 ? 1 : -1, wager: stake, spectate: true,
          attacker: { name: m.rival.name, palette: m.rival.palette, level: m.rival.level, crew: m.rival.crew },
          defender: { name: 'You', palette: PLAYER_PALETTE, level: St.shipLevel(), assets: St.ownedAssetList(), crew: St.raidParty(), crewCount: Math.min(defenderSlots(St.shipLevel()), Math.max(3, St.crewCount())) } });
      }, { noClose: true });
    });
  };
  openSheet('📜 Raid reports', '', draw);
}

// ---------- shipyard + crew ----------
function shopSheet(tab = 'defense') {
  const tabs = { defense: '🛡️ Defences', construction: '🏗️ Construction', special: '✨ Special' };
  const draw = (el) => {
    const lvl = St.shipLevel();
    el.innerHTML = `<div class="tabs">${Object.entries(tabs).map(([k, v]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('')}</div>
      <div class="cards">${ASSETS.filter(a => a.cat === tab).map(a => {
        const have = St.S.assets[a.id] || 0, locked = lvl < a.unlock, full = have >= a.max;
        const stat = a.produces ? `+${a.produces.perHour}/h ${CUR[a.produces.cur].icon}` : a.kind === 'trap' ? `🪤 hidden · ${a.dmg} dmg` : a.dmg ? `⚔️ ${a.dmg} · ❤️ ${a.hp}` : `❤️ ${a.hp}`;
        return `<div class="card ${locked ? 'locked' : ''}"><div class="c-head"><b>${a.name}</b><span class="own">${have}/${a.max}</span></div><p>${a.desc}</p><small class="stat">${stat}</small>
          <div class="c-buy">${locked ? `<span class="lock">🔒 Ship level ${a.unlock}</span>` : full ? '<span class="lock">Maxed</span>' :
            `<button class="btn small" data-id="${a.id}" ${St.canAfford(a.cost, a.cur) ? '' : 'disabled'}>${cost(a.cost, a.cur)}</button><button class="btn small gold" data-id="${a.id}" data-g="1" ${St.S.gold >= St.goldPrice(a.cost, a.cur) ? '' : 'disabled'}>🪙 ${St.goldPrice(a.cost, a.cur)}</button>`}</div></div>`; }).join('')}</div>`;
    $('.tabs', el).onclick = (e) => { const b = e.target.closest('button'); if (b) { tab = b.dataset.t; draw(el); } };
    el.querySelectorAll('.c-buy button').forEach(b => b.onclick = () => { if (St.buyAsset(b.dataset.id, !!b.dataset.g)) { sfx.coin(); toast(`Built ${ASSET[b.dataset.id].name}!`); stage?.rebuild?.(); draw(el); } });
  };
  openSheet('⚓ Shipyard', '', draw);
}
function crewSheet() {
  const draw = (el) => {
    const lvl = St.shipLevel();
    el.innerHTML = `<p class="hint">All ${St.crewCount()} of your pirates can raid (up to ${raidPartyCap(lvl)} per raid). ${defenderSlots(lvl)} stay on deck to defend.</p>
      <div class="cards">${PIRATES.map(p => {
        const c = St.S.crew[p.id], n = c?.n || 0, locked = lvl < p.unlock, full = n >= (p.max || 12), canUp = c && n && c.tier < p.upgrades.length;
        return `<div class="card ${locked ? 'locked' : ''}"><div class="c-head"><i class="face" style="background:${p.look.body}">${p.name[0]}</i><b>${n ? St.pirateTitle(p.id) : p.name}</b><span class="own">×${n}</span></div><p>${p.desc}</p>
          <small class="stat">⚔️ ${p.dmg} · ❤️ ${p.hp} · 🎯 ${p.range} · 👟 ${p.speed} · ${p.weapon}</small>
          <div class="c-buy">${locked ? `<span class="lock">🔒 Ship level ${p.unlock}</span>` : `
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
  const r = theoreticalRTP(), pc = (x) => (x * 100).toFixed(1) + '%', pr = St.productionRates();
  openSheet('ℹ️ How it works', `
    <h3>The game</h3>
    <p>Build up your ship, recruit a crew, and raid rival ships for gold. Rivals raid you back while you're away.</p>
    <ul><li><b>☠️ Abandon Ship</b> — destroy the captain's bridge inside ${HOUSE.abandonSeconds}s. Win pays your wager × ${(2 - HOUSE.fee).toFixed(2)} (a ${HOUSE.fee * 100}% fee comes out of winnings).</li>
    <li><b>💰 Pillage</b> — each asset is worth a share of the ship. You're paid 2× your wager × the share plundered, so half the ship is break-even.</li>
    <li><b>📜 Defence</b> — when you're raided you see the rival's wager, then Pass, Double down or take Insurance before the replay.</li></ul>
    <h3>Fair play</h3>
    <div class="fair">
      <p><b>Every result is a random draw.</b> It is made the moment you place a wager, before the battle starts. What you do during the battle — boarding method, targets, broadsides — is for show and does <b>not</b> change what you win or lose. Your ship level sets wager limits; it does not change the odds.</p>
      <p><b>Rival and allied captains are computer-controlled.</b> There are no other human players in a battle.</p>
      <p>Abandon Ship win chance: <b>${pc(HOUSE.abandonWinProb)}</b> · return to player <b>${pc(r.abandon)}</b><br>Pillage return to player: <b>${pc(r.pillage)}</b><br>Defence win chance: <b>${pc(HOUSE.defendWinProb)}</b> · return to player <b>${pc(r.defense)}</b></p>
      <p>Gold in this build is play money with no cash value.</p>
    </div>
    <h3>Currencies</h3>
    <ul><li>🪙 <b>Gold</b> — wagered and won in battles; buys anything.</li><li>🥈 <b>Silver</b> — from mines; buys construction. (+${Math.round(pr.silver)}/h)</li><li>🧨 <b>Gunpowder</b> — from mills and defences; buys defences. (+${Math.round(pr.powder)}/h)</li><li>🥃 <b>Rum</b> — from stills; recruits and upgrades pirates. (+${Math.round(pr.rum)}/h)</li><li>💎 <b>Jewels</b> — rare; buys specials. (+${pr.jewels.toFixed(1)}/h)</li></ul>
    <h3>Your log</h3>
    <p>Rounds: ${St.S.stats.raids} · Wagered: ${fmt(St.S.stats.wagered)} 🪙 · Paid out: ${fmt(St.S.stats.paid)} 🪙</p>
    <button class="btn ghost wide" id="reset">Reset demo save</button>`,
  (el) => { $('#reset', el).onclick = () => { if (confirm('Wipe your ship and start over?')) { St.resetGame(); closeSheet(); showHome(); } }; });
}

// ---------- boot ----------
St.load();
St.tickProduction();
const settled = St.settleRound();                 // a round interrupted by closing the app still pays what was drawn
St.pumpIncoming(); St.save();
$('#sail').onclick = () => { sfx.click(); raidSheet(); };
$('#nav-shop').onclick = () => { sfx.click(); shopSheet(); };
$('#nav-crew').onclick = () => { sfx.click(); crewSheet(); };
$('#nav-rep').onclick = () => { sfx.click(); reportsSheet(); };
$('#nav-info').onclick = () => { sfx.click(); infoSheet(); };
$('#idle-btn').onclick = () => { St.toggleIdle(); toast(St.isIdle() ? `Ship idle: nobody can raid you for ${HOUSE.idleHours}h.` : 'Back in open water — you can be raided.'); };
$('#mute-btn').onclick = () => { sfx.toggle(); renderTop(); };
showHome();
requestAnimationFrame(frame);
if (settled) toast(`Your last round was settled: ${settled.payout - settled.wager >= 0 ? '+' : '−'}${Math.abs(settled.payout - settled.wager)} 🪙`);
else if (!St.S.seenIntro) { St.S.seenIntro = true; St.save(); infoSheet(); }
setInterval(() => {
  St.tickProduction();
  if (St.pumpIncoming() && !battle) toast('🚨 A rival captain raided your ship! Check Reports.');
  St.save();
}, 5000);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.__qfb = St;
