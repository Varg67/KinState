// The Kin's profile: what KinState knows about it. Edited as a draft and saved with Save profile; the Kin's own
// profile in Kindroid is never touched.
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { CHOICES } from '../../core/state.js';
import { formatClock } from '../../core/format.js';
import { avatar, backButton, possessive } from './common.js';

const WORDS = {
  socialRoutine: { low: 'Low', medium: 'Medium', high: 'High' },
  personality: { introvert: 'Introvert', neutral: 'Neutral', extrovert: 'Extrovert' },
  boredom: { easygoing: 'Easygoing', normal: 'Normal', restless: 'Restless' },
  workLoad: { light: 'Light', moderate: 'Moderate', heavy: 'Heavy' },
  cognitiveResilience: { sensitive: 'Sensitive', normal: 'Normal', resilient: 'Resilient' },
  appetite: { light: 'Light', normal: 'Normal', 'big-eater': 'Big eater' },
  hydration: { hydrated: 'Hydrated', normal: 'Normal', 'forgets-to-drink': 'Forgets to drink' },
  alcoholTolerance: { 'doesnt-drink': 'Doesn’t drink', lightweight: 'Lightweight', average: 'Average', 'high-tolerance': 'High tolerance' },
  sleepTrait: { 'light-sleeper': 'Light sleeper', normal: 'Normal', 'deep-sleeper': 'Deep sleeper' },
  neatness: { relaxed: 'Relaxed', normal: 'Normal', neat: 'Neat' },
  immunity: { weak: 'Weak', normal: 'Normal', strong: 'Strong' },
  fertility: { lower: 'Lower', usual: 'Usual', higher: 'Higher' },
  libido: { none: 'None', low: 'Low', medium: 'Medium', high: 'High' },
  relation: { friend: 'Friend', partner: 'Partner', family: 'Family', other: 'Other' },
};

/** A row of pills that are radio buttons, in a fieldset with its legend. */
function choice(v, key, legend, help) {
  const d = v.S.draft;
  const helpId = help ? `help-${key}` : undefined;
  return h('fieldset', { 'aria-describedby': helpId },
    h('legend', { class: 'label' }, legend),
    h('div', { class: 'seg' }, ...CHOICES[key].map((opt) => h('label', {},
      h('input', { type: 'radio', name: key, value: opt, 'data-key': `${key}-${opt}`, checked: d[key] === opt || undefined, onChange: () => v.store.setDraft({ [key]: opt }) }),
      h('span', {}, WORDS[key][opt])))),
    help ? h('p', { class: 'help', id: helpId }, help) : null);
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

/** `v` is the view: { S, store, ui, now, tz }. */
export function renderProfile(v, kin) {
  const d = v.S.draft;
  if (!d) return [backButton(v, 'open-profile')];
  return [
    backButton(v, 'open-profile'),
    h('section', { class: 'card form-card', 'aria-labelledby': 'profile-title' },
      h('div', { class: 'card-top' },
        h('div', { class: 'who-row' }, avatar(48), h('span', { class: 'who' },
          h('h1', { class: 'name', id: 'profile-title', style: 'margin:0' }, `${possessive(kin.name)} profile`),
          h('span', { class: 'muted small' }, 'What KinState knows. The Kindroid profile stays as it is.')))),
      h('div', { class: 'card-body' },
        h('h2', { class: 'form-section first' }, 'Daily life'),
        h('label', { class: 'label', for: 'f-age' }, 'Age'),
        h('input', { id: 'f-age', class: 'text-input', type: 'number', min: 18, max: 99, value: String(d.age), 'data-key': 'f-age', onChange: (ev) => v.store.setDraft({ age: Number(ev.target.value) }) }),
        h('div', { class: 'pair' }, timeField(v, 'sleepFrom', 'Goes to sleep'), timeField(v, 'sleepTo', 'Wakes up')),
        choice(v, 'sleepTrait', 'Natural sleep quality'),
        h('div', { class: 'pair' }, timeField(v, 'workFrom', 'Work or study from'), timeField(v, 'workTo', 'Until')),
        h('p', { class: 'help' }, 'On weekdays.'),
        choice(v, 'workLoad', 'Work cognitive load', 'How mentally demanding work or study hours are.'),
        choice(v, 'cognitiveResilience', 'Focus stamina', 'How quickly mental effort tires the head.'),
        choice(v, 'socialRoutine', 'Social routine', `How much ${kin.name} sees people without you.`),
        choice(v, 'personality', 'Personality', 'Shapes both Social need and Solitude battery.'),
        choice(v, 'boredom', 'Boredom tolerance'),

        h('h2', { class: 'form-section' }, 'Body'),
        choice(v, 'appetite', 'Appetite'),
        choice(v, 'hydration', 'Hydration habit'),
        choice(v, 'alcoholTolerance', 'Alcohol tolerance'),
        choice(v, 'neatness', 'Neatness'),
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
        choice(v, 'relation', `${kin.name} is your…`),

        h('button', { type: 'button', class: 'btn primary block block-gap', 'data-key': 'save-profile', onClick: () => v.store.saveProfile() }, 'Save profile'),
        v.S.savedAt ? h('p', { class: 'saved', 'data-testid': 'saved' }, icon('check', { size: 16 }), ` Saved at ${formatClock(v.S.savedAt, { timeZone: v.tz, now: v.now })}`) : null)),
  ];
}
