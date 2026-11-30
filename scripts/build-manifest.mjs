// Generates kin.json, the only file Kindroid reads to know the program (Workshop guide: "What a program is").
//   node scripts/build-manifest.mjs          writes kin.json
//   node scripts/build-manifest.mjs --check  fails if kin.json is not what this gives (npm run build:check, a test)
import { isMainModule, writeOrCheck } from './lib/generated.mjs';
import { APP_NAME, ACTION, OPS, CHAT_DAYS } from '../src/core/constants.js';

export function buildManifest() {
  return {
    kin: 1,
    name: APP_NAME,
    purpose: 'Follows your Kin’s body in real time: hunger, thirst, energy and seven more needs, and the cycle. Tells your Kin, as plain facts, when a need changes, and shows you the Kin’s own mood, read from the chat and never told back.',
    // Every 15 minutes on the person's clock (spec, section 4.3: fixed in the weak version). Each start works out the
    // needs of the selected Kin and reads it once (kin ask). Starts cost credits even when nothing changes.
    triggers: [{ on: 'schedule', cron: '*/15 * * * *', tz: 'user' }],
    run: { entry: 'node main.js', timeout: '2m' },
    screens: [{ slot: 'panel', entry: 'screen/index.html', title: APP_NAME }],
    // One action, so one input rule (Clotheskin saw an action's input checked against another action's).
    actions: [
      {
        name: ACTION,
        description: 'Works out the selected Kin’s needs and reads its mood now (read), asks it the first-activation question (start), or starts following it with the answers (track).',
        input: {
          type: 'object',
          properties: { kin: { type: 'string' }, op: { type: 'string', enum: OPS } },
          required: ['kin'],
        },
        by: ['user'],
      },
    ],
    grants: ['kin:read', `chat:read:${CHAT_DAYS}`],
  };
}

if (isMainModule(import.meta.url)) writeOrCheck('kin.json', `${JSON.stringify(buildManifest(), null, 2)}\n`);
