// What went wrong when KinState talked to Kindroid, in fixed words only. Error text from Kindroid can hold request
// headers or the Kin's words, so it never reaches status.json, kin end or the logs as it is. From Clotheskin.

/** What went wrong in a step. TIME (the run's own time ran out) is not a failure: the step waits for the next start. */
export const ERROR = Object.freeze({ SERVER: 'server', MAINTENANCE: 'maintenance', ANSWER: 'answer', INPUT: 'input', TIME: 'time' });
/** @typedef {typeof ERROR[keyof typeof ERROR]} ErrorKind */

// Words that say Kindroid is down on purpose. A bare 502/503 is a hiccup: it is tried again, not waited out.
const MAINTENANCE = /\b(maintenance|scheduled downtime|outage)\b/i;

/**
 * 'maintenance' when a Kindroid error says so, otherwise the kind given. A Kin's own words are never checked.
 * @param {unknown} message
 * @param {ErrorKind} [kind]
 * @returns {ErrorKind}
 */
export function errorKind(message, kind = ERROR.SERVER) {
  if (kind === ERROR.ANSWER) return ERROR.ANSWER;
  return MAINTENANCE.test(String(message ?? '')) ? ERROR.MAINTENANCE : kind;
}

/** Only these fixed diagnostics may cross the service boundary. */
export function serviceProblem(error) {
  const text = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (MAINTENANCE.test(text)) return 'Kindroid is under maintenance';
  if (/\b(?:timed? ?out|timeout|ETIMEDOUT)\b/i.test(text)) return 'request timed out';
  if (/\b(?:unauthorized|forbidden|access denied|401|403)\b/i.test(text)) return 'access denied';
  if (/\b(?:429|rate limit(?:ed)?|busy)\b/i.test(text)) return 'service busy';
  if (text === 'the kin command was not found') return text;
  return 'service request failed';
}
