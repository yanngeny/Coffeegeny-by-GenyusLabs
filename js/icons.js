// Icônes (tracés simples, contour 2 px, hors ligne) et logo.
const P = {
  cup: '<path d="M4 9h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17"/><path d="M8 3v3M12 3v3"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  dripper: '<path d="M4 5h16l-6 9h-4z"/><path d="M12 14v3M7 20h10"/>',
  press: '<path d="M7 8h10v12H7zM12 3v10M8 13h8M10 3h4M17 11h2.5v5H17"/>',
  aero: '<path d="M8 9h8v9H8zM10 9V3h4v6M6 18h12M10 21h4"/>',
  moka: '<path d="M8 11 6.5 4h10L16 11zM8 11l-1.5 9h11L16 11M16.5 5.5 20 7l-1 5M12 4V2.5"/>',
  drip: '<path d="M5 3h12v4H5zM7 7v3h8V7M6 20l1-8h8l1 8zM16 13h3v5h-3"/>',
  dots: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  bean: '<ellipse cx="12" cy="12" rx="6" ry="9" transform="rotate(35 12 12)"/><path d="M8.5 18c1.5-4 5.5-8 7-12"/>',
  settings: '<path d="M4 6h8M16 6h4M4 12h4M12 12h8M4 18h10M18 18h2"/><circle cx="14" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-5-5-8 8"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M10 2h4"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  drop: '<path d="M12 3s6.5 6.6 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 9.6 12 3 12 3z"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-6h6v6"/>',
  redo: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  lang: '<path d="M4 5h9M8.5 3v2M6 5c0 4 3 7 6 8M11 5c0 4-3 7-6 8"/><path d="m13 21 4-9 4 9M14.5 18h5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  play: '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" stroke="none"/>',
  reset: '<path d="M4 4v6h6"/><path d="M4.5 15a8 8 0 1 0 1.9-8.3L4 10"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9a4.5 4.5 0 0 0 1 9z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  flask: '<path d="M9 3h6M10 3v6L5 19a1.5 1.5 0 0 0 1.3 2h11.4a1.5 1.5 0 0 0 1.3-2L14 9V3"/><path d="M7.5 15h9"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  tip: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z"/>',
};

export const ic = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;

// Logo : tasse vue de dessus, crema en spirale.
export const logo = (s = 32) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#7A3E1D"/><circle cx="32" cy="32" r="19" fill="#F2E5DB"/><circle cx="32" cy="32" r="14" fill="#C7864F"/><path d="M32 22c5.5 0 10 4.5 10 10M32 42c-5.5 0-10-4.5-10-10" fill="none" stroke="#F2E5DB" stroke-width="3" stroke-linecap="round"/></svg>`;

// Tasse seule, pour le rond central de la barre du bas.
export const cupMark = () => '<svg viewBox="12 12 40 40" aria-hidden="true"><circle cx="32" cy="32" r="19" fill="#F2E5DB"/><circle cx="32" cy="32" r="14" fill="#C7864F"/><path d="M32 22c5.5 0 10 4.5 10 10M32 42c-5.5 0-10-4.5-10-10" fill="none" stroke="#F2E5DB" stroke-width="3" stroke-linecap="round"/></svg>';
// Bouton de lancement : le logo, avec au milieu la lecture (chrono), l'appareil photo ou le crayon.
export const cupButton = (name) => {
  const glyph = name === 'play' ? '<path d="M29.6 27.9v8.2a.8.8 0 0 0 1.22.68l6.5-4.1a.8.8 0 0 0 0-1.36l-6.5-4.1a.8.8 0 0 0-1.22.68z" fill="#4A2210"/>' : `<svg x="25.5" y="25.5" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#4A2210" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`;
  return `<svg class="cup" viewBox="12 12 40 40" aria-hidden="true"><circle cx="32" cy="32" r="19" fill="#F2E5DB"/><circle cx="32" cy="32" r="14" fill="#C7864F"/><path d="M32 22c5.5 0 10 4.5 10 10M32 42c-5.5 0-10-4.5-10-10" fill="none" stroke="#F2E5DB" stroke-width="3" stroke-linecap="round"/><g class="glyph">${glyph}</g></svg>`;
};

// Pastille de méthode : trois lettres.
export const methodTag = (name) =>
  String(name || '?')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z]/g, '')
    .slice(0, 3)
    .toUpperCase();
