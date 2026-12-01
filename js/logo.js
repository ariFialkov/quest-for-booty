// The Quest for Booty logo: the chunky stacked wordmark in front of a treasure chest overflowing with doubloons.
const coin = (x, y, r = 9, sq = 1) => `<g transform="translate(${x} ${y}) scale(1 ${sq})"><circle r="${r}" fill="#ffc93c"/><circle r="${r * 0.58}" fill="none" stroke="#e08a12" stroke-width="1.8"/><path d="M${-r * 0.55} ${-r * 0.5}a${r * 0.8} ${r * 0.8} 0 0 1 ${r * 0.7} ${-r * 0.3}" fill="none" stroke="#fff6c2" stroke-width="1.8"/></g>`;
const PILE = [[58, 80], [142, 80], [74, 72], [126, 73], [90, 78, 9, 0.8], [110, 79, 9, 0.8], [66, 62, 8], [134, 63, 8], [100, 68, 10], [82, 58], [118, 59], [92, 48, 8], [109, 47, 9], [100, 36, 8], [75, 47, 7], [126, 48, 7]];
const SPILL = [[36, 96, 8], [164, 97, 8], [22, 150, 9, 0.6], [40, 157, 9, 0.6], [178, 151, 9, 0.6], [160, 158, 9, 0.6], [14, 120, 7], [187, 116, 7], [30, 30, 6], [171, 26, 6], [150, 8, 5], [52, 10, 5]];
const spark = (x, y, r) => `<path d="M${x} ${y - r}q${r * 0.18} ${r * 0.82} ${r} ${r}q${-r * 0.82} ${r * 0.18} ${-r} ${r}q${-r * 0.18} ${-r * 0.82} ${-r} ${-r}q${r * 0.82} ${-r * 0.18} ${r} ${-r}z" fill="#fff" stroke="none"/>`;
const EMBLEM = `<svg class="logo-emblem" viewBox="-4 -6 208 176" aria-hidden="true">
  <circle cx="100" cy="82" r="86" fill="url(#lg-glow)"/>
  <defs><radialGradient id="lg-glow"><stop offset="0" stop-color="#ffd866" stop-opacity=".55"/><stop offset=".6" stop-color="#ffc93c" stop-opacity=".16"/><stop offset="1" stop-color="#ffc93c" stop-opacity="0"/></radialGradient>
    <linearGradient id="lg-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c47a36"/><stop offset="1" stop-color="#8f5223"/></linearGradient>
    <linearGradient id="lg-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe07a"/><stop offset="1" stop-color="#f0a41c"/></linearGradient></defs>
  <g stroke="#1a2238" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round">
    <path d="M30 86V52Q30 14 100 12q70 2 70 40v34z" fill="#6b3d1a"/>
    <path d="M30 86V52Q30 14 100 12q70 2 70 40v34" fill="none" stroke="#f0a41c" stroke-width="9"/><path d="M30 86V52Q30 14 100 12q70 2 70 40v34" fill="none" stroke-width="15" opacity="0"/>
    <path d="M24.500 88V52Q24 8 100 6q76 2 75.500 46v36M35.500 86V54q0-34 64.500-36 64.500 2 64.500 36v32" fill="none"/>
    <g stroke-width="2.600">${PILE.map(c => coin(...c)).join('')}
      <path d="M118 33l9-10 10 7-4 12-11 2z" fill="#e4483d"/><path d="M127 23l1 10 9-3M128 33l-6 11M128 33l5 9" fill="none" stroke-width="1.600"/>
      <path d="M62 49l7-9h9l5 9-11 11z" fill="#3ec1f3"/><path d="M62 49h21M69 40l3 9 6-9M72 49v10" fill="none" stroke-width="1.600"/></g>
    <rect x="22" y="86" width="156" height="68" rx="9" fill="url(#lg-wood)"/>
    <path d="M26 108h148M26 131h148" fill="none" stroke="#6b3d1a" stroke-width="2.200"/>
    <rect x="22" y="86" width="156" height="15" rx="6" fill="url(#lg-gold)"/>
    <rect x="40" y="86" width="16" height="68" fill="url(#lg-gold)"/><rect x="144" y="86" width="16" height="68" fill="url(#lg-gold)"/>
    <g fill="#1a2238" stroke="none"><circle cx="48" cy="112" r="2.400"/><circle cx="48" cy="140" r="2.400"/><circle cx="152" cy="112" r="2.400"/><circle cx="152" cy="140" r="2.400"/></g>
    <path d="M86 92h28v20a14 14 0 0 1-28 0z" fill="url(#lg-gold)"/><circle cx="100" cy="106" r="4" fill="#1a2238" stroke="none"/><path d="M100 107l-3 10h6z" fill="#1a2238" stroke="none"/>
    <g stroke-width="2.600">${SPILL.map(c => coin(...c)).join('')}</g>
  </g>
  <path d="M30 92q0-3 4-3h30" fill="none" stroke="#fff6c2" stroke-width="2.500" stroke-linecap="round" opacity=".8"/>
  ${spark(152, 40, 9)}${spark(46, 34, 7)}${spark(100, 16, 6)}${spark(182, 86, 5)}
</svg>`.replace(/(\d)\.(\d)00/g, '$1.$2');
/** The wordmark is icons/logo.png used as a mask, so it can be tinted. cls: '' for the standard logo, 'bubbly' for the underwater version on the flood transition. */
export const logoHTML = (cls = '') => `<div class="logo ${cls}" role="img" aria-label="Quest for Booty">${EMBLEM}<div class="logo-w"><i></i></div></div>`;
