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
- **Not yet:** the run (`main.js`, `run/program.js`) that computes the needs and talks to the Kin, and the generated
  `kin.json`. Until then, the dev harness (`npm start`) plays the run with ready-made scenes.

## Before delivering

```bash
npm run build   # regenerates screen/app.js
npm run check   # tests, and screen/app.js up to date
npm start       # the dev harness: http://localhost:5173
```

## Invariants

- **Generated files are never edited by hand:** `screen/app.js`. Change `src/` and run `npm run build`.
- No runtime dependencies in the root `package.json`.
- `src/core/` never imports from Node; `src/screen/` only through the bundler's rules (named imports and exports,
  Safari 14.1, no browser storage, no innerHTML except the built-in icons).
- One writer per file: the screen writes `settings.json`, the run writes `status.json`. Both are normalized on every
  read (`src/core/state.js`), so a damaged file falls back to defaults instead of breaking anything.
- **The rule of what the app tells the Kin** (spec, section 1): only what depends on time passed or on things that
  happened off screen, and is a fact about the body or the world. The Kin's mood is read and shown to the person,
  never told back to the Kin.
- Language: code, comments and `README.md` in English; documents for the person (`docs/`) in Portuguese; prompts to
  the Kin in English; the screen's text in English.
