// Round outcome engine.
// The result of every round is drawn HERE, once, at the moment the wager is placed.
// Nothing that happens in the 3D battle feeds back into it: battle.js receives the
// finished outcome and stages a fight that lands on it.
//
// NOTE: for a real-money deployment this module must run on a server (certified RNG);
// the client would only receive { payout, plan } after the wager is accepted.
import { HOUSE } from './data.js';

export function rand() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 4294967296;
}
const between = (a, b, r = rand) => a + (b - a) * r();

// A monotone 0→1 pacing curve with random plateaus and bursts, so no two fights unfold alike.
function makeCurve(r = rand) {
  const n = 7, inc = [];
  let sum = 0;
  for (let i = 0; i < n; i++) { const v = 0.25 + r() * r() * 2.2; inc.push(v); sum += v; }
  const knots = [0];
  let acc = 0;
  for (const v of inc) { acc += v / sum; knots.push(acc); }
  knots[n] = 1;
  return knots;
}
export function curveAt(knots, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const n = knots.length - 1, f = x * n, i = Math.floor(f);
  return knots[i] + (knots[i + 1] - knots[i]) * (f - i);
}

// Staging plan shared by all modes: how far the attack gets (f), when it ends, and how.
function plan(f, duration, attackWins, r = rand) {
  let endKind, tEnd;
  if (attackWins) {
    endKind = 'win';
    tEnd = duration * between(0.55, 0.96, r);
  } else if (r() < 0.6) {
    endKind = 'stifle';                       // boarding party is wiped out
    tEnd = duration * Math.min(0.93, 0.38 + 0.5 * f + between(-0.06, 0.1, r));
  } else {
    endKind = 'timeout';                      // clock runs out
    tEnd = duration;
  }
  return { f, duration, tEnd, endKind, curve: makeCurve(r) };
}

/** Abandon Ship: all-or-nothing. Win pays wager × (2 − fee). */
export function rollAbandon(wager, r = rand) {
  const win = r() < HOUSE.abandonWinProb;
  const payout = win ? Math.round(wager * (2 - HOUSE.fee)) : 0;
  // On a loss the bridge still takes visible damage, it just never falls.
  const f = win ? 1 : between(0.35, 0.93, r);
  return { mode: 'abandon', wager, win, payout, net: payout - wager, ...plan(f, HOUSE.abandonSeconds, win, r) };
}

/** Pillage: payout = wager × 2 × fraction plundered. Half the ship = break even. */
export function rollPillage(wager, r = rand) {
  let u = r(), band = HOUSE.pillageBands[HOUSE.pillageBands.length - 1];
  for (const b of HOUSE.pillageBands) { if (u < b.p) { band = b; break; } u -= b.p; }
  const raw = between(band.min, band.max, r);
  const payout = Math.round(wager * 2 * raw);
  const f = payout / (wager * 2);             // snap so the booty shown equals the payout exactly
  const full = f >= 1;
  return { mode: 'pillage', wager, win: payout > wager, payout, net: payout - wager, ...plan(f, HOUSE.pillageSeconds, full, r) };
}

/** Defence: a rival raided you. stake = what you have riding on it after your counter-wager choice. */
export function rollDefense(stake, r = rand) {
  const win = r() < HOUSE.defendWinProb;      // win = your ship held
  const payout = win ? Math.round(stake * (2 - HOUSE.fee)) : 0;
  const f = win ? between(0.35, 0.93, r) : 1; // f is the ATTACKER's progress on your bridge
  return { mode: 'abandon', wager: stake, win, payout, net: payout - stake, ...plan(f, HOUSE.abandonSeconds, !win, r) };
}

/** Non-cash side loot (silver / powder / rum) scaled by how the raid went. Cosmetic economy only. */
export function rollLoot(level, f, r = rand) {
  const k = (0.3 + f) * (1 + level * 0.35);
  return {
    silver: Math.round(between(40, 90, r) * k),
    powder: Math.round(between(15, 40, r) * k),
    rum: Math.round(between(10, 28, r) * k),
    jewels: f >= 1 && r() < 0.5 ? 1 : 0,
  };
}

export const theoreticalRTP = () => ({
  abandon: HOUSE.abandonWinProb * (2 - HOUSE.fee),
  pillage: 2 * HOUSE.pillageBands.reduce((s, b) => s + b.p * (b.min + b.max) / 2, 0),
  defense: HOUSE.defendWinProb * (2 - HOUSE.fee),
});
