// The Settings section at the bottom of the main view: the theme, how KinState works and what it keeps, the version.
import { h } from '../dom.js';
import { THEMES } from '../../core/screenState.js';
import { APP_VERSION } from '../../core/constants.js';

const HOW_IT_WORKS = 'On your chosen interval (15 minutes to 2 hours), KinState tracks the Kin’s body in real time: ten needs, health (a rare cold, flu or upset stomach, headaches, allergy flares), cycle, fitness and bonds, with sleep on the profile’s schedule. When the Kin acts in chat (eating, drinking, showering, resting), KinState reads it and updates the body; while you are away, the Kin cares for themself off screen and gets a summary on your return. Only perceived facts without raw numbers are sent as notes; pausing or stopping freezes time and revokes active notes. The Kin’s mood is read for you alone and never told back to the Kin. Kept in the app’s files: your settings, profiles, needs and last mood. The chat is never kept.';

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
