// The Kin's profile: what KinState knows about it (spec, section 11). Edited as a draft and saved with Save profile;
// the Kin's own profile in Kindroid is never touched.
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { CHOICES, TRAITS } from '../../core/state.js';
import { formatClock } from '../../core/format.js';
import { avatar, backButton, possessive } from './common.js';

const WORDS = {
  socialRoutine: { low: 'Low', medium: 'Medium', high: 'High' },
  personality: { introvert: 'Introvert', neutral: 'Neutral', extrovert: 'Extrovert' },
  immunity: { weak: 'Weak', normal: 'Normal', strong: 'Strong' },
  fertility: { lower: 'Lower', usual: 'Usual', higher: 'Higher' },
  libido: { none: 'None', low: 'Low', medium: 'Medium', high: 'High' },
  relation: { friend: 'Friend', partner: 'Partner', family: 'Family', other: 'Other' },
  away: { faithful: 'Faithful', open: 'Open', single: 'Single' },
};

/** A row of pills that are radio buttons, in a fieldset with its legend. */
function choice(v, key, legend, help) {
  const d = v.S.draft;
  return h('fieldset', {},
    h('legend', { class: 'label' }, legend),
    h('div', { class: 'seg' }, ...CHOICES[key].map((opt) => h('label', {},
      h('input', { type: 'radio', name: key, value: opt, 'data-key': `${key}-${opt}`, checked: d[key] === opt || undefined, onChange: () => v.store.setDraft({ [key]: opt }) }),
      h('span', {}, WORDS[key][opt])))),
    help ? h('p', { class: 'help' }, help) : null);
}

function timeField(v, key, label) {
  return h('div', {},
    h('label', { class: 'label', for: `f-${key}` }, label),
    h('input', { id: `f-${key}`, class: 'text-input', type: 'time', value: v.S.draft[key], 'data-key': `f-${key}`, onChange: (ev) => v.store.setDraft({ [key]: ev.target.value }) }));
}

function checkRow(v, key, text, why, { disabled = false } = {}) {
  return h('label', { class: 'check' },
    h('input', { type: 'checkbox', 'data-key': `f-${key}`, checked: v.S.draft[key] || undefined, disabled: disabled || undefined, onChange: (ev) => v.store.setDraft({ [key]: ev.target.checked }, { render: true }) }),
    h('span', {}, text, why ? h('span', { class: 'why' }, ` · ${why}`) : null));
}

function hobbies(v) {
  const list = v.S.draft.hobbies;
  const add = (input) => {
    const text = input.value.trim();
    if (!text) return;
    v.store.setDraft({ hobbies: list.concat([text]) }, { render: true });
    v.ui.renderAndFocus('f-hobby');
  };
  return [
    h('label', { class: 'label', for: 'f-hobby' }, 'Hobbies'),
    list.length ? h('div', { class: 'chips', style: 'margin:0 0 8px' }, ...list.map((hobby, i) => h('button', {
      type: 'button', class: 'chip', 'data-key': `hobby-${i}`, 'aria-label': `Remove ${hobby}`,
      onClick: () => { v.store.setDraft({ hobbies: list.filter((_, j) => j !== i) }, { render: true }); v.ui.renderAndFocus('f-hobby'); },
    }, hobby, icon('close', { size: 16 })))) : null,
    h('input', { id: 'f-hobby', class: 'text-input', type: 'text', placeholder: 'Add a hobby and press Enter', 'data-key': 'f-hobby', maxlength: 40,
      onKeydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); add(ev.target); } } }),
    h('p', { class: 'help' }, 'Hobbies count one and a half times for Fun.'),
  ];
}

/** `v` is the view: { S, store, ui, now, tz }. */
export function renderProfile(v, kin) {
  const d = v.S.draft;
  if (!d) return [backButton(v, 'open-profile')];
  const traits = Object.entries(TRAITS).map(([id, text]) => {
    const [name, why] = text.split(' · ');
    return h('label', { class: 'check' },
      h('input', { type: 'checkbox', 'data-key': `trait-${id}`, checked: d.traits.indexOf(id) >= 0 || undefined,
        onChange: (ev) => v.store.setDraft({ traits: ev.target.checked ? d.traits.concat([id]) : d.traits.filter((t) => t !== id) }) }),
      h('span', {}, name, h('span', { class: 'why' }, ` · ${why}`)));
  });
  return [
    backButton(v, 'open-profile'),
    h('section', { class: 'card form-card', 'aria-labelledby': 'profile-title' },
      h('div', { class: 'card-top' },
        h('div', { class: 'who-row' }, avatar(48), h('span', { class: 'who' },
          h('h1', { class: 'name', id: 'profile-title', style: 'margin:0' }, `${possessive(kin.name)} profile`),
          h('span', { class: 'muted small' }, 'What KinState knows. The Kindroid profile stays as it is.')))),
      h('div', { class: 'card-body' },
        h('h2', { class: 'form-section first' }, 'Daily life'),
        h('div', { class: 'pair' }, timeField(v, 'sleepFrom', 'Goes to sleep'), timeField(v, 'sleepTo', 'Wakes up')),
        h('div', { class: 'pair' }, timeField(v, 'workFrom', 'Work or study from'), timeField(v, 'workTo', 'Until')),
        h('p', { class: 'help' }, 'On weekdays. While working, a snack or the bathroom is fine, but not a hobby.'),
        choice(v, 'socialRoutine', 'Social routine', `How much ${kin.name} sees people without you.`),
        choice(v, 'personality', 'Personality'),
        hobbies(v),

        h('h2', { class: 'form-section' }, 'Body'),
        h('fieldset', {}, h('legend', { class: 'label' }, 'Traits'), ...traits),
        choice(v, 'immunity', 'Immunity', 'How often a cold or the flu comes, and for how long.'),
        h('label', { class: 'label', for: 'f-allergies' }, 'Allergies'),
        h('input', { id: 'f-allergies', class: 'text-input', type: 'text', value: d.allergies, maxlength: 80, 'data-key': 'f-allergies', onChange: (ev) => v.store.setDraft({ allergies: ev.target.value }) }),

        h('h2', { class: 'form-section' }, 'Cycle'),
        checkRow(v, 'cycle', `${kin.name} has a menstrual cycle`),
        h('div', { class: 'pair' },
          h('div', {}, h('label', { class: 'label', for: 'f-cycleLength' }, 'Cycle length (days)'),
            h('input', { id: 'f-cycleLength', class: 'text-input', type: 'number', min: 21, max: 40, value: String(d.cycleLength), disabled: !d.cycle || undefined, 'data-key': 'f-cycleLength', onChange: (ev) => v.store.setDraft({ cycleLength: Number(ev.target.value) }) })),
          h('div', {}, h('label', { class: 'label', for: 'f-lastPeriod' }, 'Last period began'),
            h('input', { id: 'f-lastPeriod', class: 'text-input', type: 'date', value: d.lastPeriod || '', disabled: !d.cycle || undefined, 'data-key': 'f-lastPeriod', onChange: (ev) => v.store.setDraft({ lastPeriod: ev.target.value || null }) }))),
        checkRow(v, 'pill', 'Takes the pill', 'pauses the cycle; it can still fail', { disabled: !d.cycle }),
        choice(v, 'fertility', 'Fertility'),

        h('h2', { class: 'form-section' }, 'Desire and relationships'),
        choice(v, 'libido', 'Libido', 'None turns Desire off.'),
        choice(v, 'relation', `${kin.name} is your…`, 'Attraction to you only counts for a partner.'),
        choice(v, 'away', 'Away from you', 'How desire is met off screen.'),

        h('h2', { class: 'form-section' }, 'Options'),
        checkRow(v, 'bladderAccidents', 'Bladder accidents', 'off: at 0 the Kin just goes. On: an accident, and Hygiene drops to 20.'),

        h('button', { type: 'button', class: 'btn primary block block-gap', 'data-key': 'save-profile', onClick: () => v.store.saveProfile() }, 'Save profile'),
        v.S.savedAt ? h('p', { class: 'saved', 'data-testid': 'saved' }, icon('check', { size: 16 }), ` Saved at ${formatClock(v.S.savedAt, { timeZone: v.tz, now: v.now })}`) : null)),
  ];
}
