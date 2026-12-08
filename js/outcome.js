// Battle staging.
// No result is drawn here. Every round's prize comes from the platform (see platform.js): this module only turns a
// finished result (stake, prize) into a plan for the 3D battle, so the fight lands on it. The dice below are
// cosmetic: how fast the fight unfolds, how a lost one ends, and the side loot of in-game resources.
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
  } else if (f < 0.03) {
    endKind = 'stifle';                       // nothing to show for it: the boarders are thrown back early
    tEnd = duration * between(0.2, 0.32, r);
  } else if (r() < 0.6) {
    endKind = 'stifle';                       // boarding party is wiped out
    tEnd = duration * Math.min(0.93, 0.38 + 0.5 * f + between(-0.06, 0.1, r));
  } else {
    endKind = 'timeout';                      // clock runs out
    tEnd = duration;
  }
  return { f, duration, tEnd, endKind, curve: makeCurve(r) };
}

/**
 * A raid the player launches.
 *  - Destroy ('abandon'): the bridge falls exactly when the round pays; the prize is the captain's chest.
 *  - Pillage: the share of the ship plundered is prize / (2 x stake), so half the ship breaks even. A prize above
 *    2 x stake is a clean sweep plus a bonus (the captain's hoard).
 */
export function stageRaid(mode, stake, prize, r = rand) {
  if (mode === 'pillage') {
    const f = Math.min(1, prize / (stake * 2)), full = f >= 1;
    return { mode, wager: stake, payout: prize, win: prize > stake, net: prize - stake, bonus: Math.max(0, prize - stake * 2), ...plan(f, HOUSE.pillageSeconds, full, r) };
  }
  const win = prize > 0, f = win ? 1 : between(0.35, 0.93, r);          // on a loss the bridge still takes visible damage, it just never falls
  return { mode: 'abandon', wager: stake, payout: prize, win, net: prize - stake, bonus: 0, ...plan(f, HOUSE.abandonSeconds, win, r) };
}

/** A rival's raid on the player: the ship holds exactly when the round pays. f is the ATTACKER's progress on the player's bridge. */
export function stageDefense(stake, prize, r = rand) {
  const held = prize > 0, f = held ? between(0.35, 0.93, r) : 1;
  return { mode: 'abandon', wager: stake, payout: prize, win: held, net: prize - stake, bonus: 0, ...plan(f, HOUSE.abandonSeconds, !held, r) };
}

/** Non-cash side loot (silver / powder / rum) scaled by how the raid went. In-game resources only: never money. */
export function rollLoot(level, f, r = rand) {
  const k = (0.3 + f) * (1 + level * 0.35);
  return {
    silver: Math.round(between(40, 90, r) * k),
    powder: Math.round(between(15, 40, r) * k),
    rum: Math.round(between(10, 28, r) * k),
    jewels: f >= 1 && r() < 0.5 ? 1 : 0,
  };
}
