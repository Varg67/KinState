// A fake of what a run sees inside Kindroid: the program's folder, the attached Kins, a Kin that answers each kind of
// question from a script, kin tell, and a clock. Used by the program tests; the dev harness has its own in the browser.
import { promptKind } from '../../src/core/prompts.js';

export const LINES = [
  'Last food eaten: pasta with chicken | Hours ago: 3 | Portion: normal',
  'Last drink: iced coffee | Hours ago: 1 | Amount consumed: glass | Type: caffeinated',
  'Main sleep: 6 h | Main sleep ended: 4 h ago | Sleep quality: okay | Naps since: 0 h total',
  'Last bathroom: 1.5 hours ago',
  'Last shower: 26 hours ago | Since then: ordinary activity',
  'Last social interaction with someone other than the user: 5 hours ago | Time spent: long',
  'Current sexual desire: low',
].join('\n');
export const MOOD = '{"mood":"irritated","intensity":6,"about":"someone else","cause":"my sister cancelled our lunch again"}';

export function fakeKindroid({ kins = [{ id: 'k1', name: 'Bianca' }], settings = {}, profile = {}, now = '2026-11-29T00:10:00Z' } = {}) {
  const files = new Map();
  files.set('settings.json', JSON.stringify({ kinId: 'k1', tz: 'America/Sao_Paulo', tellBody: true, profiles: { k1: profile }, ...settings }));
  const calls = [];
  const answers = { bootstrap: [LINES], again: ['Current sexual desire: low'], mood: [MOOD] };
  let clock = new Date(now);
  const kin = {
    async get(path) {
      calls.push(['get', path]);
      if (fake.unreadable === path) throw new Error(`kin files get ${path} failed: 500 internal error`);
      return files.has(path) ? files.get(path) : null;
    },
    async put(path, text) {
      calls.push(['put', path]);
      if (fake.unwritable === path) throw new Error('kin files put failed: 503 busy');
      files.set(path, text);
    },
    async kins() { calls.push(['kins']); if (fake.kinsFail) throw new Error('kin kins failed: 502'); return fake.kins; },
    async ask(prompt, { kin: id } = {}) {
      const kind = promptKind(prompt);
      calls.push(['ask', kind, id, prompt]);
      const list = answers[kind];
      const a = list.length > 1 ? list.shift() : list[0];
      if (a === undefined) throw new Error(`no ${kind} answer scripted`);
      if (a instanceof Error) throw a;
      return typeof a === 'function' ? a(prompt) : a;
    },
    async tell(fact, opts) { calls.push(['tell', fact, opts]); if (fake.tellFails) throw new Error('kin tell failed: busy'); },
  };
  const fake = {
    kin, files, calls, answers, kins,
    unreadable: null,
    unwritable: null,
    kinsFail: false,
    tellFails: false,
    clock: () => clock,
    at: (iso) => { clock = new Date(iso); },
    advance: (minutes) => { clock = new Date(clock.getTime() + minutes * 60000); },
    settings: (patch) => files.set('settings.json', JSON.stringify({ ...JSON.parse(files.get('settings.json')), ...patch })),
    status: () => JSON.parse(files.get('status.json') || '{"kins":{}}'),
    entry: (id = 'k1') => fake.status().kins[id],
    asks: () => calls.filter((c) => c[0] === 'ask').map((c) => c[1]),
    tells: () => calls.filter((c) => c[0] === 'tell'),
    puts: () => calls.filter((c) => c[0] === 'put').length,
  };
  return fake;
}
