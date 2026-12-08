// Rollerz platform gateway. This is the ONLY module that talks to the SDK (window.RollerzSDK) and to Ragency
// (window.ragency); both are loaded by script tags in index.html.
//
// Money rules this module enforces:
//   * The balance, the stakes a player may choose and every prize come from the platform. Nothing here, or anywhere
//     else in the game, draws a result or computes a prize: a round pays exactly result.totalWinAmount.
//   * One round at a time: play -> (the battle is staged) -> report to Ragency -> collect.
//   * A round left open by a reload or a crash is collected at the next connect, from the server's own record
//     (session.resume), never from anything saved in the browser.
//   * Unknown outcomes are never guessed. If the server cannot confirm a play, the player is asked to reload.
// Every amount is a whole number of minor units, as the SDK returns it.

const ENGINE = 'SINGLE_SHOT';
// One engine, three presets-by-purpose. A name the session does not offer falls back to the engine's default.
const PRESETS = { abandon: 'spiky', defense: 'spiky', pillage: 'ragency' };
const SESSION_END = ['SESSION_EXPIRED', 'PLAYER_UNAUTHORIZED', 'SERVER_UNAUTHORIZED', 'LAUNCH_CREDENTIAL_MISSING'];
const STOP = { BLOCKED_TERRITORY: null, LAUNCH_KEY_IN_USE: 'The game is already open in another window. Keep playing there.', ENGINE_NOT_AVAILABLE: 'This game is not available right now.' };
const RELOAD = ['RECOVER_REQUIRED', 'CLIENT_TIMEOUT', 'ROUND_OPEN', 'BAD_RESULT'];
const RETRY = ['BRIDGE_NOT_READY', 'PLAY_IN_PROGRESS', 'OPEN_TIMEOUT', 'BRIDGE_READY_TIMEOUT'];

const sdk = () => window.RollerzSDK;
const rag = () => window.ragency;
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const whole = (n) => Number.isInteger(n) && n >= 0;
const fail = (code, message) => Object.assign(new Error(message), { code });

/** Live session facts for the UI. Read-only outside this module. */
export const P = { ready: false, balance: 0, currency: null, mode: null, amounts: [], defaultAmount: 0, presets: {}, recovered: null };
let inited = false, busy = false, cheats = null;
const reported = new Set(), watchers = new Set();
export const onBalance = (fn) => watchers.add(fn);
function setBalance(b) { if (whole(b) && b !== P.balance) { P.balance = b; watchers.forEach(fn => fn(b)); } }

/** Starts the SDK and opens the session. Safe to call again after a failure: it resumes at the step that failed. */
export async function connect({ onMute } = {}) {
  const s = sdk();
  if (!s) throw fail('SDK_MISSING', 'Could not reach the game server.');
  if (!inited) {
    await s.init({ engineId: s.Engines[ENGINE], platformEvents: { MUTE_CHANGED: (msg) => onMute?.(!!msg?.payload?.muted) } });
    inited = true;
  }
  const session = await s.openGame();
  const amounts = s.getPlayAmounts().filter(whole).sort((a, b) => a - b);
  if (!whole(session?.balance) || !amounts.length) throw fail('BAD_SESSION', 'The game server sent a session this game cannot use.');
  Object.assign(P, { currency: session.currency || null, mode: session.mode || null, amounts, presets: session.presets || {} });
  const info = (session.choices || []).find(c => c.choice === s.getDefaultChoice());
  P.defaultAmount = amounts.includes(info?.defaultPlayAmount) ? info.defaultPlayAmount : amounts[0];
  setBalance(session.balance);
  try { cheats = (await s.getCheats())?.cheats || null; } catch { cheats = null; }       // test outcomes exist on demo launches of the testing server only
  P.recovered = null;
  const open = session.resume?.roundId;
  if (typeof open === 'string') {                              // a round was played but never collected: settle it before anything else
    const c = await collect(open);
    P.recovered = { roundId: open, stake: c.stake, win: c.win };
  }
  P.ready = true;
  return P;
}

const presetFor = (purpose) => (PRESETS[purpose] in P.presets ? PRESETS[purpose] : undefined);
/** The bands a purpose's preset can pay, as multiples of the stake, and its stated return where the server gives one. */
export function ladder(purpose) {
  const p = P.presets[presetFor(purpose) ?? sdk()?.getSession()?.defaultPreset] || {};
  const pays = (p.payouts || []).filter(x => x > 0);
  let rtp = typeof p.rtp === 'number' ? p.rtp : null;
  if (rtp == null && Array.isArray(p.probabilities) && p.probabilities.length === (p.payouts || []).length) rtp = p.payouts.reduce((t, x, i) => t + x * p.probabilities[i], 0);   // the server's own table
  return { min: pays.length ? Math.min(...pays) : 0, max: pays.length ? Math.max(...pays) : 0, rtp };
}
/** A test outcome named in the address (?cheat=TOP_BAND), honoured only when the server itself listed it. Never sent otherwise. */
function testOutcome(choice) {
  const want = new URLSearchParams(location.search).get('cheat');
  return want && P.mode === 'demo' && cheats?.[choice]?.includes(want) ? want : undefined;
}

/** Plays one round. Resolves with the server's result; the stake has been taken and the prize is fixed from here on. */
export async function play(stake, purpose) {
  if (!P.ready) throw fail('NOT_READY', 'Still connecting. Try again in a moment.');
  if (busy) throw fail('PLAY_IN_PROGRESS', 'A round is already starting.');
  if (!P.amounts.includes(stake)) throw fail('BAD_STAKE', 'That stake is not available.');
  if (stake > P.balance) throw fail('NO_FUNDS', 'Not enough balance for that stake.');
  busy = true;
  try {
    const s = sdk(), want = presetFor(purpose);
    if (s.getSession()?.preset !== (want ?? s.getSession()?.defaultPreset)) await s.setPreset(want);
    const cheat = testOutcome(s.getDefaultChoice());
    const r = await s.play(stake, cheat ? { cheat } : undefined);
    setBalance(r?.balance);
    // Never stage a battle on a result that does not add up. The round stays open on the server and is settled on reload.
    if (typeof r?.roundId !== 'string' || r.playAmount !== stake || !whole(r.totalWinAmount)) throw fail('BAD_RESULT', 'The game server sent a result this game cannot use.');
    return { roundId: r.roundId, stake: r.playAmount, win: r.totalWinAmount, multiple: r.data?.multiple ?? null, band: r.data?.band ?? null };
  } finally { busy = false; }
}

/** Tells Ragency what the screen shows for the round right now. */
export function shown(roundId, winAmount) {
  if (!whole(winAmount) || reported.has(roundId)) return;
  try { rag()?.updateWin({ roundId, winAmount }); } catch { /* Ragency never blocks play */ }
}
/** Tells Ragency the round has been played out on screen. Once per round, before collect. */
export function report(roundId, winAmount) {
  if (!whole(winAmount) || reported.has(roundId)) return;
  reported.add(roundId);
  try { rag()?.reportResult({ roundId, winAmount }); } catch { /* as above */ }
}

/** Ends the round and pays its prize. Retries are safe, so a few are made here before the caller has to ask the player. */
export async function collect(roundId) {
  let last;
  for (let i = 0; i < 4; i++) {
    try {
      const c = await sdk().collect(roundId);
      setBalance(c?.balance);
      const res = c?.result;
      return { balance: c?.balance, stake: whole(res?.playAmount) ? res.playAmount : null, win: whole(res?.totalWinAmount) ? res.totalWinAmount : null };
    } catch (e) {
      last = e; setBalance(e?.balance);
      const k = describe(e).kind;
      if (k === 'session' || k === 'stop') break;
      await wait(500 * (i + 1));
    }
  }
  throw last;
}

/** Analytics only: the standard score event for a finished round. Fire-and-forget. */
export function logScore(roundId, score, stake, win) {
  try { sdk()?.log?.score({ score, playAmount: stake, winAmount: win, roundId }); } catch { /* never blocks play */ }
}

/** Sorts a failure into what the game should do about it. */
export function describe(err) {
  const code = err?.code, base = { code, message: err?.message || 'Something went wrong.', lobbyUrl: err?.lobbyUrl, exitTarget: err?.exitTarget };
  if (typeof err?.balance === 'number') setBalance(err.balance);
  if (SESSION_END.includes(code)) return { ...base, kind: 'session', message: 'Your session has ended.' };
  if (code in STOP) return { ...base, kind: 'stop', message: STOP[code] || base.message };
  if (RELOAD.includes(code)) return { ...base, kind: 'reload', message: 'The game lost touch with the server. Reload to carry on: any round in progress is settled when you return.' };
  if (RETRY.includes(code) || code === 'SDK_MISSING' || code === 'BAD_SESSION') return { ...base, kind: 'retry' };
  return { ...base, kind: 'note' };
}
/** Sends the player back to the platform's lobby when the launch gave one. */
export function toLobby(d) {
  const ctx = (() => { try { return sdk()?.getSessionContext() || {}; } catch { return {}; } })();
  const url = d?.lobbyUrl || ctx.lobbyUrl, target = (d?.exitTarget || ctx.exitTarget) === 'parent' ? '_parent' : '_self';
  if (url) window.open(url, target); else location.reload();
}

/** Formats minor units the way the session says to (prefix, grouping, decimals, suffix). */
export function fmt(amount) {
  const c = P.currency || {}, prec = Number.isInteger(c.precision) ? c.precision : 0, neg = amount < 0;
  const [int, frac] = (Math.abs(amount) / 10 ** prec).toFixed(prec).split('.');
  const body = int.replace(/\B(?=(\d{3})+(?!\d))/g, c.grouping ?? ',') + (frac ? (c.decimal ?? '.') + frac : '');
  return `${neg ? '-' : ''}${c.prefix ?? ''}${body}${c.suffix ?? ''}`;
}
