// The Quest for Booty logo: the chunky stacked wordmark in front of a treasure chest overflowing with doubloons.
const EMBLEM = `<img class="logo-emblem" src="icons/chest.webp" alt="" draggable="false">`;
/** The wordmark is icons/logo.png used as a mask, so it can be tinted. cls: '' for the standard logo, 'bubbly' for the underwater version on the flood transition. */
export const logoHTML = (cls = '') => `<div class="logo ${cls}" role="img" aria-label="Quest for Booty">${EMBLEM}<div class="logo-w"><i></i></div></div>`;
