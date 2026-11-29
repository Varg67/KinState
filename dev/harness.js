// The dev harness: a stand-in for Kindroid around the real screen, speaking the page side of the screen protocol
// (kins, files.read, files.write, action), as in the Kindroid guide. The run is not written yet, so the action is
// played here: "read" refreshes the reading time, "start" asks the first-activation question, "track" starts tracking.
// Browser checks drive it through window.dev.
import { SCENES, trackingFrom, _parts } from '/dev/scenes.js';

const STORE = 'kinstate-dev';
const frame = document.getElementById('frame');
const $ = (id) => document.getElementById(id);
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };

const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } })();
const state = { files: new Map(Object.entries(saved.files || {})), kins: saved.kins || [], scene: saved.scene || 'rough-day', actionDelayMs: 700 };
const persist = () => localStorage.setItem(STORE, JSON.stringify({ files: Object.fromEntries(state.files), kins: state.kins, scene: state.scene }));

function log(...entry) {
  const li = document.createElement('li');
  li.textContent = entry.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('  ').slice(0, 300);
  $('log').prepend(li);
}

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

// ---------------------------------------------------------------- the action, played here until the run exists
function readStatus() { try { return JSON.parse(state.files.get('status.json') || '{}'); } catch { return {}; } }
function writeStatus(status) { state.files.set('status.json', JSON.stringify(status)); persist(); }

async function playAction(input) {
  await new Promise((r) => setTimeout(r, state.actionDelayMs));
  const mode = $('kindroid').value;
  if (mode === 'down') return null;
  const status = readStatus();
  const now = Date.now();
  const entry = status.kins && status.kins[input.kin];
  if (!entry) return { ok: false, summary: 'This Kin is not attached.' };
  if (mode === 'fail') {
    entry.error = 'Kindroid answered with an error (503). KinState tries again at the next check, in 15 minutes.';
    writeStatus(status);
    return { ok: false, summary: entry.error };
  }
  entry.error = null;
  if (input.op === 'start') {
    status.kins[input.kin] = _parts.firstActivation(now);
    writeStatus(status);
    // The line that could not be read is asked again, and comes back a few seconds later.
    setTimeout(() => { const s = readStatus(); if (s.kins[input.kin] && s.kins[input.kin].phase === 'bootstrap') { s.kins[input.kin] = _parts.firstActivation(Date.now(), { desireRead: true }); writeStatus(s); log('run', 'the Desire line was read on the second try'); } }, 4000);
  } else if (input.op === 'track') {
    status.kins[input.kin] = trackingFrom(entry, now);
    writeStatus(status);
  } else {
    entry.lastReadAt = new Date(now).toISOString();
    entry.nextCheckAt = new Date(now + 15 * 60000).toISOString();
    writeStatus(status);
  }
  return { ok: true, summary: 'Done.' };
}

// ---------------------------------------------------------------- the page side of the screen protocol
const reply = (m) => frame.contentWindow.postMessage(m, '*');
window.addEventListener('message', async (e) => {
  if (e.source !== frame.contentWindow) return;
  const m = e.data;
  if (!m || typeof m.kin !== 'string') return;
  if (m.kin === 'kins') reply({ kin: 'kins', ok: true, kins: state.kins });
  else if (m.kin === 'files.read') reply({ kin: 'files.read', path: m.path, body: state.files.has(m.path) ? state.files.get(m.path) : null });
  else if (m.kin === 'files.write') { state.files.set(m.path, m.body); persist(); log('screen files.write', m.path, m.body); reply({ kin: 'files.write', path: m.path, ok: true }); }
  else if (m.kin === 'action') {
    log('screen action', m.name, m.input);
    const r = await playAction(m.input || {});
    if (r) reply({ kin: 'action', name: m.name, ok: r.ok, summary: r.summary });
    else log('kindroid', 'did not answer');
  }
});

// ---------------------------------------------------------------- controls
$('scene').append(...SCENES.map((s) => Object.assign(document.createElement('option'), { value: s.id, textContent: s.title })));
$('scene').value = state.scene;
$('load').addEventListener('click', () => loadScene($('scene').value));
$('reload').addEventListener('click', () => frame.contentWindow.location.reload());
if (!state.files.size) loadScene(state.scene);

// ---------------------------------------------------------------- for browser checks
window.dev = {
  state,
  scene: loadScene,
  files: () => Object.fromEntries(state.files),
  kindroid(mode) { $('kindroid').value = mode; },
  reloadScreen() { frame.contentWindow.location.reload(); },
};
