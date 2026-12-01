// The Settings section at the bottom of the main view: the theme, how KinState works and what it keeps, the version.
import { h } from '../dom.js';
import { THEMES } from '../../core/state.js';
import { APP_VERSION } from '../../core/constants.js';

const HOW_IT_WORKS = 'Every 15 minutes, KinState works out the Kin’s body in real time: ten needs, health (a rare cold, flu or upset stomach, headaches, allergy flares) and the cycle, with sleep on the schedule of the Kin’s profile. When a need moves to another band, the Kin is told, as a fact; what to do about it is up to the Kin. The Kin is read every 15 minutes while you chat, less often when the chat is quiet (up to 90 minutes apart), never while it sleeps or while you pause it. The Kin’s mood is read and shown to you only: it is never told back to the Kin. Not yet in this version: what the Kin eats, drinks or does in the chat, and the Kin’s day while you are away. Kept in the app’s files: your settings and each Kin’s profile, the needs and what explains them, and the last mood. The chat is never kept.';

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
