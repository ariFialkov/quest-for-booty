// Persistent player state + economy helpers.
import { ASSET, ASSETS, PIRATE, PIRATES, HOUSE, PROD_SPEED, goldValue, raidPartyCap,
  CAPTAIN_NAMES, SHIP_NAMES, PALETTES } from './data.js';
import { shipSpec, SHIPS, MAX_TIER, fits, findSpot, autoLayout } from './ships.js';

const KEY = 'qfb-save-v2';
const START = ['swivel', 'swivel', 'kegs', 'kegs', 'bucket', 'still1', 'mill1', 'mine'];
const fresh = () => ({
  silver: 600, powder: 250, rum: 150, jewels: 3,
  ship: 1, shipBuild: null, layout: autoLayout(1, START), uid: 100,
  crew: { bo: { n: 5, tier: 0 }, ivan: { n: 1, tier: 0 }, jack: { n: 2, tier: 0 } },
  stats: { raids: 0, wins: 0, wagered: 0, paid: 0 },
  inbox: [], nextAttackAt: Date.now() + 90e3, idleUntil: 0,
  lastTick: Date.now(), pending: null, seenIntro: false, stores: {},
});

export let S = fresh();
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode etc. */ }
  listeners.forEach(fn => fn(S));
}
export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { S = { ...fresh(), ...JSON.parse(raw) }; refit(); }          // hull sizes can change between versions: re-seat anything that no longer fits
  } catch { S = fresh(); }
  return S;
}
export function resetGame() { S = fresh(); save(); }

// ---- Ship class (the "town hall") ----
export const shipLevel = () => S.ship;
export const spec = () => shipSpec(S.ship);
export const nextShip = () => S.ship < MAX_TIER ? SHIPS[S.ship] : null;
export function startShipUpgrade() {
  const n = nextShip(); if (!n || S.shipBuild) return false;
  if (!pay(n.cost, 'silver')) return false;
  const now = Date.now(); S.shipBuild = { start: now, done: now + n.secs * 1000 };
  save(); return true;
}
/** Moving to a bigger hull: keep every asset where it is if the cell still exists, otherwise find it a new home. */
function refit() {
  const s = spec(), old = S.layout; S.layout = [];
  for (const e of old) {
    if (fits(s, S.layout, e.id, e.cx, e.cz)) S.layout.push(e);
    else { const p = findSpot(s, S.layout, e.id); if (p) S.layout.push({ ...e, ...p }); }
  }
}
/** What the next class unlocks, for the upgrade screen. */
export function unlocksAt(tier) {
  return { assets: ASSETS.filter(a => a.unlock === tier), crew: PIRATES.filter(p => p.unlock === tier) };
}

// ---- Layout (deck grid) ----
export const built = () => S.layout.filter(e => !e.done);
export const owned = (id) => S.layout.reduce((n, e) => n + (e.id === id && !e.done ? 1 : 0), 0);
export const assetCount = (id) => S.layout.reduce((n, e) => n + (e.id === id ? 1 : 0), 0);
export const ownedAssetList = () => built().map(e => e.id);
export const freeCells = () => spec().free - S.layout.reduce((n, e) => n + (ASSET[e.id].size || 1) ** 2, 0);
export function moveAsset(u, cx, cz) {
  const e = S.layout.find(x => x.u === u);
  if (!e || !fits(spec(), S.layout, e.id, cx, cz, e)) return false;
  e.cx = cx; e.cz = cz; save(); return true;
}
export function shipValue() {
  let v = 0;
  for (const e of built()) v += goldValue(ASSET[e.id].cost, ASSET[e.id].cur);
  for (const [id, c] of Object.entries(S.crew)) if (PIRATE[id]) v += c.n * goldValue(PIRATE[id].cost, PIRATE[id].costCur) * (1 + c.tier * 0.5);
  return Math.round(v);
}

// ---- Spending ----
export const canAfford = (cost, cur) => S[cur] >= cost;
function pay(cost, cur) {                    // in-game resources only: the platform balance is never spent here
  if (S[cur] < cost) return false;
  S[cur] -= cost; return true;
}
export const buildSeconds = (a) => Math.round(Math.min(45, Math.max(6, 5 + goldValue(a.cost, a.cur) * 3)));
/** Returns the new layout entry (under construction), or a string saying why not. */
export function buyAsset(id) {
  const a = ASSET[id];
  if (!a || assetCount(id) >= a.max || S.ship < a.unlock) return 'locked';
  const spot = findSpot(spec(), S.layout, id);
  if (!spot) return 'nospace';
  if (!pay(a.cost, a.cur)) return 'funds';
  const now = Date.now(), e = { u: ++S.uid, id, ...spot, start: now, done: now + buildSeconds(a) * 1000 };
  S.layout.push(e); save(); return e;
}
/** Finishes any construction whose timer has run out. Returns { assets:[entries], ship:bool }. */
export function completeBuilds(now = Date.now()) {
  const out = { assets: [], ship: false };
  for (const e of S.layout) if (e.done && e.done <= now) { delete e.done; delete e.start; out.assets.push(e); }
  if (S.shipBuild && S.shipBuild.done <= now) { S.shipBuild = null; S.ship++; refit(); out.ship = true; }
  if (out.assets.length || out.ship) save();
  return out;
}
export const crewCount = () => Object.values(S.crew).reduce((s, c) => s + c.n, 0);
export function buyPirate(id) {
  const p = PIRATE[id], c = S.crew[id] || { n: 0, tier: 0 };
  if (!p || c.n >= (p.max || 12) || S.ship < p.unlock) return false;
  if (!pay(p.cost, p.costCur)) return false;
  c.n++; S.crew[id] = c; save(); return true;
}
export const upgradeCost = (id) => { const p = PIRATE[id], c = S.crew[id]; return Math.round(p.cost * 3 * ((c?.tier || 0) + 1)); };
export function upgradePirate(id) {
  const p = PIRATE[id], c = S.crew[id];
  if (!c || c.tier >= p.upgrades.length) return false;
  if (!pay(upgradeCost(id), p.costCur)) return false;
  c.tier++; save(); return true;
}
export const pirateTitle = (id) => { const p = PIRATE[id], t = S.crew[id]?.tier || 0; return t ? p.upgrades[t - 1] : p.name; };

/** Crew you take on a raid: everything you own, capped by ship class. */
export function raidParty() {
  const cap = raidPartyCap(S.ship), out = [];
  for (const p of PIRATES) {
    const c = S.crew[p.id];
    for (let i = 0; c && i < c.n && out.length < cap; i++) out.push({ type: p.id, tier: c.tier });
  }
  return out;
}

// ---- Idle production (non-cash currencies only) ----
const carlBoost = (cur) => (S.crew.carl?.n && (cur === 'jewels' || cur === 'silver')) ? 1.5 : 1;
export function productionRates() {
  const r = { silver: 0, powder: 0, rum: 0, jewels: 0 };
  for (const e of built()) { const p = ASSET[e.id].produces; if (p) r[p.cur] += p.perHour * carlBoost(p.cur) * PROD_SPEED; }
  return r;
}
export function tickProduction(now = Date.now()) {
  const hrs = Math.min(8, (now - S.lastTick) / 3.6e6);
  S.lastTick = now;
  if (hrs <= 0) return;
  for (const a of ASSETS) {
    const n = a.produces ? owned(a.id) : 0; if (!n) continue;
    S.stores[a.id] = Math.min(storeCap(a.id), (S.stores[a.id] || 0) + n * a.produces.perHour * carlBoost(a.produces.cur) * PROD_SPEED * hrs);   // waits in the building until collected
  }
}
export const storeCap = (id) => Math.max(2, owned(id) * ASSET[id].produces.perHour * PROD_SPEED / 6);
export function collect(id) {
  const amt = Math.floor(S.stores[id] || 0), cur = ASSET[id].produces.cur;
  if (amt < 1) return null;
  S.stores[id] -= amt; S[cur] += amt; save();
  return { cur, amt };
}

// ---- Rivals ----
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export function makeRival(tier) {
  const lvl = Math.min(MAX_TIER, Math.max(1, tier)), s = shipSpec(lvl);
  const pool = ASSETS.filter(a => a.unlock <= lvl && a.cat !== 'special');
  const ids = [], want = Math.round(s.free * (0.3 + Math.random() * 0.2));
  let guard = 0, cells = 0;
  while (cells < want && guard++ < 300) {
    const a = pick(pool);
    if (ids.filter(x => x === a.id).length < a.max) { ids.push(a.id); cells += a.size ** 2; }
  }
  if (!ids.some(id => ASSET[id].kind === 'gun')) ids.push('swivel');
  const crewPool = PIRATES.filter(p => p.unlock <= lvl && !p.max);
  return {
    name: 'Cap\'n ' + pick(CAPTAIN_NAMES), ship: pick(SHIP_NAMES), level: lvl, cls: s.name, palette: pick(PALETTES),
    layout: autoLayout(lvl, ids), trophies: 150 * lvl + Math.floor(Math.random() * 140),
    crew: Array.from({ length: Math.min(4 + lvl * 3, 20) }, () => ({ type: pick(crewPool).id, tier: 0 })),
  };
}

// ---- Incoming raids (rival captains attacking you) ----
export const isIdle = () => S.idleUntil > Date.now();
export function toggleIdle() {
  S.idleUntil = isIdle() ? 0 : Date.now() + HOUSE.idleHours * 3.6e6;
  save();
}
/** amounts: the stakes the platform offers (ascending); balance: the player's platform balance. A rival's stake is always one of those amounts. */
export function pumpIncoming(amounts = [], balance = 0, now = Date.now()) {
  S.inbox = S.inbox.filter(m => m.resolved || m.expires > now);      // unanswered raids simply lapse
  if (S.inbox.length > 12) S.inbox = S.inbox.slice(-12);
  const open = S.inbox.filter(m => !m.resolved).length;
  if (now < S.nextAttackAt) return false;
  S.nextAttackAt = now + (150 + Math.random() * 240) * 1000;
  if (isIdle() || open >= 3) return false;
  const can = amounts.filter(a => a <= balance);
  if (!can.length) return false;
  const modest = can.filter(a => a <= balance * 0.1), from = modest.length ? modest : can.slice(0, 1);
  const rival = makeRival(S.ship + Math.floor(Math.random() * 3) - 1);
  S.inbox.push({ id: now, rival, wager: pick(from), at: now, expires: now + 24 * 3.6e6, resolved: false });
  return true;
}
export const openReports = () => S.inbox.filter(m => !m.resolved).length;

// ---- Rounds ----
// The stake and the prize are moved by the platform. What is kept here is only what the game needs to finish
// telling the story of a round (and its side loot of in-game resources) if the page is reloaded mid-battle.
export function beginRound(round) {           // round: {roundId, kind, mode, wager, payout, loot, f, rival, endKind}
  S.pending = round;
  S.stats.raids++; S.stats.wagered += round.wager;
  save();
}
/** Call once the platform has collected the round. */
export function settleRound() {
  const r = S.pending;
  if (!r) return null;
  S.stats.paid += r.payout;
  if (r.payout > r.wager) S.stats.wins++;
  for (const k in (r.loot || {})) if (k !== 'gold') S[k] += r.loot[k];
  S.pending = null;
  save(); return r;
}
