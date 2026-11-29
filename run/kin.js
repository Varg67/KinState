// The `kin` command inside a run (Kindroid guide: "Inside a run the kin command is already there"). This is the only
// file that knows how it is called; run/program.js gets these functions and never spawns anything itself, so the
// same program also runs in the dev harness and the tests with a stand-in Kin. Ported from Clotheskin's run/kin.js.
//
// What Clotheskin learned from the guide and from published programs (Aurora Alert, Bunny & Fox BBS, Kin Bank):
//  - output is read as UTF-8 text in one piece (execFile with encoding), so a character is never split between chunks;
//  - stdin is closed at once, so a subcommand never waits for input; `files put` gets the body there;
//  - a missing file is "kin: 404 ..." on stderr; anything else that fails is an error, and the caller must then not
//    write over the file it could not read;
//  - failures expose a fixed category only: stderr and the command's arguments can hold private data.
import { execFile } from 'node:child_process';
import { serviceProblem } from '../src/core/errors.js';
import { oneLine } from '../src/core/state.js';

// kin end takes up to 4,000 characters. KinState's line is a short status: never the mood, never the body.
const END_LIMIT = 500;

class KinError extends Error {
  constructor(message, missingFile) {
    super(message);
    this.missingFile = missingFile;
  }
}

// Only kin's own "404" means "no such file": "storage node not found" is a failure, and reading it as "empty" would
// write over the real file.
const NOT_FOUND = /^kin:\s*404\b/im;

/**
 * The kin command as functions. `bin` is `kin` inside a run; KIN_BIN=/path/kin.mjs runs the downloadable kin.mjs with
 * node (with KIN_MOCK set, as the guide describes, every call is recorded and answered without touching anything).
 */
export function createKin({ bin = process.env.KIN_BIN || 'kin', defaultTimeoutMs = 30000 } = {}) {
  const viaNode = bin.endsWith('.mjs') || bin.endsWith('.js');

  /**
   * @param {string[]} args
   * @param {{ timeoutMs?: number, input?: string|null }} [options] input: what kin reads on stdin
   * @returns {Promise<string>}
   */
  function call(args, { timeoutMs = defaultTimeoutMs, input = null } = {}) {
    const cmd = viaNode ? process.execPath : bin;
    const argv = viaNode ? [bin, ...args] : args;
    return new Promise((resolve, reject) => {
      const child = execFile(cmd, argv, { encoding: 'utf8', timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
        if (!err) { resolve(stdout); return; }
        const missingFile = typeof err.code === 'number' && args[0] === 'files' && args[1] === 'get' && NOT_FOUND.test(stderr);
        const reason = err.code === 'ENOENT' ? 'the kin command was not found' : serviceProblem(err.killed ? 'timeout' : stderr);
        reject(new KinError(reason, missingFile));
      });
      child.stdin?.on('error', () => {}); // kin may exit before reading stdin
      child.stdin?.end(input == null ? undefined : input);
    });
  }

  return {
    /** Asks the Kin (grant kin:read; with chat:read:<days> it sees its recent chat). The question is not in the chat. */
    ask(prompt, { kin, timeoutMs = 90000 } = {}) {
      return call(['ask', ...(kin ? ['--kin', kin] : []), prompt], { timeoutMs });
    },
    /**
     * Tells the Kin a plain fact: a note with a key and a ttl in hours. Whether a newer note of the same key replaces
     * the last one is not confirmed yet (spec, section 12.1), so every note KinState sends is complete on its own.
     */
    async tell(fact, { kin, key, ttl, timeoutMs } = {}) {
      const args = ['tell', ...(kin ? ['--kin', kin] : []), ...(key ? ['--key', key] : []), ...(ttl ? ['--ttl', String(ttl)] : []), fact];
      await call(args, timeoutMs ? { timeoutMs } : {});
    },
    /** A file of the program's folder as text, or null when it does not exist yet. Any other failure throws. */
    async get(path) {
      try {
        const body = await call(['files', 'get', path]);
        return body === '' ? null : body;
      } catch (e) {
        if (e instanceof KinError && e.missingFile) return null;
        throw e;
      }
    },
    /** Saves text as a file of the program's folder: `kin files put <path>` with the body on stdin. */
    async put(path, text) {
      await call(['files', 'put', path], { input: String(text) });
    },
    /** The Kins attached to the program: [{ id, name }] (kin kins prints one per line: id, a tab, the name). */
    async kins() {
      const out = await call(['kins']);
      return out.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
        const [id, ...name] = l.split(/\t|\s+/);
        return { id, name: name.join(' ').trim() || id };
      });
    },
    /** Ends the run: the one line the screen gets back. */
    async end(message, { failed = false } = {}) {
      let line = oneLine(message, END_LIMIT);
      if (line.startsWith('-')) line = oneLine(`KinState: ${line}`, END_LIMIT); // never read as an option
      await call(['end', ...(failed ? ['--failed'] : []), line], { timeoutMs: 15000 });
    },
  };
}
