import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildManifest } from '../scripts/build-manifest.mjs';
import { installFiles } from '../scripts/build-install.mjs';
import { OPS } from '../src/core/constants.js';

test('kin.json is generated and up to date, and says what Kindroid needs to run KinState', () => {
  const file = JSON.parse(readFileSync(new URL('../kin.json', import.meta.url), 'utf8'));
  assert.deepEqual(file, buildManifest());
  assert.equal(file.kin, 1);
  assert.deepEqual(file.triggers, [{ on: 'schedule', cron: '*/15 * * * *', tz: 'user' }]);
  assert.deepEqual(file.run, { entry: 'node main.js', timeout: '2m' });
  assert.deepEqual(file.screens, [{ slot: 'panel', entry: 'screen/index.html', title: 'KinState' }]);
  assert.deepEqual(file.grants, ['kin:read', 'chat:read:2']);
  assert.equal(file.actions.length, 1);
  assert.deepEqual(file.actions[0].input.properties.op.enum, OPS);
  assert.deepEqual(file.actions[0].by, ['user']);
});

test('the files Kindroid gets: the manifest, the run with every module it imports, the screen and the samples', () => {
  const files = installFiles();
  for (const f of ['kin.json', 'package.json', 'main.js', 'run/kin.js', 'run/program.js', 'src/core/engine.js', 'src/core/tracker.js', 'screen/app.js', 'screen/index.html', 'sample/status.json']) {
    assert.ok(files.includes(f), f);
  }
  assert.ok(!files.some((f) => /^(tests|dev|scripts|docs)\//.test(f)), 'nothing only for development');
  for (const f of files) readFileSync(new URL(`../${f}`, import.meta.url)); // each one exists
});

test('the run never imports from Node outside main.js and run/kin.js (the harness runs it in a browser)', () => {
  for (const f of installFiles().filter((x) => x.endsWith('.js') && !['main.js', 'run/kin.js', 'screen/app.js'].includes(x))) {
    assert.doesNotMatch(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), /from 'node:/, f);
  }
});
