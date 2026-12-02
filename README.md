# makefun-racing-game

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/mytlyy2026/makefun-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/mytlyy2026/makefun-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

**Ember Circuit** — an original 2D top-down racer in plain static files. Pick one of three hand-built cars (the nimble Ember Dart wedge, the balanced Sunset GT, the long-nose Iron Comet with the highest top speed) and one of two spline-defined circuits — Sunset Hairpin, a tight 180° hairpin plus a flowing S, and Ember Ridge, fast sweepers and the longest straight on the calendar with lower grip — then race 3 laps against six AI rivals who brake for the same red braking zones you do and run a rubber band that keeps the pack biting all race. Brake early into the hairpin, carry speed out, and drift the handbrake through the fast stuff: drifting lays tyre marks and smoke, clipping the wall throws sparks, and the speed readout grows and warms from white to amber to red as the speed lines close in. The HUD never leaves the screen — LAP and P1/7 with live gaps top-left, a big km/h readout with current and best lap top-right, total time bottom-left, a live minimap bottom-right — and crossing the chequered line opens the results sheet with your final position, total time, best lap and the full classification. Fully synthesized WebAudio engine, skid and collision sounds (no audio files); start lights count the grid down before every race.

## Run it

```sh
node serve.ts          # serves game/ at http://localhost:8080 — or just open game/index.html in desktop Chrome
# hand the entry in the way the grader does:
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

**Controls:** ↑↓←→ or WASD to drive (↑ accelerate, ↓ brake/reverse, ←→ steer) · Space handbrake drift · P pause · M mute · Enter to start and to restart instantly. Mouse picks a car, a circuit, and the start button. Three laps, first across the line wins; brake in the red zones, and mind the grass — it scrubs speed.

Source layout (one job per file): `game/src/track.js` circuits and geometry, `cars.js` vehicle definitions, `physics.js` driving model, `ai.js` rivals and rubber band, `render.js` circuit layer, cars and effects, `hud.js` HUD, menus and results, `audio.js` synthesized sound, `state.js` race flow and timing, `shots.js` deterministic screenshot scenes, `input.js` keyboard and mouse, `main.js` wiring and loop.

---

<sub>Entered on [make.fun](https://make.fun/?ref=zesty-walrus-57-9152&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
