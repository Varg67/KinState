// The main view: the Kin, the day off screen (if any), the ten needs, health, cycle and fitness, the Kin's mood (a mirror),
// Update status, and what the Kin is told. Before the first activation is done, the first activation instead.
import { h } from '../dom.js';
import { icon, spinner } from '../icons.js';
import { NEEDS, bandOf, factOf, moodLine, CONDITIONS, STAGES, CYCLE_PHASES } from '../../core/needs.js';
import { formatClock, formatRelative } from '../../core/format.js';
import { CHECK_EVERY_MIN } from '../../core/constants.js';
import { DISPATCH_INTERVAL_MIN, DISPATCH_INTERVAL_MAX, DISPATCH_INTERVAL_STEP, normalizeDispatchInterval } from '../../core/screenState.js';
import { avatar, squares, fact, possessive, renderProblem, SHAPE_WORDS } from './common.js';
import { renderKinList } from './kinList.js';
import { renderFirstActivation } from './bootstrap.js';

/** `v` is the view: { S, store, ui, now, tz }. */
export function renderStatus(v, kin) {
  const entry = v.store.entryOf(kin.id);
  if (entry.phase !== 'tracking') return renderFirstActivation(v, kin, entry);
  const busy = v.S.busy[kin.id];
  return [
    h('section', { class: 'card', 'aria-label': `${kin.name}: body status` },
      renderTop(v, kin, entry),
      v.S.picking ? h('div', { class: 'card-body' }, renderKinList(v, null)) : null,
      h('div', { class: 'card-body' },
        entry.away ? awayBanner(v, kin, entry) : null,
        renderNeeds(v, entry),
        renderCondition(kin, entry),
        renderMood(v, kin, entry),
        renderUpdate(v, entry, busy),
        renderProblem(v, kin, entry, busy),
        renderReading(v, kin, entry),
        renderTelling(v, kin, entry))),
    h('button', { type: 'button', class: 'link-card', 'data-key': 'open-profile', onClick: () => v.ui.go({ name: 'profile' }, 'back') },
      h('span', {}, `${possessive(kin.name)} profile`), h('span', { class: 'chev' }, icon('chevron', { size: 18 }))),
  ];
}

/** The Kin's name, when it came back to the chat, and the button that opens the Kin list when others are attached. */
export function renderTop(v, kin, entry, sub) {
  const others = v.store.known().length - 1;
  const toggle = () => { v.S.picking = !v.S.picking; v.ui.renderAndFocus(v.S.picking ? `pick-${kin.id}` : 'switch'); };
  const line = sub !== undefined ? sub
    : entry.inChatSince ? `In the chat since ${formatClock(entry.inChatSince, { timeZone: v.tz, now: v.now })}`
      : entry.lastReadAt ? `Read ${formatRelative(entry.lastReadAt, v.now)}` : '';
  return h('div', { class: 'card-top' },
    h('div', { class: 'who-row' }, avatar(48), h('span', { class: 'who' }, h('span', { class: 'name' }, kin.name),
      line ? h('span', { class: 'muted small' }, line) : null)),
    others > 0 ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': v.S.picking ? 'Close the Kin list' : 'Switch Kin', 'aria-expanded': String(v.S.picking), 'data-key': 'switch', onClick: toggle },
      icon(v.S.picking ? 'close' : 'users', { size: 20 })) : null);
}

function awayBanner(v, kin, entry) {
  const n = entry.away ? entry.away.items.length : 0;
  return h('button', { type: 'button', class: 'away-banner', 'data-key': 'open-away', onClick: () => v.ui.go({ name: 'away' }, 'back') },
    icon('moon', { size: 22 }),
    h('span', { class: 'away-banner-text' }, `While you were away, ${n} thing${n === 1 ? '' : 's'} happened in ${possessive(kin.name)} day. `, h('strong', {}, 'See the list')),
    h('span', { class: 'chev' }, icon('chevron', { size: 18 })));
}

/** The ten needs (those the run tracks for this Kin: Desire is off with no libido). Each row opens its detail. */
function renderNeeds(v, entry) {
  const rows = NEEDS.filter((n) => entry.needs[n.id]).map((n) => {
    const value = entry.needs[n.id].value;
    const band = bandOf(value);
    const text = factOf(n.id, value);
    return h('button', { type: 'button', class: `need b-${band}`, 'data-key': `need-${n.id}`, 'data-testid': `need-${n.id}`, 'aria-label': `${n.label}: ${text}, ${value} of 100. Details`, onClick: () => v.ui.go({ name: 'need', need: n.id }, 'back') },
      h('span', { class: 'row-icon' }, icon(n.icon, { size: 22 })),
      h('span', { class: 'need-main' },
        h('span', { class: 'need-top' }, h('span', { class: 'need-name' }, n.label),
          h('span', { class: 'pill' }, band === 'strong' ? icon('alert', { size: 14 }) : null, text)),
        h('span', { class: 'bar-row' }, squares(value), h('span', { class: 'num' }, String(value)))),
      h('span', { class: 'chev' }, icon('chevron', { size: 18 })));
  });
  return [h('h2', { class: 'section-title' }, 'Body'), h('div', { class: 'needs' }, ...rows)];
}

/** The cycle in words for the person. An untold pregnancy is shown, marked as not known to the Kin yet. */
function cycleLine(kin, c) {
  const p = c.pregnancy;
  let line;
  if (c.phase === 'period') line = `Period, day ${c.day} (${c.flow === 'heavy' ? 'heavy' : 'lighter'} flow${c.cramps === 2 ? ', strong cramps' : c.cramps === 1 ? ', cramps' : ''}).`;
  else if (c.phase === 'late') line = `Period ${c.late} day${c.late === 1 ? '' : 's'} late (day ${c.day}, usually ${c.length}).`;
  else if (c.phase === 'pregnant' && p) line = `Pregnant, week ${p.week} (trimester ${p.trimester}).`;
  else if (c.phase === 'labor') line = 'Labor has started.';
  else if (c.phase === 'postpartum') line = `Postpartum, week ${c.postpartumWeek} of 6.`;
  else line = CYCLE_PHASES[c.phase] ? `${CYCLE_PHASES[c.phase]}, day ${c.day} of ${c.length}.` : `Day ${c.day} of ${c.length}.`;
  return p && !p.told ? `${line} Pregnant, week ${p.week}: not known to ${kin.name} yet.` : line;
}

/** Fitness and body for the person: the band, the shape now against the profile's, and stiff or sore now. */
function physicalLine(p) {
  const shape = (s) => (SHAPE_WORDS[s] || 'Average').toLowerCase();
  const body = p.shape === p.setPoint ? shape(p.shape) : `${shape(p.shape)} (natural: ${shape(p.setPoint)})`;
  return `Fitness ${p.fitness} of 100, ${p.band}. Body: ${body}.${p.sore ? ' Sore muscles.' : ''}${p.stiff ? ' Stiff from days without moving.' : ''}`;
}

const BOND_TYPE = { acquaintance: 'Acquaintance', friend: 'Friend', close_friend: 'Close friend', crush: 'Crush', partner: 'Partner', married: 'Married', ex: 'Ex', family: 'Family' };
const BOND_TIME = { new: 'under a month', established: 'months', long_term: 'years', deep_history: 'over five years' };
const BOND_BAND = { solid: 'solid', cooling: 'cooling or shaken', strained: 'worn, in crisis', breaking: 'at a breaking point' };

/** The bond with the person, for the person only: the numbers and the band are never told to the Kin. */
function bondLine(r) {
  const quiet = r.quietDays ? ` No message from you in ${r.quietDays === 1 ? 'over a day' : `${r.quietDays} days`}.` : '';
  return `${BOND_TYPE[r.type] || 'Friend'}, ${BOND_TIME[r.duration] || 'months'}. Affection ${r.affection}, trust ${r.trust}: ${BOND_BAND[r.band] || 'solid'}.${quiet}${r.hurt ? ' An unresolved hurt.' : ''}${r.shock ? ' Shaken by a recent blow.' : ''}`;
}

function renderCondition(kin, entry) {
  const rows = [];
  if (entry.health) {
    const x = entry.health;
    rows.push(fact({ iconName: 'health', label: 'Health', testid: 'health', value: `${CONDITIONS[x.condition]}${x.days > 1 ? `, day ${x.day} of ${x.days}` : ''}. ${STAGES[x.stage]}.` }));
  }
  if (entry.cycle) {
    rows.push(fact({ iconName: 'cycle', label: 'Cycle', testid: 'cycle', value: cycleLine(kin, entry.cycle) }));
  }
  if (entry.physical) {
    rows.push(fact({ iconName: 'fitness', label: 'Fitness and body', testid: 'physical', value: physicalLine(entry.physical) }));
  }
  if (entry.relationship) {
    rows.push(fact({ iconName: 'users', label: 'The bond with you', testid: 'bond', value: bondLine(entry.relationship) }));
  }
  return rows.length ? [h('h2', { class: 'section-title' }, 'Condition'), h('div', { class: 'facts' }, ...rows)] : null;
}

/** The mood the Kin reported: shown to the person, never told back to the Kin (spec, section 10). */
function renderMood(v, kin, entry) {
  const m = entry.mood;
  if (!m) return null;
  return [
    h('h2', { class: 'section-title' }, `Mood · ${possessive(kin.name)} own`),
    fact({
      iconName: 'mood', top: true, testid: 'mood',
      label: m.at ? `Read ${formatRelative(m.at, v.now)}` : 'Read from the Kin',
      value: moodLine(m),
      extra: [
        squares(m.intensity * 10, { label: `Intensity ${m.intensity} of 10`, halves: false, cls: 'mood-squares' }),
        m.cause ? h('span', { class: 'quote' }, `“${m.cause.charAt(0).toUpperCase()}${m.cause.slice(1)}”`) : null,
      ],
    }),
    h('p', { class: 'note' }, `Shown only to you. KinState never tells ${kin.name} how they feel.`),
  ];
}

function formatIntervalMin(min) {
  if (min < 60) return `Every ${min} min`;
  if (min % 60 === 0) return `Every ${min / 60} h`;
  return `Every ${Math.floor(min / 60)} h ${min % 60} min`;
}

function formatReadDiag(d, v) {
  if (!d) return null;
  let msg;
  if (d.reason === 'same_turn' || !d.turnChanged) {
    msg = d.pendingCount ? `Last read: no new chat activity (${d.pendingCount} pending)` : 'Last read: no new chat activity';
  } else {
    const parts = [];
    if (d.appliedCount) parts.push(`${d.appliedCount} applied`);
    if (d.pendingCount) parts.push(`${d.pendingCount} pending`);
    if (d.droppedCount) parts.push(`${d.droppedCount} dropped`);
    msg = parts.length ? `Last read: ${parts.join(', ')}` : 'Last read: no body events';
  }
  return d.at ? `${msg} · ${formatClock(d.at, { timeZone: v.tz, now: v.now })}` : msg;
}

/** Update status (busy while a run goes on), when the last reading was, and when the next check is. */
function renderUpdate(v, entry, busy) {
  const t = (iso) => formatClock(iso, { timeZone: v.tz, now: v.now });
  const runMode = v.S.settings.runMode || 'play';
  const nextInfo = runMode === 'stop'
    ? ' · stopped'
    : runMode === 'pause'
      ? ' · paused'
      : entry.nextCheckAt
        ? [' · next check ', h('time', { datetime: entry.nextCheckAt }, t(entry.nextCheckAt))]
        : null;
  return [
    h('button', { type: 'button', class: 'btn primary block block-gap', 'data-key': 'update', 'aria-busy': String(Boolean(busy)), onClick: () => v.store.update('read') },
      busy ? [spinner(), 'Reading…'] : [icon('refresh', { size: 18 }), 'Update status']),
    h('p', { class: 'meta', 'data-testid': 'last-read' }, 'Last read: ',
      entry.lastReadAt ? [h('time', { datetime: entry.lastReadAt }, t(entry.lastReadAt)), ' · ', h('span', { class: 'rel', 'data-iso': entry.lastReadAt }, formatRelative(entry.lastReadAt, v.now))] : 'never',
      nextInfo),
  ];
}

/** Automation controls: Play/Pause/Stop mode, check interval slider, reads count, and last read diagnostic. */
function renderReading(v, kin, entry) {
  const runMode = v.S.settings.runMode || 'play';
  const legacyPaused = runMode === 'play' && v.S.settings.scenePaused;
  const intervalMin = v.S.settings.dispatchIntervalMin || CHECK_EVERY_MIN;
  const n = entry.readsToday || 0;
  const isPlay = runMode === 'play' && !legacyPaused;
  const isPause = runMode === 'pause' || legacyPaused;
  const isStop = runMode === 'stop';
  const stateLabel = isStop ? 'Stopped' : isPause ? 'Paused' : 'Running';
  const stateClass = isStop ? 'state' : isPause ? 'state paused' : 'state on';
  const outLabel = h('span', { class: 'auto-value', 'data-testid': 'interval-label' }, formatIntervalMin(intervalMin));
  const diag = formatReadDiag(entry.readDiag, v);
  const modeBtn = (key, label, iconName, active, nextMode, nextPaused) => h('button', {
    type: 'button',
    class: `btn small${active ? ' primary' : ''}`,
    'data-key': key,
    'data-testid': key,
    'aria-pressed': String(active),
    onClick: () => v.store.saveSettings({ runMode: nextMode, scenePaused: nextPaused }),
  }, icon(iconName, { size: 15 }), label);

  let note;
  if (isStop) note = `Stopped: time frozen, live notes cleared, and nothing asked until you press Start. Reads today: ${n}.`;
  else if (runMode === 'pause') note = `Paused: time frozen and live notes cleared until you press Resume. Reads today: ${n}.`;
  else if (legacyPaused) note = `Chat reading paused: needs still change, no reads of ${kin.name} and no notes. Reads today: ${n}.`;
  else note = `${formatIntervalMin(intervalMin)} while active, stepping to 30–90 min when quiet and 2 h during sleep. Reads today: ${n}.`;

  const stopDrag = () => { v.S.dragging = false; };
  return h('div', { class: 'box', role: 'group', 'aria-labelledby': 'reading-title' },
    h('div', { class: 'box-head' }, h('span', { id: 'reading-title' }, 'Automation'), h('span', { class: stateClass, 'data-testid': 'reading-state' }, stateLabel)),
    h('div', { class: 'auto-controls', role: 'group', 'aria-label': 'Automation mode' },
      modeBtn('mode-play', runMode === 'pause' ? 'Resume' : runMode === 'stop' ? 'Start' : 'Play', 'play', isPlay, 'play', false),
      modeBtn('mode-pause', 'Pause', 'pause', isPause, 'pause', true),
      modeBtn('mode-stop', 'Stop', 'stop', isStop, 'stop', true)),
    h('div', { class: 'auto-head' },
      h('label', { class: 'row-label', for: 'dispatch-interval' }, 'Check interval'),
      outLabel),
    h('input', {
      type: 'range',
      id: 'dispatch-interval',
      class: 'ruler',
      'data-key': 'dispatch-interval',
      'data-testid': 'dispatch-interval',
      min: DISPATCH_INTERVAL_MIN,
      max: DISPATCH_INTERVAL_MAX,
      step: DISPATCH_INTERVAL_STEP,
      value: String(intervalMin),
      'aria-valuetext': formatIntervalMin(intervalMin),
      onPointerdown: () => { v.S.dragging = true; },
      onPointerup: stopDrag,
      onPointercancel: stopDrag,
      onBlur: stopDrag,
      onInput: (ev) => {
        const txt = formatIntervalMin(normalizeDispatchInterval(ev.target.value));
        outLabel.textContent = txt;
        ev.target.setAttribute('aria-valuetext', txt);
      },
      onChange: (ev) => {
        v.S.dragging = false;
        v.store.saveSettings({ dispatchIntervalMin: normalizeDispatchInterval(ev.target.value) });
      },
    }),
    h('div', { class: 'ruler-ends muted' }, h('span', {}, '15 min'), h('span', {}, '2 h')),
    h('p', { class: 'help', 'data-testid': 'reads-today' }, note),
    diag ? h('p', { class: 'help', 'data-testid': 'read-diag' }, diag) : null);
}

/** What the Kin is told: only facts it cannot know by itself, when they change. Never its mood. */
function renderTelling(v, kin, entry) {
  const on = v.S.settings.tellBody;
  const intervalMin = v.S.settings.dispatchIntervalMin || CHECK_EVERY_MIN;
  return h('div', { class: 'box', role: 'group', 'aria-labelledby': 'telling-title' },
    h('div', { class: 'box-head' }, h('span', { id: 'telling-title' }, `Telling ${kin.name}`), h('span', { class: `state${on ? ' on' : ''}` }, on ? 'On' : 'Off')),
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', 'data-key': 'tell-body', checked: on || undefined, onChange: (ev) => v.store.saveSettings({ tellBody: ev.target.checked }) }),
      h('span', {}, `Tell ${kin.name} when the body changes`)),
    h('p', { class: 'help' }, `Only facts ${kin.name} can’t know by themself, and only when they change: a new level, a cold, the cycle, the day while you were away. Never the mood. KinState checks ${formatIntervalMin(intervalMin).toLowerCase()}.${on ? ` Today: ${entry.tellsToday} update${entry.tellsToday === 1 ? '' : 's'}.` : ''}`));
}
