# KinState

A Kindroid app that keeps a Kin's body over real time: eight needs (hunger, thirst, energy, bladder, hygiene, fun,
social and desire), health and a menstrual cycle, the Kin's own life while you are away, and its mood, read from the
Kin and shown to you as a mirror, never told back to it.

Based on The Sims 4 and some of its mods, and built on the structure and look of
[Clotheskin](https://github.com/Varg67/Clotheskin).

**Status: weak (test) version, 0.1.0. The screen is done with sample data; the run that computes the needs and talks
to the Kin comes next.** The full design is in [`docs/especificacao-weak.md`](docs/especificacao-weak.md) (Portuguese).

## Try the screen

```bash
npm start          # http://localhost:5173
```

The dev harness is a stand-in for Kindroid: the real screen in a 390-point frame, and ready-made scenes for what the
run will write (a rough day, the first activation, a quiet day, no Kin attached).

## The screens

- **Status:** the eight needs as bars of ten squares, one per ten points, colored by band (fine, mild, moderate,
  strong); health and cycle; the Kin's mood, read from the Kin; Update status; what is told to the Kin.
- **Need detail:** the band scale, the next change, why it drops at its rate, the last things that refilled it, and
  what the Kin was told.
- **While you were away:** the Kin's day off screen, as a timeline.
- **Profile:** what KinState knows about the Kin (daily life, body, cycle, desire and relationships, options).
- **First activation:** the Kin's answers to the one question asked at the start, and the value each need starts at.

## Files

| File | Written by | What |
|---|---|---|
| `settings.json` | the screen | the selected Kin, the theme, whether the Kin is told about its body, each Kin's profile |
| `status.json` | the run | per Kin: the needs and what explains them, health, cycle, mood, the day off screen, the first activation |

## Development

```bash
npm run build      # screen/app.js from src/ (one classic script: older Safari, no modules)
npm run check      # tests, and screen/app.js up to date
```
