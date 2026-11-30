// The real entry, run as Kindroid runs it: `node main.js` with the trigger on stdin and a `kin` command on the side
// (a stand-in that records every call). Covers what unit tests cannot: stdin, UTF-8 output, exit codes, kin end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOOTSTRAP_JSON, MOOD } from './support/fake-kindroid.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const fakeKin = fileURLToPath(new URL('./support/fake-kin-cli.mjs', import.meta.url));
const MOOD_CURLY = MOOD.replace('cancelled our lunch', 'cancelled our lunch, she’s');

function run(event, { options = {}, settings = { kinId: 'k1', tz: 'America/Sao_Paulo', tellBody: true }, stdin } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kinstate-run-'));
  mkdirSync(join(dir, 'files'));
  if (settings) writeFileSync(join(dir, 'files', 'settings.json'), JSON.stringify(settings));
  writeFileSync(join(dir, 'options.json'), JSON.stringify({ bootstrap: BOOTSTRAP_JSON, mood: MOOD_CURLY, ...options }));
  const exec = (ev, input) => spawnSync(process.execPath, ['main.js'], { cwd: root, input: input ?? JSON.stringify(ev), encoding: 'utf8', env: { ...process.env, KIN_BIN: fakeKin, FAKE_DIR: dir }, timeout: 20000 });
  const r = exec(event, stdin);
  const calls = () => (existsSync(join(dir, 'calls.jsonl')) ? readFileSync(join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const status = () => (existsSync(join(dir, 'files', 'status.json')) ? JSON.parse(readFileSync(join(dir, 'files', 'status.json'), 'utf8')) : null);
  return { code: r.status, stderr: r.stderr, calls, status, ends: () => calls().filter((c) => c[0] === 'end'), again: (ev) => exec(ev) };
}

const action = (op) => ({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op } });

test('the screen’s Ask, then Start tracking, through the real main.js: kin end once each, the answers read whole', () => {
  const r = run(action('start'));
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.ends(), [['end', 'All 10 answers read.']]);
  const ask = r.calls().find((c) => c[0] === 'ask');
  assert.deepEqual(ask.slice(0, 3), ['ask', '--kin', 'k1']);
  assert.equal(r.status().kins.k1.phase, 'bootstrap');
  const t = r.again(action('track'));
  assert.equal(t.status, 0, t.stderr);
  const e = r.status().kins.k1;
  assert.equal(e.phase, 'tracking');
  assert.equal(e.mood.cause, 'my sister cancelled our lunch, she’s again', 'split inside a UTF-8 character, still read whole');
  const tell = r.calls().find((c) => c[0] === 'tell');
  assert.deepEqual(tell.slice(0, 7), ['tell', '--kin', 'k1', '--key', 'body', '--ttl', '3']);
  assert.match(tell[7], /^\[body, \d{1,2}:\d{2} [AP]M\] Hygiene: needs a shower \(31, last showered \d+ h ago\)$/);
  assert.deepEqual(r.ends()[1], ['end', 'Status updated.']);
  assert.match(t.stderr, /\[kinstate\] kin ask: \d+ characters in \d+ ms/, 'diagnostics on stderr');
  assert.doesNotMatch(t.stderr + JSON.stringify(r.ends()), /sister|irritated|pasta/, 'never the Kin’s words in the logs or kin end');
});

test('Kindroid down: the run fails cleanly with kin end --failed, and nothing private leaks', () => {
  const r = run(action('start'), { options: { askFails: 'Kindroid is under scheduled maintenance Authorization: Bearer CANARY_TEST_ONLY' } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.ends(), [['end', '--failed', 'Kindroid is under maintenance. KinState tries again at the next check.']]);
  assert.doesNotMatch(JSON.stringify([r.status(), r.ends(), r.stderr]), /CANARY_TEST_ONLY|Bearer/);
});

test('stdin that is not a trigger still ends with kin end --failed, and nothing is asked', () => {
  for (const stdin of ['not json', '3', 'null', '["schedule"]', `{"trigger":"schedule","pad":"${'x'.repeat(1100000)}"}`]) {
    const r = run(null, { stdin });
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.ends().length, 1, stdin.slice(0, 20));
    assert.equal(r.ends()[0][1], '--failed');
    assert.ok(!r.calls().some((c) => c[0] === 'ask'));
  }
});

test('kin end failing: exit code 1 and only a safe diagnostic on stderr', () => {
  const r = run({ trigger: 'schedule' }, { options: { endFails: 'Authorization: Bearer CANARY_TEST_ONLY' } });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /kin end failed: service request failed/);
  assert.doesNotMatch(r.stderr, /CANARY_TEST_ONLY|Authorization|node:internal/);
});
