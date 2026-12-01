// Pieces shared by the views: the Kin's avatar, the bar of ten squares, a fact row, the back button.
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { squaresOf } from '../../core/needs.js';

/** The round picture of a Kin (the same person icon for all: KinState has no access to their pictures). */
export function avatar(size, iconName = 'person') {
  return h('span', { class: 'avatar', style: `width:${size}px;height:${size}px` }, icon(iconName, { size: Math.round(size * 0.55) }));
}

/**
 * Ten squares, one per ten points; the unfinished ten is a part-filled square. The colour comes from the parent's
 * band class (--band). `halves`: a wider gap after the fifth square, the line between fine and the told bands.
 */
export function squares(value, { label, halves = true, cls = '' } = {}) {
  const { full, part } = squaresOf(value);
  const cells = [];
  for (let i = 0; i < 10; i++) {
    if (i < full) cells.push(h('span', { class: 'sq full' }));
    else if (i === full && part) cells.push(h('span', { class: 'sq part' }, h('span', { class: 'sq-fill', style: `width:${part * 10}%` })));
    else cells.push(h('span', { class: 'sq' }));
  }
  return h('span', { class: `squares${halves ? ' halves' : ''}${cls ? ` ${cls}` : ''}`, role: 'img', 'aria-label': label || `${Math.round(value)} of 100` }, ...cells);
}

/** One row of facts: an icon, a small label and a sentence. */
export function fact({ iconName, label, value, testid, top = false, extra = null }) {
  return h('div', { class: `fact${top ? ' top' : ''}` },
    h('span', { class: 'row-icon' }, icon(iconName, { size: 22 })),
    h('span', { class: 'fact-text' },
      h('span', { class: 'row-label' }, label),
      h('span', { class: 'fact-value', 'data-testid': testid }, value),
      extra));
}

/** The profile's body shapes, in the screen's words (profile and Status). */
export const SHAPE_WORDS = { slender: 'Slender', lean: 'Lean', average: 'Average', curvy_soft: 'Curvy / soft', athletic_muscular: 'Athletic / muscular', stocky: 'Stocky', plus_size: 'Plus size' };

/** "‹ Status": back to the main view, keyboard focus on what was opened. */
export function backButton(v, focusAfter) {
  return h('button', { type: 'button', class: 'back', 'data-key': 'back', onClick: () => v.ui.go({ name: 'status' }, focusAfter) },
    icon('back', { size: 20 }), 'Status');
}

/** The ’s of a name ("Bianca’s", "James’s"). */
export const possessive = (name) => `${name}’s`;

/** A setting that was not saved, the action's own error, or the last run's (never while a run goes on). */
export function renderProblem(v, kin, entry, busy) {
  const own = v.S.error && (v.S.error.save || v.S.error.kinId === kin.id) ? v.S.error.text : null;
  const problem = own || entry.error;
  if (!problem || busy) return null;
  return h('div', { class: 'banner error', role: 'alert', 'data-testid': 'banner' }, icon('alert', { size: 18 }), h('span', { class: 'banner-text' }, problem),
    h('button', { type: 'button', class: 'btn small', 'data-key': 'retry', onClick: () => v.store.update('read') }, 'Try again'));
}
