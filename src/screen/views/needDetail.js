// One need in detail: its value on the band scale, the next change, why it drops at its rate, what refilled it last,
// and what the Kin was told about it.
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { needOf, bandOf, factOf, bandWords } from '../../core/needs.js';
import { formatClock, formatUntil, formatRate } from '../../core/format.js';
import { CHECK_EVERY_MIN } from '../../core/constants.js';
import { backButton, fact } from './common.js';

/** The heading over the refills, per need. */
const REFILLS = {
  hunger: 'Last food', thirst: 'Last drinks', energy: 'Last sleep', bladder: 'Last bathroom', hygiene: 'Last shower and washes',
  fun: 'Last fun', social: 'Last time with people', solitude: 'Last quiet time', mental: 'Last rest and breaks', desire: 'Last moments',
};

/** `v` is the view: { S, store, ui, now, tz }. */
export function renderNeedDetail(v, kin, needId) {
  const need = needOf(needId);
  const entry = v.store.entryOf(kin.id);
  const n = entry.needs[needId];
  if (!need || !n) return [backButton(v, 'update'), h('section', { class: 'card empty' }, h('p', { class: 'muted' }, 'This need is not tracked for this Kin.'))];
  const band = bandOf(n.value);
  const t = (iso) => formatClock(iso, { timeZone: v.tz, now: v.now });
  return [
    backButton(v, `need-${needId}`),
    h('section', { class: 'card', 'aria-labelledby': 'need-title' },
      h('div', { class: `hero b-${band}` },
        h('span', { class: 'hero-icon' }, icon(need.icon, { size: 30 })),
        h('span', { class: 'hero-text' }, h('h1', { class: 'hero-title', id: 'need-title' }, need.label), h('span', { class: 'pill' }, factOf(needId, n.value))),
        h('span', { class: 'big', 'data-testid': 'need-value' }, String(n.value), h('small', {}, ' / 100'))),
      h('div', { class: 'card-body' },
        renderScale(needId, n.value),
        n.next ? renderNext(v, n) : null,
        renderRate(n),
        renderRefills(v, needId, n, t),
        renderTold(v, kin, need, n, t))),
  ];
}

/** The four bands as one strip, a pointer at the value, and what each band says. */
function renderScale(needId, value) {
  const band = bandOf(value);
  const words = bandWords(needId);
  const widths = { strong: 15, moderate: 15, mild: 20, ok: 50 };
  return [
    h('div', { class: 'scale', role: 'img', 'aria-label': `Scale from 0 to 100, now at ${value}` },
      ...['strong', 'moderate', 'mild', 'ok'].map((b) => h('span', { class: `b-${b}`, style: `width:${widths[b]}%;background:var(--band)` }))),
    h('div', { class: 'pointer', 'aria-hidden': 'true' }, h('span', { style: `left:${value}%` })),
    h('ul', { class: 'legend' }, ...words.map((w) => h('li', { class: `b-${w.band}${w.band === band ? ' now' : ''}` },
      h('span', { class: 'sw' }), h('span', { class: 'range' }, `${w.from}–${w.to}`),
      h('span', {}, w.band === 'ok' ? 'Fine · nothing is sent' : w.text, w.band === band ? ' · now' : '')))),
  ];
}

function renderNext(v, n) {
  const when = n.next && n.next.at ? formatUntil(n.next.at, v.now) : '';
  return h('div', { class: 'box next', 'data-testid': 'need-next' },
    h('span', { class: 'row-icon' }, icon('clock', { size: 22 })),
    h('span', {}, h('strong', {}, `${n.next ? n.next.text : ''}${when ? ` ${when}` : ''}`), h('br'), h('span', { class: 'muted small' }, 'if nothing refills it before then')));
}

/** Why it drops at this rate: the base rate and each multiplier, as the run computed them. */
function renderRate(n) {
  if (n.rate === null) return null;
  return [
    h('h2', { class: 'section-title' }, n.rate ? `Why it drops ${formatRate(n.rate)}` : 'Not dropping now'),
    n.factors.length ? h('dl', { class: 'rate' }, ...n.factors.map((f) => h('div', { class: `rate-row${f.label === 'Now' ? ' total' : ''}` }, h('dt', {}, f.label), h('dd', {}, f.value)))) : null,
  ];
}

function renderRefills(v, needId, n, t) {
  if (!n.recent.length) return null;
  return [
    h('h2', { class: 'section-title' }, REFILLS[needId] || 'Last refills'),
    h('div', { class: 'facts' }, ...n.recent.map((r) => h('div', { class: 'fact' },
      h('span', { class: 'fact-text' }, h('span', { class: 'row-label' }, r.at ? `${t(r.at)}${r.where ? ` · ${r.where}` : ''}` : r.where), h('span', { class: 'fact-value' }, r.what)),
      r.delta ? h('span', { class: 'plus' }, r.delta > 0 ? `+${r.delta}` : `−${-r.delta}`) : null))),
  ];
}

function renderTold(v, kin, need, n, t) {
  const max = n.updatesMax === null ? '' : n.updatesToday > n.updatesMax ? ` (${n.updatesMax} at most, plus one urgent note)` : ` of ${n.updatesMax} at most`;
  const intervalMin = (v.S && v.S.settings && v.S.settings.dispatchIntervalMin) || CHECK_EVERY_MIN;
  return [
    h('h2', { class: 'section-title' }, `What ${kin.name} was told`),
    n.told
      ? fact({ iconName: 'check', label: n.told.at ? `At the ${t(n.told.at)} check` : 'At a check', value: `“${n.told.text}”`, testid: 'need-told' })
      : fact({ iconName: 'check', label: 'Nothing yet', value: `${need.label} has been fine, so nothing was sent.`, testid: 'need-told' }),
    h('p', { class: 'note' }, `KinState checks every ${intervalMin} minutes, so ${kin.name} hears about a change up to ${intervalMin} minutes late. ${need.label} updates today: ${n.updatesToday}${max}. ${kin.name} decides what to do about it.`),
  ];
}

