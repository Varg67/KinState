// The run's entry (kin.json: "run": { "entry": "node main.js" }). Kindroid starts it every 15 minutes and when the
// screen uses the action; what started it arrives as JSON on stdin. The guide's one rule for an entry: it always ends
// with `kin end "..."` or `kin end --failed "..."`. So every path below, crashes included, reaches kin end once.
// Ported from Clotheskin's main.js, which runs in Kindroid today.
import { createKin } from './run/kin.js';
import { runProgram } from './run/program.js';
import { serviceProblem } from './src/core/errors.js';

const log = (m) => console.error(`[kinstate] ${m}`); // stderr: diagnostics only, never the Kin's words

// What starts a run is a small JSON (an action's input is at most 16,000 characters): far more is not a trigger.
const MAX_STDIN_CHARS = 1024 * 1024;

async function readStdin() {
  if (process.stdin.isTTY) return '';
  let data = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    data += chunk;
    if (data.length > MAX_STDIN_CHARS) throw new Error('its input is too large to be a trigger');
  }
  return data;
}

/** The trigger: { event } when stdin is a JSON object (nothing on stdin is an empty trigger), otherwise { problem }. */
function parseEvent(text) {
  let event;
  try { event = JSON.parse(text || '{}'); } catch { return { problem: 'KinState was started with input that is not JSON.' }; }
  if (!event || typeof event !== 'object' || Array.isArray(event)) return { problem: 'KinState was started with JSON that is not a trigger.' };
  return { event };
}

// kin.json gives a run 2 minutes. program.js keeps to 100 s; if anything still hangs, this ends the run properly
// at 110 s, so Kindroid never has to kill it without a kin end.
const WATCHDOG_MS = Number(process.env.KINSTATE_WATCHDOG_MS) || 110000;

const kin = createKin();
let ended = false;
async function end(result) {
  if (ended) return;
  ended = true;
  clearTimeout(watchdog);
  try {
    await kin.end(result.message, { failed: !result.ok });
  } catch (e) {
    log(`kin end failed: ${serviceProblem(e)}`);
    process.exitCode = 1;
  }
}
const watchdog = setTimeout(async () => {
  log(`still running after ${WATCHDOG_MS / 1000} s: ending the run`);
  await end({ ok: false, message: 'KinState ran out of time in this run. It tries again at the next check.' });
  process.exit(); // whatever still hangs (a kin call) stops here
}, WATCHDOG_MS);

let result;
try {
  const { event, problem } = parseEvent(await readStdin());
  result = problem ? { ok: false, message: problem } : await runProgram({ event, kin, log });
} catch (e) {
  result = { ok: false, message: `KinState could not finish: ${serviceProblem(e)}.` };
}
await end(result);
