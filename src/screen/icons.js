// Own icon set, in Clotheskin's style: 24x24, stroke-based, inherits colour through currentColor.
const P = {
  // the needs
  hunger: '<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M8 7.5c0-1.2 1-1.6 1-2.8M12 7.5c0-1.2 1-1.6 1-2.8M16 7.5c0-1.2 1-1.6 1-2.8"/>',
  thirst: '<path d="M6 4h12l-1.6 15.2a2 2 0 0 1-2 1.8H9.6a2 2 0 0 1-2-1.8z"/><path d="M6.8 11h10.4"/>',
  energy: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
  bladder: '<path d="M6 3h5v7H6z"/><path d="M4 10h16a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z"/><path d="m9 16-1 5h8l-1-5"/>',
  hygiene: '<circle cx="8.5" cy="14.5" r="4.5"/><circle cx="16.5" cy="8" r="3"/><circle cx="17" cy="17.5" r="2"/>',
  fun: '<path d="M7 8h10a4 4 0 0 1 4 4v1.5a3.5 3.5 0 0 1-6.3 2.1L14 15h-4l-.7.6A3.5 3.5 0 0 1 3 13.5V12a4 4 0 0 1 4-4z"/><path d="M7.5 10.5v3M6 12h3"/><path d="M15.5 11h.01M17.5 13h.01"/>',
  social: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 20c0-3.3 2.7-5.2 6-5.2s6 1.9 6 5.2"/><path d="M16 5.6a3.2 3.2 0 0 1 0 5.8M18 14.8c1.8.7 3 2.2 3 4.7"/>',
  solitude: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="9.5" r="2.4"/><path d="M8.2 17.2c0-2.1 1.7-3.5 3.8-3.5s3.8 1.4 3.8 3.5"/>',
  mental: '<path d="M9.5 4.5a3.5 3.5 0 0 0-3.4 4.3A3.5 3.5 0 0 0 5 15a3.5 3.5 0 0 0 4.5 3.3V20h5v-1.7A3.5 3.5 0 0 0 19 15a3.5 3.5 0 0 0-1.1-6.2 3.5 3.5 0 0 0-3.4-4.3 3.2 3.2 0 0 0-5 0z"/><path d="M12 4.8v13.5"/>',
  desire: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.5-5.4 3.6-8.3.5 1.8 1.6 2.9 2.7 3.2C11.8 6.6 13.3 4.6 15 3c.4 3.4 3.5 5.9 3.5 11.2 0 4-2.7 6.8-6.5 6.8z"/>',
  // condition and mood
  health: '<path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M12 17.5v-6"/>',
  fitness: '<path d="M3 10v4M6 7.5v9M18 7.5v9M21 10v4"/><path d="M6 12h12"/>',
  cycle: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/><circle cx="12" cy="15" r="1.2"/>',
  mood: '<circle cx="12" cy="12" r="8.5"/><path d="M9 15h6"/><path d="M9 9.8v.1M15 9.8v.1"/>', // neutral: the screen never judges a feeling
  // the day off screen
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  // controls
  person: '<circle cx="12" cy="8.2" r="3.8"/><path d="M4.5 20.5c0-3.8 3.4-6 7.5-6s7.5 2.2 7.5 6"/>',
  users: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 20c0-3.3 2.7-5.2 6-5.2s6 1.9 6 5.2"/><path d="M16 5.6a3.2 3.2 0 0 1 0 5.8M18 14.8c1.8.7 3 2.2 3 4.7"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.4-4.2L4 9"/><path d="M4 4v5h5"/><path d="M4 13a8 8 0 0 0 14.4 4.2L20 15"/><path d="M20 20v-5h-5"/>',
  play: '<path d="M7 5.5 19 12 7 18.5z"/>',
  pause: '<path d="M7.5 5.5h3v13h-3zM13.5 5.5h3v13h-3z"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  back: '<path d="m15 6-6 6 6 6"/>',
  close: '<path d="m7 7 10 10M17 7 7 17"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.1"/>',
};

/** The icon of each kind of entry in the day off screen. */
export const AWAY_ICONS = { sleep: 'moon', wake: 'sun', shower: 'hygiene', leisure: 'fun', hobby: 'fun', meal: 'hunger', drink: 'thirst', bathroom: 'bladder', social: 'social', event: 'star' };

export function icon(name, { size = 22, cls = '' } = {}) {
  const span = document.createElement('span');
  span.className = `icon ${cls}`.trim();
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false">${P[name] || P.person}</svg>`;
  return span;
}

export function spinner() {
  const s = document.createElement('span');
  s.className = 'spinner';
  s.setAttribute('aria-hidden', 'true');
  return s;
}
