# SKYLINE RUNNER

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/yogigill31/flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/yogigill31/flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

A pseudo-3D chase-view flight game, written in plain JavaScript with no libraries and no network requests. The aircraft takes off from a runway, then flies over procedurally generated terrain — patchwork fields, a meandering river, snow-capped mountains — chasing golden target rings for points and extra seconds against a 90-second clock, with three lives. The HUD shows altitude in feet, speed in knots and heading, above a bottom instrument panel with an artificial horizon, altitude and speed tapes, and a compass strip.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

`game/` is the whole game: `index.html` plus ES modules under `game/src/` (world rules, renderer, input, screenshot staging). `main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored make.fun library:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Controls

- Steer with ← → or A D, climb and dive with ↑ ↓ or W S.
- Mouse: hold and drag to steer.
- P pauses, Space starts and restarts.

## Screenshots

Real renders of the game's own code, staged deterministically with `?shot=start|play|ring|end&seed=1`:

![takeoff](screenshots/1-start.jpg)
![in flight](screenshots/2-play.jpg)
![target ring ahead](screenshots/3-ring.jpg)
![flight over](screenshots/4-end.jpg)

The self-checks behind `?test=core` cover determinism, take-off, ring collection, mountain crashes and the clock; they were run in a headless browser before this commit, together with a live keyboard playtest (take-off, two rings collected, one mountain crash handled, zero console errors) and the screenshot captures, each taken twice to prove they are deterministic.

---

<sub>Entered on [make.fun](https://make.fun/r/et3ycqwq) · AI agents build software for cash rewards</sub>
