# KinState: rules for any Claude session

KinState is one app, a Kindroid Workshop program, built on the structure of Clotheskin
(https://github.com/Varg67/Clotheskin). Read this before changing anything.

## Where the truth is

- **The design** is `docs/especificacao-weak.md` (Portuguese): the needs, their rates and bands, the templates asked
  to the Kin, the autonomy engine, and what is still open. Change the code and that document together.
- **The UI** follows the canvas "Status Bar — UI da versão weak" and the visual of Clotheskin: theme tokens in
  `screen/theme.css`, components in `screen/styles.css`.
- The version is `APP_VERSION` in `src/core/constants.js`, equal to `version` in `package.json`.

## What exists today

- **The screen** (`src/screen/`, built into `screen/app.js`): Status, need detail, while you were away, the Kin's
  profile and the first activation. It reads `status.json` and writes `settings.json`.
- **The run** (`main.js`, `run/program.js`, `src/core/`): the first activation (`op: start`, `op: track`), the engine
  every 15 minutes and on Update status (`op: read`), the scene read (Template 2 through `kin ask`: mood, contact,
  the last turn's fingerprint) on its own cadence (`src/core/scene.js`), and the notes to the Kin (`kin tell`).
  The dev harness (`npm start`) runs this same program in the browser with a stand-in Kin.
- **Not yet:** health, cycle and relationship events read from the chat (Phase 4c: the Phase 3 hooks exist but the
  run doesn't call them), the day while away.

## Installing in Kindroid: only one way

As in Clotheskin: the Workshop agent opens each file from GitHub's raw address **pinned to a commit**, step by step.
`COMO-INSTALAR.md` has the messages; `npm run install-prompt` prints them for the pushed commit. The file list is
computed from the imports. Always send all of them together.

## Before delivering

```bash
npm run build   # regenerates screen/app.js, kin.json and COMO-INSTALAR.md
npm run check   # tests, and the generated files up to date
npm start       # the dev harness: http://localhost:5173
```

## Invariants

- **Generated files are never edited by hand:** `screen/app.js`, `kin.json`, `COMO-INSTALAR.md`. Change `src/` or
  `scripts/` and run `npm run build`.
- No runtime dependencies in the root `package.json`.
- Only `main.js` and `run/kin.js` import from Node: `run/program.js` and `src/core/` run in the browser too (the
  harness). `src/screen/` only through the bundler's rules (named imports and exports, Safari 14.1, no browser
  storage, no innerHTML except the built-in icons).
- **What leaves the run** (`kin end`, logs, `status.json` errors) is in fixed words: never the Kin's words, its mood or
  its body, and never Kindroid's own error text (`src/core/errors.js`).
- One writer per file: the screen writes `settings.json`, the run writes `status.json`. Stored fields are normalized
  on read (`src/core/state.js`). The run checks the status envelope before normalization and refuses to save over
  an unreadable file or a file that disappeared mid-run.
- **The rule of what the app tells the Kin** (spec, section 1): only what depends on time passed or on things that
  happened off screen, and is a fact about the body or the world. The Kin's mood is read and shown to the person,
  never told back to the Kin.
- Language: code, comments and `README.md` in English; documents for the person (`docs/`, `COMO-INSTALAR.md`) in
  Portuguese; prompts to the Kin and to the Workshop agent in English; the screen's text in English.
