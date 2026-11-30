// Hover info card: fades in next to the pointer over assets and crew, in the harbour and in battle.
import { icon } from './icons.js';
import { CUR, PREFS } from './data.js';

const el = () => document.getElementById('tip');
export function showTip(html, x, y, cls = '') {
  const t = el();
  if (t.dataset.h !== html) { t.innerHTML = html; t.dataset.h = html; }
  t.className = 'tip panel show ' + cls;
  const w = t.offsetWidth, h = t.offsetHeight;
  let px = x + 16, py = y - h - 12;
  if (px + w > innerWidth - 6) px = x - w - 16;
  if (py < 6) py = y + 18;
  t.style.transform = `translate(${Math.max(6, px)}px,${py}px)`;
}
export function hideTip() { el().classList.remove('show'); }
export const pill = (ic, v, extra = '') => `<span class="pill ${extra}">${icon(ic)}<b>${v}</b></span>`;
export const ROLE = { trap: ['trap', 'Hidden trap'], gun: ['gun', 'Defence'], prod: ['gear', 'Production'], struct: ['wall', 'Structure'], special: ['star', 'Special'] };
/** Stat pills for an asset definition. */
export function assetPills(a) {
  const p = [];
  if (a.dmg) p.push(pill('dmg', a.dmg));
  if (a.range) p.push(pill('range', a.range));
  if (a.rate) p.push(pill('clock', a.rate + 's'));
  if (a.hp && a.kind !== 'trap') p.push(pill('heart', a.hp));
  if (a.produces) p.push(pill(CUR[a.produces.cur].icon, '+' + a.produces.perHour + '/h'));
  return p.join('');
}
export function assetTip(a, { tier = null, hp = null } = {}) {
  const r = ROLE[a.kind] || ROLE.struct;
  return `<b>${a.name}</b><em>${r[1]}${tier ? ' · Tier ' + tier : ''}</em><div class="pills">${assetPills(a)}</div>${hp != null ? `<div class="bar"><i style="width:${Math.round(hp * 100)}%"></i></div>` : ''}`;
}
export function pirateTip(p, { lvl = 1, hp = null, note = '' } = {}) {
  return `<b>${p.name}</b><em>Level ${lvl}${note ? ' · ' + note : ''}</em><div class="pills">${pill('dmg', p.dmg)}${pill('heart', p.hp)}${pill(PREFS[p.pref].icon, PREFS[p.pref].label)}</div>${hp != null ? `<div class="bar"><i style="width:${Math.round(hp * 100)}%"></i></div>` : ''}`;
}
