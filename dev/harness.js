// The dev harness: a stand-in for Kindroid around the real screen, running the real program (run/program.js).
//   - the page side of the screen protocol (kins, files.read, files.write, action), as in the Kindroid guide;
//   - the run side: the `kin` functions program.js expects (files, kins, ask, tell), with a stand-in Kin whose answers
//     are the text boxes on the page;
//   - time: "Run the 15-minute start now", or "Let time pass" (the saved times move back, then one start runs).
// Browser checks drive it through window.dev. Relative imports: the same page works from npm start and as a preview.
import { runProgram } from '../run/program.js';
import { promptKind } from '../src/core/prompts.js';
import { SCENES, ANSWERS, standInScene } from './scenes.js';

const STORE = 'kinstate-dev';
const frame = document.getElementById('frame');
const $ = (id) => document.getElementById(id);
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };

const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } })();
const state = { files: new Map(Object.entries(saved.files || {})), kins: saved.kins || [], scene: saved.scene || 'new', actionDelayMs: 400, calls: [], chat: { turn: 0, quietSince: null }, shiftMs: 0 };
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify({ files: Object.fromEntries(state.files), kins: state.kins, scene: state.scene })); } catch { /* still works, it only forgets on reload */ } };

function log(kind, ...entry) {
  state.calls.push([kind, ...entry]);
  const li = document.createElement('li');
  if (kind === 'kin tell') li.className = 'tell';
  if (kind.startsWith('kin end')) li.className = 'end';
  li.textContent = [kind, ...entry].map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('  ').slice(0, 400);
  $('log').prepend(li);
}

// ---------------------------------------------------------------- the stand-in Kin and `kin` for the run
const kin = {
  async get(path) { return state.files.has(path) ? state.files.get(path) : null; },
  async put(path, text) { state.files.set(path, text); persist(); },
  async kins() { return state.kins; },
  async ask(prompt, { kin: id } = {}) {
    const kind = promptKind(prompt);
    log('kin ask', kind, id);
    await new Promise((r) => setTimeout(r, 250));
    const mode = $('kindroid').value;
    if (mode === 'busy') throw new Error('kin ask failed: 429 busy');
    if (mode === 'maintenance') throw new Error('kin ask failed: Kindroid is under scheduled maintenance');
    const text = $(`a-${kind}`).value;
    // The scene read follows the chat control: a new message at every read while chatting, the same one when quiet.
    return kind === 'mood' ? standInScene(text, { mode: $('chat').value, chat: state.chat, now: Date.now() + state.shiftMs }) : text;
  },
  async tell(fact, opts) { log('kin tell', fact, `--key ${opts.key} --ttl ${opts.ttl}`); },
};

async function run(event) {
  log('run', event);
  const r = await runProgram({ event, kin, log: (m) => log('stderr', m) });
  log(r.ok ? 'kin end' : 'kin end --failed', r.message);
  return r;
}

// ---------------------------------------------------------------- time
const ISO = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
function shiftTimes(value, ms) {
  if (typeof value === 'string') return ISO.test(value) ? new Date(Date.parse(value) - ms).toISOString() : value;
  if (Array.isArray(value)) return value.map((v) => shiftTimes(v, ms));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shiftTimes(v, ms)]));
  return value;
}
/** As if `hours` had gone by: every time in status.json moves back, then one 15-minute start runs. */
async function pass(hours) {
  const body = state.files.get('status.json');
  if (body) { state.files.set('status.json', JSON.stringify(shiftTimes(JSON.parse(body), hours * 3600e3))); persist(); }
  state.shiftMs += hours * 3600e3; // the quiet chat ages with the time passed
  log('time', `${hours} h passed`);
  return run({ trigger: 'schedule' });
}

// ---------------------------------------------------------------- scenes
function loadScene(id) {
  const scene = SCENES.find((s) => s.id === id) || SCENES[0];
  const { status, settings } = scene.build(Date.now(), tz());
  state.scene = scene.id;
  state.kins = scene.kins;
  state.files = new Map([['status.json', JSON.stringify(status)], ['settings.json', JSON.stringify(settings)]]);
  persist();
  $('scene').value = scene.id;
  log('scene', scene.title);
  frame.contentWindow.location.reload();
}

// ---------------------------------------------------------------- the page side of the screen protocol
const reply = (m) => frame.contentWindow.postMessage(m, '*');
window.addEventListener('message', async (e) => {
  if (e.source !== frame.contentWindow) return;
  const m = e.data;
  if (!m || typeof m.kin !== 'string') return;
  if (m.kin === 'kins') reply({ kin: 'kins', ok: true, kins: state.kins });
  else if (m.kin === 'files.read') reply({ kin: 'files.read', path: m.path, body: state.files.has(m.path) ? state.files.get(m.path) : null });
  else if (m.kin === 'files.write') { state.files.set(m.path, m.body); persist(); log('screen files.write', m.path); reply({ kin: 'files.write', path: m.path, ok: true }); }
  else if (m.kin === 'action') {
    log('screen action', m.name, m.input);
    if ($('kindroid').value === 'silent') { log('kindroid', 'does not answer'); return; }
    await new Promise((r) => setTimeout(r, state.actionDelayMs));
    const r = await run({ trigger: 'action', action: m.name, input: m.input });
    reply({ kin: 'action', name: m.name, ok: r.ok, summary: r.message });
  }
});

// ---------------------------------------------------------------- controls
$('scene').append(...SCENES.map((s) => Object.assign(document.createElement('option'), { value: s.id, textContent: s.title })));
$('scene').value = state.scene;
$('load').addEventListener('click', () => loadScene($('scene').value));
$('reload').addEventListener('click', () => frame.contentWindow.location.reload());
$('tick').addEventListener('click', () => run({ trigger: 'schedule' }));
for (const b of document.querySelectorAll('[data-pass]')) b.addEventListener('click', () => pass(Number(b.dataset.pass)));
$('a-bootstrap').value = ANSWERS.bootstrap;
$('a-again').value = ANSWERS.again;
$('a-mood').value = ANSWERS.mood;
if (!state.files.size) loadScene(state.scene);

// ---------------------------------------------------------------- for browser checks
window.dev = {
  state,
  scene: loadScene,
  files: () => Object.fromEntries(state.files),
  status: () => JSON.parse(state.files.get('status.json') || '{"kins":{}}'),
  answers({ bootstrap, again, mood } = {}) {
    if (bootstrap !== undefined) $('a-bootstrap').value = bootstrap;
    if (again !== undefined) $('a-again').value = again;
    if (mood !== undefined) $('a-mood').value = mood;
  },
  kindroid(mode) { $('kindroid').value = mode; },
  chat(mode) { $('chat').value = mode; },
  tick: () => run({ trigger: 'schedule' }),
  pass,
  asks: () => state.calls.filter((c) => c[0] === 'kin ask').map((c) => c[1]),
  tells: () => state.calls.filter((c) => c[0] === 'kin tell').map((c) => c[1]),
  reloadScreen() { frame.contentWindow.location.reload(); },
};
