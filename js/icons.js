// Line icons, drawn on a 24px grid. Stroke color follows the text color.

import { raw } from './tpl.js';

const P = {
  today: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="0.6" fill="currentColor"/>',
  gym: '<path d="M13 2.5 4.5 13.5h6.5l-1 8 8.5-11.5H12z"/>',
  library: '<path d="M12 6.5C10 5 7 4.5 3.5 4.5v13.5c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2V4.5C17 4.5 14 5 12 6.5z"/><path d="M12 6.5V20"/>',
  tools: '<circle cx="12" cy="12" r="9"/><path d="m15.6 8.4-2.1 5.1-5.1 2.1 2.1-5.1z"/>',
  progress: '<path d="M5 20v-8M12 20V4M19 20v-11"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevR: '<path d="m9 5.5 6.5 6.5L9 18.5"/>',
  chevL: '<path d="M15 5.5 8.5 12l6.5 6.5"/>',
  chevD: '<path d="m5.5 9 6.5 6.5L18.5 9"/>',
  arrowR: '<path d="M4.5 12h15M13 5.5l6.5 6.5-6.5 6.5"/>',
  flame: '<path d="M12.2 2.5c.4 3.6 5 5.4 5 10.4a5.2 5.2 0 0 1-10.4 0c0-2 .8-3.4 2-4.6.2 1.7.9 2.6 1.9 2.9-.5-3 .2-6.2 1.5-8.7z"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  shield: '<path d="m12 3 7.5 3v5.5c0 4.6-3.1 8-7.5 9.7-4.4-1.7-7.5-5.1-7.5-9.700V6z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.500V21"/>',
  drive: '<path d="m3.5 11 17-7.5-7.5 17-2-7.500z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.200l3.3 2"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.500A2.5 2.5 0 0 1 7.5 4H15"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14.500V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3.5"/>',
  lock: '<rect x="5" y="11" width="14" height="9.5" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.9.900-4.3 4.1 1 5.800L12 16.900l-5.2 2.7 1-5.8-4.3-4.1 5.9-.900z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M9.5 7V4.500h5V7M6.5 7l.9 12.500h9.200L17.5 7"/>',
  download: '<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 16V5M7 9.500l5-5 5 5M5 20h14"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r="0.6" fill="currentColor"/>',
  alert: '<path d="M12 4 21 19.500H3z"/><path d="M12 10v4.5"/><circle cx="12" cy="17" r="0.6" fill="currentColor"/>',
  wind: '<path d="M3 9h10.500a2.8 2.8 0 1 0-2.8-2.800M3 14h15a2.8 2.8 0 1 1-2.8 2.800M3 19h5.5"/>',
  sos: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="m5.7 5.7 3.8 3.800M14.5 14.500l3.8 3.800M18.3 5.700l-3.8 3.800M9.5 14.500l-3.8 3.8"/>',
  pencil: '<path d="m4 20 1-4.200L16.3 4.500a2.2 2.2 0 0 1 3.2 3.200L8.2 19z"/>',
  list: '<path d="M8.5 6h11.500M8.5 12h11.500M8.5 18h11.5"/><circle cx="4.5" cy="6" r="0.7" fill="currentColor"/><circle cx="4.5" cy="12" r="0.7" fill="currentColor"/><circle cx="4.5" cy="18" r="0.7" fill="currentColor"/>',
  message: '<path d="M4 5h16v11.500H9.500L4 20.500z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  play: '<path d="M7.5 4.500v15l12-7.500z"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
  refresh: '<path d="M19.5 11.500a7.5 7.5 0 1 0-2.2 5.3"/><path d="M19.8 5.500v6h-6"/>',
  spark: '<path d="m11 3.5 1.9 5.6 5.6 1.9-5.6 1.900L11 18.500l-1.9-5.600L3.5 11l5.6-1.900z"/><path d="m19 16 .7 2.300L22 19l-2.3.700L19 22l-.7-2.300L16 19l2.3-.700z"/>',
  receipt: '<path d="M6 3.500h12v17l-3-2-3 2-3-2-3 2z"/><path d="M9.5 8.500h5M9.5 12.500h5"/>',
  stairs: '<path d="M4 20h4v-4h4v-4h4V8h4"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.500v4M15.5 3.500v4"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  book: '<path d="M6 4h11.500a1.5 1.5 0 0 1 1.5 1.500V20H7.500A1.5 1.5 0 0 1 6 18.500z"/><path d="M6 17.500A1.5 1.5 0 0 1 7.5 16H19"/>',
  quote: '<path d="M5 17.500V13a5.5 5.5 0 0 1 5-5.500M13.5 17.500V13a5.5 5.5 0 0 1 5-5.5"/>',
  swap: '<path d="M4 8h14.500M15 4.5 18.5 8 15 11.500M20 16H5.500M9 12.5 5.5 16 9 19.5"/>',
  hand: '<path d="M8 12V5.500a1.5 1.5 0 0 1 3 0V11M11 10.500V4.500a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8.500c0 3.5-2.5 6-6 6-2.5 0-4-1-5.5-3L4 14.500a1.5 1.5 0 0 1 2.5-1.600L8 14.5"/>',
  bolt: '<path d="M13 2.5 4.5 13.500h6.500l-1 8 8.5-11.500H12z"/>',
  dot: '<circle cx="12" cy="12" r="3" fill="currentColor"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.200A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.800C19.5 15.4 12 20 12 20z"/>',
  scale: '<path d="M12 4v16M7 20h10M5 8h14M5 8l-2.5 6a3 3 0 0 0 5 0zM19 8l-2.5 6a3 3 0 0 0 5 0z"/>',
  brief: '<rect x="3.5" y="7.5" width="17" height="12" rx="2.5"/><path d="M9 7.500V6a1.5 1.5 0 0 1 1.5-1.500h3A1.5 1.5 0 0 1 15 6v1.500M3.5 13h17"/>',
};

/** Returns the icon as safe HTML. */
export function icon(name, cls = '') {
  const body = P[name] || P.dot;
  return raw(
    `<svg class="ico ${cls}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
  );
}

export const ICON_NAMES = Object.keys(P);
