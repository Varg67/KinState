// The first activation: KinState asks the Kin once how its body and daily state are right now (Template 1 JSON v2),
// then shows each need's answer and starting value. Any unreadable key is asked again once (fallback 70).
import { h } from '../dom.js';
import { icon, spinner } from '../icons.js';
import { needOf, bandOf } from '../../core/needs.js';
import { buildBootstrapQuestion, askedKeys } from '../../core/prompts.js';
import { avatar, possessive, renderProblem } from './common.js';
import { renderKinList } from './kinList.js';

/** `v` is the view; `entry.phase` is "new" (nothing asked yet) or "bootstrap" (the answers are coming in). */
export function renderFirstActivation(v, kin, entry) {
  const busy = v.S.busy[kin.id];
  const profile = v.store.profile();
  const question = buildBootstrapQuestion({ name: kin.name, keys: askedKeys(profile), allergies: Boolean(profile.allergies) });
  return h('section', { class: 'card', 'aria-label': `First activation: getting to know ${kin.name}` },
    h('div', { class: 'card-top' },
      h('div', { class: 'who-row' }, avatar(48), h('span', { class: 'who' },
        h('span', { class: 'name' }, `Getting to know ${kin.name}`), h('span', { class: 'muted small' }, 'First time only')))),
    v.S.picking ? h('div', { class: 'card-body' }, renderKinList(v, null)) : null,
    h('div', { class: 'card-body' },
      h('p', { class: 'lead' }, `Before it starts, KinState asks ${kin.name} once how the body is right now. The question doesn’t show up in your chat.`),
      entry.bootstrap ? renderAnswers(v, kin, entry, busy) : renderAsk(v, kin, busy),
      renderProblem(v, kin, entry, busy),
      h('details', { class: 'reader block-gap', style: 'margin-top:14px' },
        h('summary', { 'data-key': 'see-question' }, `See the question ${kin.name} gets`),
        h('div', { class: 'code' }, question))));
}

function renderAsk(v, kin, busy) {
  return h('button', { type: 'button', class: 'btn primary block block-gap', 'data-key': 'update', 'aria-busy': String(Boolean(busy)), onClick: () => v.store.update('start') },
    busy ? [spinner(), `Asking ${kin.name}…`] : `Ask ${kin.name}`);
}

function renderAnswers(v, kin, entry, busy) {
  const b = entry.bootstrap;
  const answers = b ? b.answers : [];
  const asked = answers.filter((a) => a.asked);
  const read = asked.filter((a) => !a.retrying && a.start !== null).length;
  const waiting = Boolean(b && ((b.waiting && b.waiting.length > 0) || asked.some((a) => a.retrying)));
  const pct = asked.length ? Math.round((read / asked.length) * 100) : 0;
  return [
    h('div', { class: 'progress-head' }, h('span', { style: 'font-weight:650' }, `${read} of ${asked.length} answers read`), waiting ? h('span', { class: 'muted small' }, 'asking again…') : null),
    h('div', { class: 'progress', role: 'img', 'aria-label': `${read} of ${asked.length} answers read` }, h('span', { style: `width:${pct}%` })),
    h('h2', { class: 'section-title' }, `${possessive(kin.name)} answers`),
    h('div', { class: 'facts' }, ...answers.map((a) => answerRow(a))),
    h('button', { type: 'button', class: 'btn primary block block-gap', 'data-key': 'update', disabled: waiting || Boolean(busy) || undefined, onClick: () => v.store.update('track') },
      busy ? [spinner(), 'Starting…'] : 'Start tracking'),
    h('p', { class: 'help' }, 'Starts when every answer is read. An answer that still can’t be read starts at 70.'),
  ];
}

function answerRow(a) {
  const need = needOf(a.need);
  const label = need ? need.label : a.need;
  const iconEl = h('span', { class: 'row-icon' }, icon(need ? need.icon : 'person', { size: 22 }));
  if (a.retrying) {
    return h('div', { class: 'fact retry', 'data-testid': `answer-${a.need}` }, iconEl,
      h('span', { class: 'fact-text' }, h('span', { class: 'row-label' }, label), h('span', { class: 'answer' }, 'Couldn’t read this answer. Asking once more.')),
      spinner());
  }
  const start = a.start === null ? 70 : a.start;
  return h('div', { class: `fact b-${a.asked ? bandOf(start) : 'none'}`, 'data-testid': `answer-${a.need}` }, iconEl,
    h('span', { class: 'fact-text' }, h('span', { class: 'row-label' }, label),
      h('span', { class: `answer${a.asked ? '' : ' muted'}` }, a.asked ? a.answer || 'No answer' : 'Not asked')),
    h('span', { class: 'start' }, h('span', { class: 'start-label' }, 'Starts at'), h('span', { class: 'val' }, String(start))));
}
