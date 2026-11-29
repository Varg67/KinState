// While you were away: the Kin's day off screen, played by the run from the profile's simple rules (spec, section 9),
// as a timeline. The Kin got the same list as facts, and tells it its own way.
import { h } from '../dom.js';
import { icon, AWAY_ICONS } from '../icons.js';
import { formatClock, formatDuration, formatTime } from '../../core/format.js';
import { avatar, backButton, possessive } from './common.js';

/** `v` is the view: { S, store, ui, now, tz }. */
export function renderAway(v, kin) {
  const away = v.store.entryOf(kin.id).away;
  if (!away) return [backButton(v, 'update'), h('section', { class: 'card empty' }, h('p', { class: 'muted' }, 'Nothing happened off screen yet.'))];
  const t = (iso) => formatClock(iso, { timeZone: v.tz, now: v.now });
  const span = away.from && away.to ? `${t(away.from)} to ${t(away.to)} · ${formatDuration(away.from, away.to)}` : '';
  return [
    backButton(v, 'open-away'),
    h('section', { class: 'card', 'aria-labelledby': 'away-title' },
      h('div', { class: 'card-top' },
        h('div', { class: 'who-row' }, avatar(48, 'moon'), h('span', { class: 'who' },
          h('h1', { class: 'name', id: 'away-title', style: 'margin:0' }, 'While you were away'),
          span ? h('span', { class: 'muted small' }, span) : null))),
      h('div', { class: 'card-body' },
        h('p', { class: 'lead' }, `${kin.name} lived the day by the simple rules of the profile. `,
          away.toldAt ? `${kin.name} got this list at the ${t(away.toldAt)} check, the first after you came back, ` : `${kin.name} gets this list at the first check after you come back, `,
          'and tells it their own way: who, where, how it felt.'),
        h('h2', { class: 'section-title' }, `${possessive(kin.name)} day`),
        h('ol', { class: 'tl' }, ...away.items.map((x) => h('li', { class: `tl-item${x.event ? ' event' : ''}` },
          h('span', { class: 'tl-time' }, x.at ? formatTime(x.at, { timeZone: v.tz }) : ''),
          h('span', { class: 'tl-rail', 'aria-hidden': 'true' }, h('span', { class: 'tl-dot' })),
          h('span', { class: 'tl-card' },
            h('span', { class: 'tl-icon' }, icon(x.event ? 'star' : AWAY_ICONS[x.kind] || 'clock', { size: 18 })),
            h('span', { class: 'tl-text' },
              h('span', { class: 'tl-what' }, x.event ? h('span', { class: 'event-tag' }, 'Event') : null, x.what),
              x.note ? h('span', { class: 'tl-note' }, x.note) : null))))),
        away.alsoSent.length ? h('div', { class: 'box' },
          h('strong', {}, away.toldAt ? `Also sent at ${t(away.toldAt)}` : 'Also sent'),
          h('div', { class: 'chips' }, ...away.alsoSent.map((s) => h('span', { class: 'chip' }, s)))) : null,
        h('p', { class: 'note' }, 'These are simple rules for now. Later, the Planner will plan the days.'),
        h('button', { type: 'button', class: 'btn primary block block-gap', 'data-key': 'away-done', onClick: () => v.ui.go({ name: 'status' }, 'open-away') }, 'Back to status'))),
  ];
}
