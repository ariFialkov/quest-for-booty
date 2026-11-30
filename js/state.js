// Persistent player state + economy helpers.
import { ASSET, ASSETS, PIRATE, PIRATES, PER_GOLD, HOUSE, PROD_SPEED, goldValue, maxWagerForLevel, raidPartyCap,
  CAPTAIN_NAMES, SHIP_NAMES, PALETTES } from './data.js';

const KEY = 'qfb-save-v1';
const fresh = () => ({
  gold: 1000, silver: 600, powder: 250, rum: 150, jewels: 3,
  crew: { bo: { n: 5, tier: 0 }, ivan: { n: 1, tier: 0 }, jack: { n: 2, tier: 0 } },
  assets: { swivel: 2, kegs: 2, bucket: 1, still1: 1, mill1: 1, mine: 1 },
  stats: { raids: 0, wins: 0, wagered: 0, paid: 0, defended: 0 },
  inbox: [], nextAttackAt: Date.now() + 90e3, idleUntil: 0,
  lastTick: Date.now(), pending: null, seenIntro: false, stores: {}, builds: [],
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
    if (raw) S = { ...fresh(), ...JSON.parse(raw) };
  } catch { S = fresh(); }
  return S;
}
export function resetGame() { S = fresh(); save(); }

// ---- Ship value / level ----
export function shipValue() {
  let v = 0;
  for (const [id, n] of Object.entries(S.assets)) if (ASSET[id]) v += n * goldValue(ASSET[id].cost, ASSET[id].cur);
  for (const [id, c] of Object.entries(S.crew)) if (PIRATE[id]) v += c.n * goldValue(PIRATE[id].cost, PIRATE[id].costCur) * (1 + c.tier * 0.5);
  return v;
}
export const levelForValue = (v) => Math.max(1, Math.min(20, Math.floor(1 + Math.sqrt(v / 40))));
export const shipLevel = () => levelForValue(shipValue());
export function levelProgress() {
  const v = shipValue(), l = levelForValue(v);
  const lo = 40 * (l - 1) ** 2, hi = 40 * l ** 2;
  return { level: l, pct: l >= 20 ? 1 : Math.min(1, (v - lo) / (hi - lo)) };
}

// ---- Spending ----
export const canAfford = (cost, cur) => S[cur] >= cost;
export const goldPrice = (cost, cur) => Math.max(1, Math.ceil(goldValue(cost, cur)));
function pay(cost, cur, useGold) {
  if (useGold) { const g = goldPrice(cost, cur); if (S.gold < g) return false; S.gold -= g; return true; }
  if (S[cur] < cost) return false;
  S[cur] -= cost; return true;
}
export function buyAsset(id, useGold = false) {
  const a = ASSET[id], have = assetCount(id);
  if (!a || have >= a.max || shipLevel() < a.unlock) return false;
  if (!pay(a.cost, a.cur, useGold)) return false;
  const now = Date.now();
  S.builds.push({ id, start: now, done: now + buildSeconds(a) * 1000 });   // the crew builds it in the harbour scene
  save(); return true;
}
export const assetCount = (id) => (S.assets[id] || 0) + S.builds.filter(b => b.id === id).length;
export const buildSeconds = (a) => Math.round(Math.min(45, Math.max(6, 5 + goldValue(a.cost, a.cur) * 3)));
export function completeBuilds(now = Date.now()) {
  const done = S.builds.filter(b => b.done <= now);
  if (!done.length) return done;
  S.builds = S.builds.filter(b => b.done > now);
  for (const b of done) S.assets[b.id] = (S.assets[b.id] || 0) + 1;
  save(); return done;
}
export const crewCount = () => Object.values(S.crew).reduce((s, c) => s + c.n, 0);
export function buyPirate(id, useGold = false) {
  const p = PIRATE[id], c = S.crew[id] || { n: 0, tier: 0 };
  if (!p || c.n >= (p.max || 12) || shipLevel() < p.unlock) return false;
  if (!pay(p.cost, p.costCur, useGold)) return false;
  c.n++; S.crew[id] = c; save(); return true;
}
export const upgradeCost = (id) => { const p = PIRATE[id], c = S.crew[id]; return Math.round(p.cost * 3 * ((c?.tier || 0) + 1)); };
export function upgradePirate(id, useGold = false) {
  const p = PIRATE[id], c = S.crew[id];
  if (!c || c.tier >= p.upgrades.length) return false;
  if (!pay(upgradeCost(id), p.costCur, useGold)) return false;
  c.tier++; save(); return true;
}
export const pirateTitle = (id) => { const p = PIRATE[id], t = S.crew[id]?.tier || 0; return t ? p.upgrades[t - 1] : p.name; };

/** Crew you take on a raid: everything you own, capped by level. */
export function raidParty() {
  const cap = raidPartyCap(shipLevel()), out = [];
  for (const p of PIRATES) {
    const c = S.crew[p.id];
    for (let i = 0; c && i < c.n && out.length < cap; i++) out.push({ type: p.id, tier: c.tier });
  }
  return out;
}
export function ownedAssetList() {
  const out = [];
  for (const a of ASSETS) for (let i = 0; i < (S.assets[a.id] || 0); i++) out.push(a.id);
  return out;
}

// ---- Idle production (non-cash currencies only) ----
export function productionRates() {
  const r = { silver: 0, powder: 0, rum: 0, jewels: 0 };
  const carl = S.crew.carl?.n ? 1.5 : 1;
  for (const [id, n] of Object.entries(S.assets)) {
    const p = ASSET[id]?.produces;
    if (p) r[p.cur] += n * p.perHour * (p.cur === 'jewels' || p.cur === 'silver' ? carl : 1);
  }
  return r;
}
export function tickProduction(now = Date.now()) {
  const hrs = Math.min(8, (now - S.lastTick) / 3.6e6);
  S.lastTick = now;
  if (hrs <= 0) return;
  const carl = S.crew.carl?.n ? 1.5 : 1;
  for (const [id, n] of Object.entries(S.assets)) {
    const p = ASSET[id]?.produces; if (!p) continue;
    const rate = n * p.perHour * (p.cur === 'jewels' || p.cur === 'silver' ? carl : 1) * PROD_SPEED;
    S.stores[id] = Math.min(storeCap(id), (S.stores[id] || 0) + rate * hrs);   // waits in the building until collected
  }
}
export const storeCap = (id) => Math.max(2, (S.assets[id] || 0) * ASSET[id].produces.perHour * PROD_SPEED / 6);
export function collect(id) {
  const amt = Math.floor(S.stores[id] || 0), cur = ASSET[id].produces.cur;
  if (amt < 1) return null;
  S.stores[id] -= amt; S[cur] += amt; save();
  return { cur, amt };
}

// ---- Rivals ----
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export function makeRival(level) {
  const lvl = Math.max(1, level);
  const pool = ASSETS.filter(a => a.unlock <= lvl && a.cat !== 'special');
  const assets = [];
  const want = Math.min(14, 5 + lvl + Math.floor(Math.random() * 3));
  let guard = 0;
  while (assets.length < want && guard++ < 200) {
    const a = pick(pool);
    if (assets.filter(x => x === a.id).length < a.max) assets.push(a.id);
  }
  if (!assets.some(id => ASSET[id].kind === 'gun')) assets.push('swivel');
  const crewPool = PIRATES.filter(p => p.unlock <= lvl && !p.max);
  return {
    name: 'Cap\'n ' + pick(CAPTAIN_NAMES), ship: pick(SHIP_NAMES), level: lvl, palette: pick(PALETTES),
    assets, maxWager: maxWagerForLevel(lvl), trophies: 80 * lvl + Math.floor(Math.random() * 120),
    crew: Array.from({ length: Math.min(6 + lvl * 2, 18) }, () => ({ type: pick(crewPool).id, tier: 0 })),
  };
}
export function scoutRivals() {
  const l = shipLevel();
  return [makeRival(Math.max(1, l - 1)), makeRival(l), makeRival(l + 1 + Math.floor(Math.random() * 2))]
    .sort(() => Math.random() - 0.5);
}

// ---- Incoming raids (rival captains attacking you) ----
export const isIdle = () => S.idleUntil > Date.now();
export function toggleIdle() {
  S.idleUntil = isIdle() ? 0 : Date.now() + HOUSE.idleHours * 3.6e6;
  save();
}
export function pumpIncoming(now = Date.now()) {
  S.inbox = S.inbox.filter(m => m.resolved || m.expires > now);      // unanswered raids simply lapse
  if (S.inbox.length > 12) S.inbox = S.inbox.slice(-12);
  const open = S.inbox.filter(m => !m.resolved).length;
  if (now < S.nextAttackAt) return false;
  S.nextAttackAt = now + (150 + Math.random() * 240) * 1000;
  if (isIdle() || open >= 3) return false;
  const lvl = shipLevel(), cap = Math.min(maxWagerForLevel(lvl), Math.floor(S.gold * 0.1));
  if (cap < HOUSE.minWager) return false;
  const rival = makeRival(Math.max(1, lvl + Math.floor(Math.random() * 3) - 1));
  const wager = Math.max(HOUSE.minWager, Math.round(cap * (0.3 + Math.random() * 0.7) / 5) * 5);
  S.inbox.push({ id: now, rival, wager, at: now, expires: now + 24 * 3.6e6, resolved: false });
  return true;
}
export const openReports = () => S.inbox.filter(m => !m.resolved).length;

// ---- Wallet: stake is taken when the round starts, payout is fixed at that moment. ----
export function beginRound(round) {           // round: {wager, payout, loot, label}
  if (S.gold < round.wager) return false;
  S.gold -= round.wager;
  S.pending = round;
  S.stats.raids++; S.stats.wagered += round.wager;
  save(); return true;
}
export function settleRound() {
  const r = S.pending;
  if (!r) return null;
  S.gold += r.payout; S.stats.paid += r.payout;
  if (r.payout > r.wager) S.stats.wins++;
  for (const k in (r.loot || {})) S[k] += r.loot[k];
  S.pending = null;
  save(); return r;
}
export { PER_GOLD };
