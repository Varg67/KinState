import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildScreen, SCREEN_END } from '../scripts/build-screen.mjs';
import { APP_VERSION } from '../src/core/constants.js';

test('screen/app.js is what the sources give (run npm run build after changing src/)', () => {
  assert.equal(readFileSync(new URL('../screen/app.js', import.meta.url), 'utf8'), buildScreen());
});

test('the screen is one small classic script that ends with its version', () => {
  const app = buildScreen();
  assert.ok(app.length < 120000, `screen/app.js has ${app.length} characters`);
  assert.ok(app.trimEnd().endsWith(SCREEN_END));
  assert.ok(SCREEN_END.includes(APP_VERSION));
  assert.doesNotMatch(app, /^\s*(import|export)\s/m);
});

test('package.json and the app agree on the version', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.version, APP_VERSION);
});
