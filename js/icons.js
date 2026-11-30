// Custom icon set (inline SVG, 24x24). No emoji anywhere in the game: every symbol comes from here.
// Monochrome icons take the text colour; currency icons carry their own colours.
const S = (d, extra = '') => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
const F = (d, extra = '') => `<path d="${d}" fill="currentColor" fill-rule="evenodd"${extra}/>`;
const ICONS = {
  // ---- currencies ----
  gold: '<circle cx="12" cy="12" r="10" fill="#ffc93c" stroke="#b97f00" stroke-width="2"/><circle cx="12" cy="12" r="6.2" fill="none" stroke="#b97f00" stroke-width="1.4"/><path d="M12 8.2v7.6M9.4 10.4h5.2M9.4 13.6h5.2" stroke="#b97f00" stroke-width="1.7" stroke-linecap="round"/>',
  silver: '<path d="M4 17l3.2-9h9.6L20 17z" fill="#d6dee8" stroke="#77828f" stroke-width="2" stroke-linejoin="round"/><path d="M8.6 11h6.8" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><path d="M4 17h16v2.5H4z" fill="#a9b4c1" stroke="#77828f" stroke-width="1.6" stroke-linejoin="round"/>',
  powder: '<path d="M7 7.5h10c1.6 3 1.6 9.5 0 12.5H7c-1.6-3-1.6-9.5 0-12.5z" fill="#a0672f" stroke="#4a2e14" stroke-width="1.8"/><path d="M6 11.5h12M6 16h12" stroke="#2c3138" stroke-width="1.8"/><path d="M12 7.5c0-2.2 2.4-2 3.2-4" fill="none" stroke="#4a2e14" stroke-width="1.6" stroke-linecap="round"/><path d="M15.6 1l.8 1.6 1.8.2-1.3 1.2.4 1.8-1.7-.9-1.6.9.4-1.8L13 2.8l1.8-.2z" fill="#ff7a1a"/>',
  rum: '<path d="M10 2.5h4v4l2.6 3.4V20a2 2 0 0 1-2 2H9.4a2 2 0 0 1-2-2V9.9L10 6.5z" fill="#c9783a" stroke="#6b3a12" stroke-width="1.8" stroke-linejoin="round"/><rect x="9.2" y="12.2" width="5.6" height="5.2" rx="1" fill="#f4ecd8"/><path d="M10.6 14.8h2.8" stroke="#6b3a12" stroke-width="1.4" stroke-linecap="round"/><rect x="9.6" y="1.2" width="4.8" height="2.4" rx=".8" fill="#6b3a12"/>',
  jewels: '<path d="M6.5 4h11L22 10 12 21 2 10z" fill="#5ad1ff" stroke="#1b78d6" stroke-width="1.8" stroke-linejoin="round"/><path d="M2 10h20M9.2 4L7.4 10 12 21l4.6-11-1.8-6" fill="none" stroke="#1b78d6" stroke-width="1.3" stroke-linejoin="round"/><path d="M7.4 10L9.2 4h5.6l1.8 6z" fill="#bdeeff" opacity=".7"/>',
  // ---- navigation / actions ----
  swords: F('M3 2l3.2.6 8.6 8.6-2.6 2.6L3.6 5.2zM21 2l-3.2.6-3.5 3.5 2.6 2.6 3.5-3.5zM9.6 15.4l-2-2-1.5 1.5 1 1L4 19l-1.6.4.4 1.8L4.6 21 7.7 17.9l1 1 1.5-1.5zM14.4 15.4l2-2 1.5 1.5-1 1L20 19l1.6.4-.4 1.8-1.8-.2-3.1-3.1-1 1-1.5-1.5z'),
  anchor: '<circle cx="12" cy="4.6" r="2.3" fill="none" stroke="currentColor" stroke-width="2.2"/>' + S('M12 7v14M7.5 10.5h9M3.5 14c.4 4.2 4 7 8.5 7s8.100-2.8 8.500-7M3.5 14l-1 2.600M3.5 14l2.400 1.200M20.500 14l1 2.600M20.500 14l-2.400 1.200'),
  crew: F('M12 2C7.300 2 4 5.300 4 9.600c0 2.600 1.200 4.600 3 5.900V18c0 .6.400 1 1 1h8c.600 0 1-.400 1-1v-2.500c1.800-1.300 3-3.300 3-5.900C20 5.300 16.700 2 12 2zM8.800 8a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400zm6.400 0a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400zM11 13.600l1-1.600 1 1.600zM9.600 20.400h4.800v1.400H9.600z'),
  scroll: F('M7 3h10a3 3 0 0 1 3 3v2.400h-3V18a3 3 0 0 1-3 3H5.500A2.500 2.500 0 0 1 3 18.500V17h2V6a3 3 0 0 1 2-3zm1.400 5v1.800h5.800V8zm0 3.800v1.800h5.800v-1.800z'),
  help: '<circle cx="12" cy="12" r="9.600" fill="none" stroke="currentColor" stroke-width="2.200"/>' + S('M9.300 9.200a2.800 2.800 0 1 1 4.200 2.500c-1 .600-1.500 1.200-1.500 2.300') + '<circle cx="12" cy="17.200" r="1.300" fill="currentColor"/>',
  book: F('M4 4.500C4 3.700 4.700 3 5.500 3H11v16H5.500c-.800 0-1.500.700-1.500 1.500zM13 3h5.500c.800 0 1.500.700 1.500 1.500V20.500c0-.800-.700-1.500-1.500-1.500H13zM6.500 6.500v1.600h2.500V6.500zm8.500 0v1.600h2.500V6.500zm0 3.500v1.600h2.500V10z'),
  edit: F('M15.800 2.600a4.800 4.800 0 0 0-5.300 6.600L3 16.700V21h4.300l7.500-7.500a4.800 4.800 0 0 0 6.600-5.300l-3 3-2.700-.700-.700-2.700z'),
  buoy: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.200"/><circle cx="12" cy="12" r="3.800" fill="none" stroke="currentColor" stroke-width="2.200"/>' + S('M5.700 5.700l3.600 3.600M18.300 5.700l-3.600 3.600M5.700 18.300l3.600-3.600M18.300 18.300l-3.600-3.600'),
  sound: F('M3 9.500h3.500L11 5.500v13l-4.500-4H3z') + S('M14.500 9a4 4 0 0 1 0 6M17 6.500a7.500 7.500 0 0 1 0 11'),
  mute: F('M3 9.500h3.500L11 5.500v13l-4.500-4H3z') + S('M15 9.500l5 5M20 9.500l-5 5'),
  x: S('M6 6l12 12M18 6L6 18', ' stroke-width="2.800"'),
  check: S('M4.500 12.500l5 5 10-11', ' stroke-width="2.800"'),
  up: F('M12 3l7.500 8h-4.700v10H9.200V11H4.500z'),
  next: S('M5 12h13M12.500 6l6 6-6 6', ' stroke-width="2.600"'),
  back: S('M19 12H6M11.500 6l-6 6 6 6', ' stroke-width="2.600"'),
  ff: F('M3 5l8.500 7L3 19zM12.500 5l8.500 7-8.500 7z'),
  skip: F('M4 5l10 7-10 7zM16 5h3.500v14H16z'),
  eye: '<path d="M2 12c2.600-4.600 6-7 10-7s7.400 2.400 10 7c-2.600 4.600-6 7-10 7s-7.400-2.400-10-7z" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.200" fill="currentColor"/>',
  spyglass: F('M2.500 13.500l9-5.200 2 3.500-9 5.200zM12.800 7.600l3.500-2 2.500 4.300-3.500 2zM17.600 4.800l2-1.100 3 5.200-2 1.100z') + S('M8 16l-2 5M10 15l3 6'),
  // ---- stats ----
  heart: F('M12 21C5 15.500 2 12 2 8.300 2 5.300 4.300 3 7.200 3c1.900 0 3.700 1 4.800 2.600C13.100 4 14.900 3 16.800 3 19.700 3 22 5.300 22 8.300c0 3.700-3 7.200-10 12.700z'),
  dmg: F('M19.500 2l2.500 2.500-9.500 9.500 1.500 1.500-1.800 1.800-1.700-1.700-4.200 4.200-1.300.300-1.500 1.500L2 20.100l1.500-1.500.300-1.300 4.200-4.200-1.700-1.700 1.800-1.800 1.500 1.500z'),
  range: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.200"/><circle cx="12" cy="12" r="4.200" fill="none" stroke="currentColor" stroke-width="2.200"/><circle cx="12" cy="12" r="1.400" fill="currentColor"/>' + S('M12 1.500v3M12 19.500v3M1.500 12h3M19.500 12h3'),
  clock: '<circle cx="12" cy="12" r="9.300" fill="none" stroke="currentColor" stroke-width="2.200"/>' + S('M12 6.800V12l3.600 2.400'),
  speed: F('M8 2h5l-1 7h6l-9 13 1.500-9H5z'),
  hammer: F('M3 7.500L8.500 2l5 2-2.500 2.500 1.600 1.600 1.500-1.500 2.800 2.800-5 5-2.800-2.800 1.500-1.500L9 8.500 6.500 11zM14.800 13.200l6.200 6.200-2 2-6.200-6.200z'),
  lock: F('M7 10V7.500a5 5 0 0 1 10 0V10h1.500c.800 0 1.500.700 1.500 1.500v8c0 .800-.700 1.500-1.500 1.500h-13c-.800 0-1.500-.700-1.500-1.500v-8c0-.800.700-1.500 1.500-1.500zm2.400 0h5.200V7.500a2.600 2.600 0 0 0-5.200 0zM12 13.500a1.600 1.600 0 0 0-.900 2.900v2h1.800v-2a1.600 1.600 0 0 0-.900-2.900z'),
  grid: F('M3 3h7.500v7.500H3zm10.500 0H21v7.500h-7.500zM3 13.500h7.500V21H3zm10.500 0H21V21h-7.500z'),
  trap: F('M2 14l2.500-7 2.500 4 2.500-5 2.500 5 2.500-5 2.500 5 2.500-4 2.500 7zM2 16h20v2.500a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z'),
  gun: F('M2 9.500h13.500l1-1.500H21v8h-4.500l-1-1.500H2zM6.500 15.500A3.500 3.500 0 1 0 6.500 22a3.500 3.500 0 0 0 0-6.500zm0 2.200a1.300 1.300 0 1 1 0 2.600 1.300 1.300 0 0 1 0-2.600z'),
  wall: F('M2 4h9v4.500H2zm11 0h9v4.500h-9zM2 10h5v4.500H2zm7 0h6v4.500H9zm8 0h5v4.500h-5zM2 16h9v4.500H2zm11 0h9v4.500h-9z'),
  gear: F('M10.300 2h3.400l.500 2.600 1.900.800 2.200-1.500 2.400 2.400-1.500 2.200.800 1.900 2.600.500v3.400l-2.600.500-.800 1.900 1.500 2.200-2.400 2.400-2.200-1.500-1.900.800-.500 2.600h-3.400l-.500-2.600-1.900-.800-2.200 1.500-2.400-2.400 1.500-2.200-.800-1.900L2 13.700v-3.400l2.600-.500.800-1.900-1.500-2.200 2.400-2.400 2.200 1.500 1.900-.800zM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z'),
  shield: F('M12 2l8.500 3v6.500c0 5-3.500 8.500-8.500 10.500-5-2-8.500-5.500-8.500-10.500V5z'),
  flag: F('M5 2h2v20H5zM8 3.500c4-1.500 6 1.500 11 0v9c-5 1.500-7-1.500-11 0z'),
  skull: F('M12 2C7.300 2 4 5.300 4 9.600c0 2.600 1.200 4.600 3 5.900V18c0 .6.400 1 1 1h8c.600 0 1-.400 1-1v-2.500c1.800-1.300 3-3.300 3-5.900C20 5.300 16.700 2 12 2zM8.800 8a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400zm6.400 0a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400zM11 13.600l1-1.600 1 1.600z') + S('M3 19.500l18 2.500M21 19.500L3 22', ' stroke-width="1.800"'),
  trophy: F('M7 3h10v2h3.500v3.500c0 2.500-1.700 4.200-3.900 4.500-.800 1.500-2 2.500-3.400 2.900V18h3v3H7.800v-3h3v-2.100c-1.400-.400-2.600-1.400-3.400-2.900-2.200-.300-3.900-2-3.900-4.500V5H7zM5.500 7v1.500c0 1 .500 1.800 1.200 2.200A9 9 0 0 1 7 7zm13 0H17a9 9 0 0 1 .300 3.700c.700-.400 1.200-1.200 1.200-2.200z'),
  ship: F('M11 2h2v3l5.500 2.500L13 8.800V11h7l-1.500 3H21l-2.500 6h-13L3 14h2.500L4 11h7z') + S('M2 22c2-1.200 3.500-1.200 5 0s3.500 1.200 5 0 3.500-1.200 5 0 3.500 1.200 5 0', ' stroke-width="1.800"'),
  bomb: '<circle cx="10.500" cy="14" r="7.500" fill="currentColor"/>' + S('M14.500 8.500l2.500-2.500') + '<path d="M19.500 1.500l.700 1.800 1.800.200-1.300 1.300.400 1.800-1.600-.900-1.600.900.400-1.800L17 3.500l1.800-.200z" fill="#ff7a1a"/>',
  star: F('M12 2l3 6.500 7 .800-5.200 4.800 1.400 7L12 17.600 5.800 21.100l1.400-7L2 9.300l7-.800z'),
  warn: F('M12 2.500L22.500 21h-21zM11 9v6h2V9zm0 7.500v2h2v-2z'),
  plus: S('M12 5v14M5 12h14', ' stroke-width="2.800"'),
  drag: F('M12 2l3.500 4H13v5h5V8.500l4 3.500-4 3.500V13h-5v5h2.500L12 22l-3.500-4H11v-5H6v2.500L2 12l4-3.500V11h5V6H8.500z'),
  port: F('M2 12l8-8v5h12v6H10v5z'),
  starboard: F('M22 12l-8-8v5H2v6h12v5z'),
  parrot: F('M9 3c4-1.500 8.500 1 8.500 6 0 2-.800 3.500-1.800 4.800L18 21l-3-1.500L13.500 22l-1.800-5c-3-.700-5.200-3-5.200-6.200V9L3 8l3.500-2.500C7 4.300 7.800 3.500 9 3zm2.500 3.500a1.400 1.400 0 1 0 0 2.800 1.400 1.400 0 0 0 0-2.800z'),
  target: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.200"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
  board: F('M2 15l18-7 2 4-18 7zM3 6h2v7.500L3 14.300zM8 4h2v7.600l-2 .800z'),
};
/** Inline icon. size in px (default: 1em via CSS). */
export function icon(name, cls = '') {
  const body = (ICONS[name] || ICONS.star).replace(/(\d)\.(\d)00/g, '$1.$2');
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
}
export const hasIcon = (n) => n in ICONS;
