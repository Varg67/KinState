// The Kin's profile: what KinState knows about it. Edited as a draft and saved with Save profile; the Kin's own
// profile in Kindroid is never touched.
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { CHOICES } from '../../core/screenState.js';
import { formatClock } from '../../core/format.js';
import { avatar, backButton, possessive, SHAPE_WORDS } from './common.js';

const LOVE = { quality_time: 'Quality time', words: 'Words', acts_of_service: 'Acts of service', physical_touch: 'Touch', gifts: 'Gifts' };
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
  symptoms: { mild: 'Mild', moderate: 'Moderate', intense: 'Intense' },
  periodLibido: { drops: 'Drops', neutral: 'Neutral', rises: 'Rises' },
  contraception: { none: 'None', pill: 'Pill', iud: 'IUD or implant' },
  fertility: { lower: 'Lower', usual: 'Usual', higher: 'Higher' },
  libido: { none: 'None', low: 'Low', medium: 'Medium', high: 'High' },
  relationshipType: { acquaintance: 'Acquaintance', friend: 'Friend', close_friend: 'Close friend', crush: 'Crush', partner: 'Partner', married: 'Married', ex: 'Ex', family: 'Family' },
  loveLanguage: LOVE,
  loveLanguage2: { none: 'None', ...LOVE },
  jealousy: { secure: 'Secure', normal: 'Normal', jealous: 'Jealous' },
  forgiveness: { forgiving: 'Forgiving', normal: 'Normal', 'holds-grudges': 'Holds grudges' },
  frame: { narrow: 'Narrow', medium: 'Medium', broad: 'Broad' },
  bodyShape: SHAPE_WORDS,
  activityLevel: { sedentary: 'Sedentary', normal: 'Normal', active: 'Active', athletic: 'Athletic' },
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

/**
 * A pregnancy or postpartum under way (the run keeps it in status.json): editing the dates or turning the cycle off
 * keeps it; only turning pregnancy off ends it. Fixed words.
 */
function heldWarning(v, kin, where) {
  const held = v.store.entryOf(kin.id).cycleHeld;
  if (!held) return null;
  const what = held.kind === 'pregnancy' ? 'A pregnancy is under way' : `${kin.name} is in the weeks after giving birth`;
  const text = where === 'off'
    ? (held.kind === 'pregnancy' ? 'Turning this off ends the pregnancy under way.' : 'Turning this off ends the weeks after the birth and starts a new cycle.')
    : `${what}. Changing the dates or turning the cycle off won’t end it; the cycle starts again after the weeks that follow the birth.`;
  return h('p', { class: 'help', 'data-testid': `held-${where}` }, icon('alert', { size: 14 }), ` ${text}`);
}

/** The cycle's fields, shown only with the cycle on; fertility only when a pregnancy can happen. */
function cycleFields(v, kin, d) {
  return [
    h('div', { class: 'pair' },
      h('div', {}, h('label', { class: 'label', for: 'f-cycleLength' }, 'Cycle length (days)'),
        h('input', { id: 'f-cycleLength', class: 'text-input', type: 'number', min: 21, max: 40, value: String(d.cycleLength), 'data-key': 'f-cycleLength', onChange: (ev) => v.store.setDraft({ cycleLength: Number(ev.target.value) }) })),
      h('div', {}, h('label', { class: 'label', for: 'f-lastPeriod' }, 'Last period began'),
        h('input', { id: 'f-lastPeriod', class: 'text-input', type: 'date', value: d.lastPeriod || '', 'data-key': 'f-lastPeriod', onChange: (ev) => v.store.setDraft({ lastPeriod: ev.target.value || null }) }))),
    // While a pregnancy or postpartum is under way, the dates do not restart anything (the warning above says so).
    v.store.entryOf(kin.id).cycleHeld
      ? h('p', { class: 'help', 'data-testid': 'cycle-dates-help' }, 'Where the cycle starts. Each cycle then runs a day or two shorter or longer on its own.')
      : h('p', { class: 'help', 'data-testid': 'cycle-dates-help' }, 'Where the cycle starts. Each cycle then runs a day or two shorter or longer on its own; changing either starts it again from here.'),
    choice(v, 'symptoms', 'Period symptoms', 'Cramps on the first days, and how much PMS weighs.'),
    choice(v, 'periodLibido', 'Desire during the period'),
    choice(v, 'contraception', 'Contraception', 'The pill keeps the cycle regular, with no fertile days and milder symptoms. A condom is for each scene.'),
    checkRow(v, 'pregnancyEnabled', 'Pregnancy can happen', `off by default; ${kin.name} is told only after a test or a long delay`),
    heldWarning(v, kin, 'off'),
    d.pregnancyEnabled ? choice(v, 'fertility', 'Fertility') : null,
  ];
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

        h('h2', { class: 'form-section' }, 'Build and fitness'),
        choice(v, 'frame', 'Frame', 'Bone structure. A broad frame builds muscle a little faster.'),
        choice(v, 'bodyShape', 'Natural body shape', `Where ${possessive(kin.name)} body returns to. Eating and training move it slowly, over weeks; changing this starts the body again from here.`),
        choice(v, 'activityLevel', 'Activity level', `Active and athletic keep training off screen. Changing this starts ${possessive(kin.name)} fitness again from here.`),

        h('h2', { class: 'form-section' }, 'Cycle'),
        checkRow(v, 'cycle', `${kin.name} has a menstrual cycle`),
        heldWarning(v, kin, 'dates'),
        ...(d.cycle ? cycleFields(v, kin, d) : []),

        h('h2', { class: 'form-section' }, 'Desire and relationships'),
        choice(v, 'libido', 'Libido', 'None turns Desire off.'),

        h('h2', { class: 'form-section' }, 'The bond with you'),
        choice(v, 'relationshipType', `${kin.name} is your…`, 'Changing this or the date starts the bond again from its usual level.'),
        h('label', { class: 'label', for: 'f-relationshipSince' }, 'Together since'),
        h('input', { id: 'f-relationshipSince', class: 'text-input', type: 'date', value: d.relationshipSince || '', 'data-key': 'f-relationshipSince', onChange: (ev) => v.store.setDraft({ relationshipSince: ev.target.value || null }) }),
        h('p', { class: 'help' }, 'How long you have known each other. A long bond weathers a few quiet days; a new one cools faster.'),
        choice(v, 'loveLanguage', 'Love language'),
        choice(v, 'loveLanguage2', 'Second love language'),
        choice(v, 'jealousy', 'Jealousy', 'How hard a breach of trust lands.'),
        choice(v, 'forgiveness', 'Forgiveness', 'How fast a hurt fades after a real apology.'),

        h('button', { type: 'button', class: 'btn primary block block-gap', 'data-key': 'save-profile', onClick: () => v.store.saveProfile() }, 'Save profile'),
        v.S.savedAt ? h('p', { class: 'saved', 'data-testid': 'saved' }, icon('check', { size: 16 }), ` Saved at ${formatClock(v.S.savedAt, { timeZone: v.tz, now: v.now })}`) : null)),
  ];
}
