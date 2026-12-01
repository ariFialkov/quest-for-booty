// The Quest for Booty logo: bouncy outlined letters, a grinning skull over crossed cutlasses, and the two O's
// of "Booty" struck as doubloons with faces. Built from HTML + inline SVG so it scales cleanly anywhere.
const EMBLEM = `<svg class="logo-emblem" viewBox="0 0 120 92" aria-hidden="true">
  <g stroke="#1a2238" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
    ${[35, -35].map(a => `<g transform="rotate(${a} 60 50)"><path d="M55 4q13 30 6 64h-8q6-34-5-64z" fill="#e8eef4"/><path d="M57 12q8 26 3 54" fill="none" stroke="#aeb8c2" stroke-width="2"/><rect x="48" y="67" width="20" height="6" rx="3" fill="#ffc93c"/><rect x="54.500" y="72" width="7" height="14" rx="3" fill="#8a5a2b"/></g>`).join('')}
    <path d="M40 44a20 20 0 1 1 40 0c0 7-3 11-6 14v8a5 5 0 0 1-5 5H51a5 5 0 0 1-5-5v-8c-3-3-6-7-6-14z" fill="#fff8ec"/>
    <path d="M38 38c4-14 40-14 44 0-12-6-32-6-44 0z" fill="#e4483d"/><path d="M80 36l12-5-3 9 6 5-10 1z" fill="#e4483d"/>
    <circle cx="68" cy="47" r="5.500" fill="#1a2238"/><circle cx="69.500" cy="45.500" r="1.400" fill="#fff" stroke="none"/>
    <path d="M44 42l14 4-2 8-9-1z" fill="#1a2238"/><path d="M41 37l40 12" fill="none"/>
    <path d="M60 52l-3 6h6z" fill="#1a2238" stroke-width="1.500"/>
    <path d="M50 63q10 6 20 0" fill="none"/><path d="M55 64.500v6M60 65.500v6M65 64.500v6" fill="none" stroke-width="2"/>
    <rect x="60.500" y="65.500" width="4.500" height="6" fill="#ffc93c" stroke-width="1.500"/>
  </g>
  <g fill="#fff" stroke="none"><circle cx="50" cy="33.500" r="1.600"/><circle cx="60" cy="31.500" r="1.600"/><circle cx="70" cy="33.500" r="1.600"/></g>
</svg>`.replace(/(\d)\.(\d)00/g, '$1.$2');
const word = (w) => [...w].map((ch, i) => ch === '0' ? `<i class="coin c${i}"></i>` : `<span data-l="${ch}" style="--i:${i}"><b>${ch}</b></span>`).join('');
/** cls: '' for the full-colour logo, 'bubbly' for the underwater version shown on the flood transition. */
export const logoHTML = (cls = '') => `<div class="logo ${cls}">${EMBLEM}<div class="logo-q">${word('Quest')}</div><div class="logo-for"><span>for</span></div><div class="logo-b">${word('B00ty')}</div></div>`;
