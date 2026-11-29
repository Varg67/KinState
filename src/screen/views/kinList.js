// The list of attached Kins, to pick the one of the current roleplay (as in Clotheskin), and the card without a Kin.
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { formatRelative } from '../../core/format.js';
import { avatar } from './common.js';

/** One line under a Kin's name in the list. */
function kinLine(entry, now) {
  if (entry.phase === 'new') return 'Not started yet';
  if (entry.phase === 'bootstrap') return 'Getting to know them';
  return entry.lastReadAt ? `Read ${formatRelative(entry.lastReadAt, now)}` : 'Not read yet';
}

/** `v` is the view: { S, store, ui, now, tz }. `intro` goes above the list (null on the card). */
export function renderKinList(v, intro) {
  const current = v.store.selectedKin();
  return h('div', { class: 'picker' },
    intro,
    h('ul', { class: 'profile-list', role: 'list' }, ...v.store.known().map((k) => {
      const isCurrent = Boolean(current && current.id === k.id);
      const pick = () => { v.store.pick(k); v.ui.renderAndFocus('update'); };
      return h('li', {},
        h('button', { type: 'button', class: `profile-pick${isCurrent ? ' selected' : ''}`, 'aria-pressed': String(isCurrent), 'data-key': `pick-${k.id}`, onClick: pick },
          avatar(36), h('span', { class: 'pp-text' }, h('strong', {}, k.name), h('span', { class: 'muted' }, kinLine(v.store.entryOf(k.id), v.now))),
          isCurrent ? h('span', { class: 'tag' }, 'Selected') : null));
    })),
    h('p', { class: 'help' }, 'Only the selected Kin is followed. To attach or detach a Kin, open KinState’s settings in Kindroid Apps and use Kins.'));
}

/** No Kin on screen: still connecting, none attached, or several and none chosen (the picker). */
export function renderNoKin(v) {
  if (!v.store.known().length && !v.S.kinsKnown) return h('section', { class: 'card empty' }, h('p', { class: 'muted' }, 'Connecting to Kindroid…'));
  if (!v.store.known().length) {
    return h('section', { class: 'card empty', 'data-testid': 'no-kin' },
      h('div', { class: 'empty-art' }, icon('users', { size: 40 })),
      h('h2', {}, 'Select a Kin'),
      h('p', { class: 'muted' }, 'No Kin is attached to this app yet. In Kindroid Apps, open KinState’s settings, go to Kins and tick the Kin you want to follow.'));
  }
  return h('section', { class: 'card picker-card', 'aria-labelledby': 'picker-title' },
    renderKinList(v, [h('h2', { id: 'picker-title' }, 'Select a Kin'), h('p', { class: 'muted' }, 'Which Kin is in your roleplay now?')]));
}
