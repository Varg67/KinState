import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyNote, cycleNote, toldFact, INITIATIVE_CUE } from '../src/core/notes.js';
import { readMood } from '../src/core/mood.js';

const TZ = 'America/Sao_Paulo';
const NOW = new Date('2026-11-29T00:05:00Z'); // 9:05 PM there
const need = (value, extra = {}) => ({ value, rate: 10, factors: [], next: null, recent: [], told: null, updatesToday: 0, updatesMax: 12, lastChargedRank: 0, ...extra });
const told = (text, at = '2026-11-28T23:00:00Z') => ({ text, at });
const minutesBefore = (m) => new Date(NOW.getTime() - m * 60000).toISOString();

test('band changes sort pressing items strong -> moderate -> mild and Maslow hides mild secondaries when a primary is strong', () => {
  const needs = {
    hunger: need(34),
    thirst: need(38, { told: told('Thirsty'), lastChargedRank: 1 }),
    bladder: need(12, { told: told('Needs to go badly'), lastChargedRank: 2 }),
    desire: need(45), // mild secondary -> suppressed while bladder is strong (12)
  };
  const note = bodyNote({ needs, note: null, bladderToldAt: minutesBefore(60), now: NOW, tz: TZ });
  assert.equal(note.text, `[body, 9:05 PM] Bladder: at the limit · Hunger: hungry · Thirst: thirsty · ${INITIATIVE_CUE}`);
  assert.deepEqual(note.causes, ['hunger', 'bladder']);
  assert.deepEqual(note.changed, ['hunger', 'bladder']);
});

test('without strong primary, secondary mild needs are included and ordered after moderate needs', () => {
  const needs = {
    hunger: need(34),
    bladder: need(22, { told: told('Fine') }),
    desire: need(45),
  };
  const note = bodyNote({ needs, note: null, bladderToldAt: minutesBefore(60), now: NOW, tz: TZ });
  assert.equal(note.text, `[body, 9:05 PM] Bladder: needs to go badly · Hunger: hungry · Desire: a bit high · ${INITIATIVE_CUE}`);
  assert.deepEqual(note.causes, ['hunger', 'bladder', 'desire']);
});

test('nothing new: no note, until the last one is 30 minutes from running out', () => {
  const needs = { hunger: need(34, { told: told('Hungry'), lastChargedRank: 1 }) };
  assert.equal(bodyNote({ needs, note: { text: 'x', at: minutesBefore(60) }, bladderToldAt: null, now: NOW, tz: TZ }), null);
  const renewed = bodyNote({ needs, note: { text: 'x', at: minutesBefore(150) }, bladderToldAt: null, now: NOW, tz: TZ });
  assert.equal(renewed.text, '[body, 9:05 PM] Hunger: hungry');
  assert.deepEqual(renewed.causes, []);
});

test('the daily cap, and the bladder: silent above 30, and frozen during its 30-minute grace window', () => {
  assert.equal(toldFact('bladder', 35), 'Fine');
  assert.equal(toldFact('bladder', 25), 'Needs to go badly');
  assert.equal(bodyNote({ needs: { hunger: need(34, { updatesToday: 12 }) }, note: null, bladderToldAt: null, now: NOW, tz: TZ }), null);
  assert.equal(bodyNote({ needs: { bladder: need(40) }, note: null, bladderToldAt: null, now: NOW, tz: TZ }), null);
  const soon = { bladder: need(12, { told: told('Needs to go badly'), lastChargedRank: 2 }) };
  assert.equal(bodyNote({ needs: soon, note: null, bladderToldAt: minutesBefore(10), now: NOW, tz: TZ }), null);
  assert.deepEqual(bodyNote({ needs: soon, note: null, bladderToldAt: minutesBefore(31), now: NOW, tz: TZ }).causes, ['bladder']);
});

test('back to fine after a note: the Kin hears that nothing is pressing, even if updatesToday reached updatesMax', () => {
  const needs = { hunger: need(80, { told: told('Hungry'), updatesToday: 12, updatesMax: 12, lastChargedRank: 1 }), thirst: need(70) };
  const note = bodyNote({ needs, note: { text: 'x', at: minutesBefore(60) }, bladderToldAt: null, now: NOW, tz: TZ });
  // Phase 2: return to Fine revokes [body] via --ttl 0 rather than sending "Nothing pressing".
  assert.equal(note.text, '');
  assert.equal(note.revoke, true);
  assert.equal(note.ttl, 0);
  assert.deepEqual(note.changed, ['hunger']);
  assert.deepEqual(note.causes, [], 'recovery to FINE costs 0 updates');
  assert.equal(bodyNote({ needs: { hunger: need(80) }, note: null, bladderToldAt: null, now: NOW, tz: TZ }), null);
});

test('the cycle: a note when its words change, renewed 30 min before the 6 h ttl, nothing out of a phase', () => {
  const pms = { phase: 'pms', day: 25, length: 28, late: 0 };
  assert.deepEqual(cycleNote({ cycle: pms, note: null, now: NOW }), { text: '[cycle] Period due in a few days.', key: '[cycle] Period due in a few days.', changed: true });
  assert.equal(cycleNote({ cycle: pms, note: { key: '[cycle] Period due in a few days.', at: minutesBefore(300) }, now: NOW }), null);
  assert.deepEqual(cycleNote({ cycle: pms, note: { key: '[cycle] Period due in a few days.', at: minutesBefore(6 * 60 - 20) }, now: NOW }).changed, false);
  assert.equal(cycleNote({ cycle: { phase: 'none', day: 8, length: 28 }, note: null, now: NOW }), null);
  assert.equal(cycleNote({ cycle: { phase: 'none', day: 8, length: 28 }, note: { key: 'x', at: minutesBefore(60) }, now: NOW }), null, 'no tombstone');
  assert.equal(cycleNote({ cycle: null, note: null, now: NOW }), null);
});

test('the mood is read from one line of JSON, with narration around it, and turned to the nearest of the list', () => {
  assert.deepEqual(readMood('{"mood":"irritated","intensity":6,"about":"someone else","cause":"my sister cancelled our lunch again"}'),
    { ok: true, mood: { mood: 'irritated', intensity: 6, about: 'someone else', cause: 'my sister cancelled our lunch again' }, contact: null });
  assert.equal(readMood('*sighs* Fine. {"mood":"Annoyed","intensity":14,"about":"me","cause":"rain"}').mood.mood, 'irritated');
  assert.equal(readMood('{"mood":"Annoyed","intensity":14,"about":"me","cause":"rain"}').mood.intensity, 10);
  assert.equal(readMood('{"mood":"annoyed","about":"me"}').mood.about, 'myself');
  assert.deepEqual(readMood('{"mood":"fine","intensity":7}').mood, { mood: 'fine', intensity: 1, about: 'nothing in particular', cause: '' });
});

test('a mood that cannot be used: roleplay, a mood off the list, the example copied', () => {
  assert.equal(readMood('*She smiles warmly at you.* "I am doing great!"').ok, false);
  assert.equal(readMood('{"mood":"sleepy-ish","intensity":3}').ok, false);
  const copy = readMood('{"mood":"focused","intensity":4,"about":"a situation","cause":"finishing a painting before the deadline"}');
  assert.deepEqual(copy, { ok: false, error: 'The answer copied the example.' });
});
