// First-run tutorial: a short guided tour that points at real controls and moves on when you use them.
// It never blocks the game; "Next" always works, and it can be skipped or replayed from Help.
import { icon } from './icons.js';
import { thumbImg } from './thumbs.js';

const KEY = 'qfb-tutorial';
// sel: what to point at. on: the game event that completes the step. pre: a hook main.js runs when the step starts.
const STEPS = [
  { t: "Ahoy, Cap'n!", p: 'This is yer ship. Drag to look around, scroll or pinch to zoom.' },
  { t: 'Collect', p: 'Yer crew make rum, powder and silver. Tap a bubble to collect it.', sel: '.htag.store', on: 'collect' },
  { t: 'Build', p: 'Open the Shipyard to add defences.', sel: '#nav-shop', on: 'open:shop' },
  { t: 'Pick one', p: 'Tap a tile to see what it does, then buy it.', sel: '.tile:not(.locked)', on: 'buy' },
  { t: 'Arrange', p: 'It lands on yer deck. Tap anything to inspect it, then drag it where ye want it.', sel: '#edit-card', on: 'move' },
  { t: 'Bigger ship', p: 'Refit to a bigger ship for more deck, new defences and new crew.', sel: '#ship-card' },
  { t: 'Crew', p: 'Recruit pirates here. Each kind boards and fights its own way.', sel: '#nav-crew' },
  { t: 'Set sail', p: 'Ready? Go find a ship to raid.', sel: '#sail', on: 'scout' },
  { t: 'Scout', p: 'Not keen on this one? Look for another.', sel: '#s-next' },
  { t: 'Wager', p: 'Pick a mode and yer stake. The result is drawn at random the moment ye attack: nothing ye do in the fight changes the prize.', sel: '.s-panel' },
  { t: 'Attack!', p: 'Send her to the bottom.', sel: '#s-go', on: 'attack' },
  { t: 'Pick a side', p: 'Come alongside to port or starboard.', sel: '.b-approach > div', on: 'side' },
  { t: 'Send them over', p: 'Drag crew onto yer own deck. They board and choose targets themselves.', sel: '#b-deck', on: 'place' },
  { t: 'Items', p: 'Capture a deck section to drop crew straight onto it. Broadsides and rum are in yer deck too.', sel: '#b-deck .item' },
  { t: 'Speed it up', p: 'Fast-forward the fight.', sel: '#b-ff', on: 'ff' },
  { t: 'Watch', p: "This bar is how ye're doing. Tap a pirate to follow them.", sel: '.b-obj', on: 'end' },
  { t: 'The spoils', p: 'Yer prize is paid on the result. Salvage is a bonus.', sel: '.net', on: 'home' },
  { t: 'Raided!', p: 'Rivals raid ye too. Watch for the badge on Raids.', sel: '#nav-rep', on: 'open:reports', pre: 'raid' },
  { t: 'Answer back', p: 'Ye see their wager first: insure, pass or double down. Then see how yer defences did.', sel: '.rp-btns' },
  { t: "That's the lot!", p: 'Replay this any time from Help.' },
];

export class Tutorial {
  constructor(hooks = {}) {
    this.hooks = hooks; this.i = -1; this.box = document.getElementById('tut'); this.ring = document.getElementById('tut-ring');
    this.loop = this.loop.bind(this);
  }
  get active() { return this.i >= 0; }
  static get seen() { try { return localStorage.getItem(KEY) === 'done'; } catch { return true; } }
  start() { this.i = 0; this.show(); requestAnimationFrame(this.loop); }
  stop() { this.i = -1; this.box.classList.remove('show'); this.ring.style.display = 'none'; try { localStorage.setItem(KEY, 'done'); } catch {} }
  next() { if (this.i < 0) return; this.i++; if (this.i >= STEPS.length) this.stop(); else this.show(); }
  /** Game events move the tour along; doing something ahead of the tour skips to the matching step. */
  emit(ev) {
    if (this.i < 0) return;
    if (STEPS[this.i].on === ev) return this.next();
    const j = STEPS.findIndex((s, k) => k > this.i && s.on === ev);
    if (j > 0) { this.i = j; this.next(); }
  }
  show() {
    const s = STEPS[this.i], last = this.i === STEPS.length - 1;
    if (s.pre) this.hooks[s.pre]?.();
    this.box.innerHTML = `${thumbImg('p', 'pete')}<div class="tut-main"><b>${s.t}</b><p>${s.p}</p>
      <div class="tut-foot"><div class="dots">${STEPS.map((_, k) => `<i class="${k <= this.i ? 'on' : ''}"></i>`).join('')}</div>
      ${last ? '' : '<button class="linkb" id="tut-skip">Skip</button>'}<button class="btn sm ${last ? 'gold' : ''}" id="tut-next">${last ? 'Done' : 'Next ' + icon('next')}</button></div></div>`;
    this.box.classList.add('show');
    this.box.querySelector('#tut-next').onclick = () => this.next();
    const sk = this.box.querySelector('#tut-skip'); if (sk) sk.onclick = () => this.stop();
  }
  loop() {
    if (this.i < 0) return;
    const s = STEPS[this.i], t = s.sel ? document.querySelector(s.sel) : null, r = t && t.offsetParent !== null ? t.getBoundingClientRect() : null;
    // sit just above whichever bottom bar is on screen, or at the top when pointing at something low
    let clear = 96; for (const q of ['#b-bottom', '.s-bottom', '.dock']) { const e = document.querySelector(q); if (e && e.offsetParent !== null) { const br = e.getBoundingClientRect(); if (br.height) clear = Math.max(clear, innerHeight - br.top + 10); } }
    let low = false;
    if (r && r.width > 0) {
      Object.assign(this.ring.style, { display: 'block', transform: `translate(${r.left - 7}px,${r.top - 7}px)`, width: r.width + 14 + 'px', height: r.height + 14 + 'px' });
      low = r.top + r.height / 2 > innerHeight * 0.45;
    } else this.ring.style.display = 'none';
    this.box.classList.toggle('over', document.getElementById('sheet').classList.contains('open') && !document.getElementById('sheet').classList.contains('bottom'));
    this.box.style.top = low ? 'calc(74px + env(safe-area-inset-top, 0px))' : 'auto'; this.box.style.bottom = low ? 'auto' : clear + 'px';
    requestAnimationFrame(this.loop);
  }
}
