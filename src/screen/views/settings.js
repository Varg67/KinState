// The Settings section at the bottom of the main view: the theme, how KinState works and what it keeps, the version.
import { h } from '../dom.js';
import { THEMES } from '../../core/state.js';
import { APP_VERSION } from '../../core/constants.js';

const HOW_IT_WORKS = 'Every 15 minutes, KinState works out the Kin’s body in real time: eight needs, health and the cycle, from what happened in the chat and from the Kin’s own life while you are away. When a need moves to another band, the Kin is told, as a fact; what to do about it is up to the Kin. The Kin’s mood is read and shown to you only: it is never told back to the Kin. Kept in the app’s files: your settings and each Kin’s profile, the needs and what explains them, the last mood, and the day off screen. The chat is never kept.';

function themePicker(v) {
  const pickTheme = (ev) => { v.ui.applyTheme(ev.target.value); v.store.saveSettings({ theme: ev.target.value }); };
  return [
    h('h3', { class: 'sub' }, 'Appearance'),
    h('label', { class: 'label', for: 'theme-pick', style: 'margin-top:4px' }, 'Theme'),
    h('select', { id: 'theme-pick', class: 'text-input', 'data-key': 'theme-pick', onChange: pickTheme },
      ...Object.entries(THEMES).map(([id, text]) => h('option', { value: id, selected: v.S.settings.theme === id ? '' : undefined }, text))),
  ];
}

export function renderSettings(v) {
  return h('details', { class: 'reader', open: v.S.settingsOpen ? '' : undefined, onToggle: (ev) => { v.S.settingsOpen = ev.currentTarget.open; } },
    h('summary', { 'data-key': 'settings-summary' }, 'Settings'),
    h('div', { class: 'reader-body' },
      themePicker(v),
      h('h3', { class: 'sub' }, 'How it works'),
      h('p', { class: 'help' }, HOW_IT_WORKS),
      h('p', { class: 'help', 'data-testid': 'version' }, `KinState ${APP_VERSION} · weak (test) version`)));
}
