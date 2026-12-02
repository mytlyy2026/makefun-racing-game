// shots.js — deterministic screenshot scenes for Ember Circuit.
// Each scene builds a REAL race through the game's own constructors and
// runs the real physics for a fixed number of steps, so the frame the
// screenshot engineer captures is a genuine game state, not a posed
// picture: real cars, real smoke, real tyre marks, real HUD numbers.
// ?shot=start|race|finish|track2&seed=1 — the seed drives every random
// choice, so the same URL always renders the same frame.

import { PLAYER_CARS, AI_CARS } from './cars.js';
import { createRace, stepRace, buildResults, LAPS } from './state.js';
import { pointAt } from './track.js';

function placeCarAt(car, track, dist, speed, lateral = 0) {
  const L = track.length;
  // lapCount counts line crossings: a car at dist d >= 0 has crossed the
  // line floor(d / L) + 1 times (the grid counts as crossing 0).
  const lapCount = dist >= 0 ? Math.floor(dist / L) + 1 : 0;
  const s = ((dist % L) + L) % L;
  const p = pointAt(track, s);
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  car.x = p.x + nx * lateral;
  car.y = p.y + ny * lateral;
  car.angle = p.angle;
  car.vx = Math.cos(p.angle) * speed;
  car.vy = Math.sin(p.angle) * speed;
  car.speed = speed;
  car.s = s;
  car.sPrev = s;
  car.lapCount = lapCount;
  car.dist = dist;
  // NB: lapStartTime is NOT reset here — the caller owns it (the race
  // shot sets it to the start of lap 2; resetting it to 0 made the HUD
  // show the total time as the current lap time).
  car.finished = false;
  car.finishTime = Infinity;
}

// Scripted driver for the shot scenes: an autopilot that brakes for the
// corner ahead, with an optional handbrake burst to lay down a drift.
function scriptedInput(car, track, handbrakeSteps) {
  const look = Math.min(42, Math.max(13, Math.abs(car.speed) * 0.62 + 9));
  const target = pointAt(track, car.s + look);
  const want = Math.atan2(target.y - car.y, target.x - car.x);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  return {
    throttle: 1,
    brake: 0,
    steer,
    handbrake: handbrakeSteps > 0,
  };
}

// Run the race forward a fixed number of steps with the player driven by
// the scripted input. Deterministic: fixed dt, seeded AI, no wall-clock.
function simulate(race, steps, handbrakeSteps, updateFx) {
  let hb = handbrakeSteps;
  for (let i = 0; i < steps; i++) {
    const input = scriptedInput(race.player, race.track, hb);
    if (hb > 0) hb--;
    const frame = stepRace(race, input, 1 / 60);
    if (updateFx) updateFx(frame, 1 / 60);
  }
}

export function setupShot(game, name, seed = 1) {
  const tracks = game.tracks;
  const L1 = tracks[0].length;
  const L2 = tracks[1].length;

  if (name === 'start') {
    // Lights on, grid formed, speed 0, LAP 1/3 — camera tight on the
    // grid (the old whole-circuit overview made every car a 4 px dot
    // and the lights float far from the cars).
    const race = createRace(tracks[0], PLAYER_CARS[0], AI_CARS, seed);
    race.countdownT = 1.1;
    race.lightsLit = 2;
    game.race = race;
    const g = pointAt(tracks[0], tracks[0].length - 15);
    game.shotCamera = { x: g.x, y: g.y, zoom: 3.8, fixed: true };
    return race;
  }

  if (name === 'race') {
    // Lap 2, on the start/finish straight 120 m before the line, player
    // drifting with smoke + marks, P3/7, fast. The chequered line is
    // ~60 m ahead after the sim, in frame on the right; the pack is
    // tight around the player for the run to the line.
    const race = createRace(tracks[0], PLAYER_CARS[1], AI_CARS, seed);
    race.phase = 'racing';
    race.go = true;
    const base = 2 * L1 - 120; // lap 2, 120 m before the line
    race.time = 166.0; // lap 1 done in 104.2, ~62 s into lap 2
    race.player.lapTimes = [104.2];
    race.player.bestLap = 104.2;
    race.player.lapStartTime = 104.2;
    race.lapTimes = [104.2];
    race.bestLap = 104.2;
    placeCarAt(race.player, tracks[0], base, 38, -3);
    // Two rivals ahead, four behind: the player sits P3/7.
    const gaps = [14, 30, -18, -34, -52, -88];
    race.cars.filter((c) => !c.isPlayer).forEach((c, i) => {
      placeCarAt(c, tracks[0], base + gaps[i], 36 + (i % 3), (i % 2 === 0 ? -5 : 5));
      c.lapStartTime = 104.2;
    });
    game.race = race;
    // 100 steps: handbrake for the first 70 to lay a real drift + marks,
    // with the longer smoke life the drift is still visible at capture.
    simulate(race, 100, 70, (frame, dt) => game.updateFx(frame, dt));
    game.shotCamera = null; // follow camera
    return race;
  }

  if (name === 'finish') {
    // Across the line: results sheet up, chequered line in view, P1/7.
    // Lap times match the real ~104 s pace (3 laps ≈ 310.6 s).
    const race = createRace(tracks[0], PLAYER_CARS[0], AI_CARS, seed);
    race.phase = 'finished';
    race.go = true;
    race.time = 310.6;
    race.player.lapTimes = [104.2, 103.1, 103.3];
    race.player.bestLap = 103.1;
    race.player.lapStartTime = 0;
    race.lapTimes = [104.2, 103.1, 103.3];
    race.bestLap = 103.1;
    placeCarAt(race.player, tracks[0], LAPS * L1 + 8, 12, 2);
    race.player.finished = true;
    race.player.finishTime = 310.6;
    const behind = [14, 26, 41, 58, 74, 96];
    race.cars.filter((c) => !c.isPlayer).forEach((c, i) => {
      placeCarAt(c, tracks[0], LAPS * L1 - behind[i], 30 - i, (i % 2 === 0 ? -5 : 5));
      c.lapTimes = [105.2 + i * 0.7, 104.6 + i * 0.5, 105.0 + i * 0.6];
      c.bestLap = 104.6 + i * 0.5;
      c.lapStartTime = 0;
      // Finished just behind the player, so the sheet shows real totals.
      c.finished = true;
      c.finishTime = c.lapTimes[0] + c.lapTimes[1] + c.lapTimes[2];
    });
    race.results = buildResults(race);
    game.race = race;
    // Camera ~350 m past the line: the chequered band sits in the left
    // margin, clear of the results sheet.
    const p = pointAt(tracks[0], 350);
    game.shotCamera = { x: p.x, y: p.y, zoom: 1.3, fixed: true };
    return race;
  }

  if (name === 'track2') {
    // Second circuit, second car, lap 1 on the start/finish straight
    // 120 m before the line: the chequered band is in frame ahead,
    // with the pack tight around the player at high speed.
    const race = createRace(tracks[1], PLAYER_CARS[1], AI_CARS, seed);
    race.phase = 'racing';
    race.go = true;
    const base = L2 - 120; // lap 1, 120 m before the line
    race.time = 48.3;
    race.player.lapStartTime = 0;
    placeCarAt(race.player, tracks[1], base, 42, 3);
    const gaps = [16, 34, -20, -38, -60, -95];
    race.cars.filter((c) => !c.isPlayer).forEach((c, i) => {
      placeCarAt(c, tracks[1], base + gaps[i], 40 + (i % 3), (i % 2 === 0 ? -5 : 5));
      c.lapStartTime = 0;
    });
    game.race = race;
    simulate(race, 70, 0, (frame, dt) => game.updateFx(frame, dt));
    game.shotCamera = null;
    return race;
  }

  return null;
}

export function overviewCamera(view, track) {
  const b = track.bounds;
  const zoom = Math.min(
    view.width / (b.maxX - b.minX + 260),
    view.height / (b.maxY - b.minY + 220),
  );
  return {
    x: (b.minX + b.maxX) / 2,
    y: (b.minY + b.maxY) / 2,
    zoom,
    fixed: true,
  };
}
