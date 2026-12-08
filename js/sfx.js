// Tiny synthesized sound effects (no audio files).
let ctx = null, muted = false;
try { muted = localStorage.getItem('qfb-mute') === '1'; } catch { /* storage can be blocked inside a frame */ }
const ac = () => { if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } } if (ctx.state === 'suspended') ctx.resume(); return ctx; };
let quiet = false;
function tone(freq, dur, type = 'sine', vol = 0.15, slide = 0) {
  if (muted || quiet) return; const c = ac(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur);
}
function noise(dur, vol = 0.2, cutoff = 900) {
  if (muted || quiet) return; const c = ac(); if (!c) return;
  const n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  f.type = 'lowpass'; f.frequency.value = cutoff; g.gain.value = vol; s.buffer = buf;
  s.connect(f).connect(g).connect(c.destination); s.start();
}
let last = {};
const limit = (k, ms, fn) => { const n = performance.now(); if (n - (last[k] || 0) > ms) { last[k] = n; fn(); } };
export const sfx = {
  boom: () => limit('boom', 90, () => { noise(0.5, 0.35, 500); tone(90, 0.3, 'sine', 0.25, -50); }),
  shot: () => limit('shot', 60, () => noise(0.12, 0.12, 2400)),
  hit: () => limit('hit', 70, () => tone(220, 0.06, 'square', 0.04, -80)),
  coin: () => limit('coin', 80, () => { tone(1320, 0.08, 'triangle', 0.08); setTimeout(() => tone(1760, 0.12, 'triangle', 0.08), 60); }),
  splash: () => limit('splash', 120, () => noise(0.35, 0.12, 1800)),
  click: () => tone(660, 0.05, 'triangle', 0.07),
  win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.25, 'triangle', 0.14), i * 120)),
  lose: () => [392, 330, 262].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'sawtooth', 0.07), i * 160)),
  get muted() { return muted; },
  set quiet(v) { quiet = v; },
  toggle() { muted = !muted; try { localStorage.setItem('qfb-mute', muted ? '1' : '0'); } catch { /* as above */ } return muted; },
  setMuted(v) { muted = !!v; },
};
