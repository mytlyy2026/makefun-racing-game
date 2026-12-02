// state.js — race state machine, timing and standings for Ember Circuit.
// Phases: 'menu' | 'countdown' | 'racing' | 'paused' | 'finished'.
// A race is 3 laps. Positions come from continuous distance along the lap,
// so gaps read in seconds and the field stays honest through the line.

import { createCar } from './cars.js';
import { gridPose } from './track.js';
import { stepCar, collideCars } from './physics.js';
import { createAI, aiInput } from './ai.js';

export const LAPS = 3;
export const COUNTDOWN_STEP = 0.7; // seconds between start lights

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRace(track, playerDef, aiDefs, seed = 1) {
  const rng = mulberry32(seed);
  // Grid: player starts 5th of 7 (mid-pack, something to fight for).
  const order = [aiDefs[0], aiDefs[1], aiDefs[2], aiDefs[3], playerDef, aiDefs[4], aiDefs[5]];
  const cars = order.map((def, slot) => {
    const pose = gridPose(track, slot);
    const car = createCar(def, pose.x, pose.y, pose.angle);
    car.s = pose.s;
    car.sPrev = pose.s;
    car.dist = pose.dist;
    car.slot = slot;
    car.isPlayer = def === playerDef;
    if (!car.isPlayer) car.ai = createAI(def);
    return car;
  });
  // Shuffle the AI grid order a touch by seed so the two tracks differ.
  void rng;
  const player = cars.find((c) => c.isPlayer);
  return {
    track,
    cars,
    player,
    seed,
    phase: 'countdown',
    countdownT: 0,
    lightsLit: 0,
    go: false,
    time: 0,            // race clock (runs after GO)
    paused: false,
    lapTimes: [],       // player lap times
    bestLap: Infinity,
    results: null,      // filled at the finish
    events: [],         // per-frame events for particles/sound
    finishedCount: 0,
    contacts: new Set(), // car pairs currently touching (collision memory)
  };
}

// One fixed step. `playerInput` is ignored until GO. Returns the frame's
// events: { wallCar, bump, driftCar } for effects and audio.
export function stepRace(race, playerInput, dt) {
  const frame = { wall: null, bump: false, drift: null };
  if (race.phase === 'countdown') {
    race.countdownT += dt;
    race.lightsLit = Math.min(3, Math.floor(race.countdownT / COUNTDOWN_STEP) + (race.countdownT > 0 ? 1 : 0));
    if (race.countdownT >= COUNTDOWN_STEP * 3 + 0.15) {
      race.phase = 'racing';
      race.go = true;
      for (const c of race.cars) c.lapStartTime = 0;
    }
    // Cars sit on the grid; no throttle yet.
    return frame;
  }
  if (race.phase !== 'racing') return frame;

  race.time += dt;
  const track = race.track;

  for (const car of race.cars) {
    const input = car.isPlayer
      ? playerInput
      : aiInput(car, track, race.player.dist, dt);
    const prevLap = car.lapCount;
    const ev = stepCar(car, input, dt, track);
    if (ev.wall && car.isPlayer) frame.wall = car;
    if (ev.drift && car.isPlayer) frame.drift = car;
    // Lap completed: crossing the line with dist in a new lap.
    // The first crossing is the start of lap 1, not a completed lap:
    // only record a time once a full lap has been run (prevLap >= 1).
    if (car.lapCount > prevLap) {
      const lapTime = race.time - car.lapStartTime;
      car.lapStartTime = race.time;
      if (prevLap >= 1) {
        car.lapTimes.push(lapTime);
        if (lapTime < car.bestLap) car.bestLap = lapTime;
        if (car.isPlayer) {
          race.lapTimes.push(lapTime);
          if (lapTime < race.bestLap) race.bestLap = lapTime;
        }
      }
    }
    // Finish: 3 laps done.
    if (!car.finished && car.dist >= LAPS * track.length) {
      car.finished = true;
      car.finishTime = race.time;
      race.finishedCount++;
    }
  }
  if (collideCars(race.cars, race.contacts)) frame.bump = true;

  // The player's race ends at the line; the classification is frozen then.
  if (race.player.finished && !race.results) {
    race.phase = 'finished';
    race.results = buildResults(race);
  }
  return frame;
}

export function buildResults(race) {
  const standings = getStandings(race);
  const playerEntry = standings.find((s) => s.car.isPlayer);
  return {
    position: playerEntry.pos,
    totalTime: race.time,
    bestLap: race.bestLap,
    lapTimes: [...race.lapTimes],
    standings: standings.map((s) => ({
      pos: s.pos,
      name: s.car.name,
      color: s.car.def.color,
      isPlayer: s.car.isPlayer,
      totalTime: s.car.finished ? s.car.finishTime : null,
      bestLap: s.car.bestLap,
      gap: s.gapText,
    })),
  };
}

// Standings: finished cars first (by finish time), then the rest by dist.
export function getStandings(race) {
  const cars = [...race.cars];
  cars.sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.dist - a.dist;
  });
  return cars.map((car, i) => {
    let gapText = '';
    if (i > 0) {
      const ahead = cars[i - 1];
      if (car.finished && ahead.finished) {
        gapText = `+${(car.finishTime - ahead.finishTime).toFixed(1)}`;
      } else {
        const gapM = ahead.dist - car.dist;
        const gapS = gapM / Math.max(8, Math.abs(car.speed));
        gapText = `+${gapS.toFixed(1)}`;
      }
    }
    return { car, pos: i + 1, gapText };
  });
}

export function playerLap(race) {
  return Math.min(LAPS, Math.floor(Math.max(0, race.player.dist) / race.track.length) + 1);
}

export function formatTime(t) {
  if (!isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function formatLap(t) {
  if (!isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
