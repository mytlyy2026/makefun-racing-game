// cars.js — vehicle definitions for Ember Circuit.
// Three player cars with distinct silhouettes and handling, plus six AI
// rivals. All numbers are in game units: metres, m/s, m/s^2. Top speeds
// convert to km/h on the HUD (x3.6). No car, track or name copies any
// commercial racing game.

export const PLAYER_CARS = [
  {
    id: 'dart',
    name: 'Ember Dart',
    shape: 'wedge',
    color: '#ff7a1a',
    dark: '#b34d00',
    accent: '#ffd23e',
    desc: 'Light wedge · nimble · low top speed',
    accel: 27,        // m/s^2
    topSpeed: 46,      // m/s = 166 km/h
    brake: 34,
    reverseAccel: 16,
    grip: 14.5,        // max lateral accel, m/s^2
    turn: 3.1,         // rad/s at low speed
    length: 4.2,
    width: 2.0,
  },
  {
    id: 'gt',
    name: 'Sunset GT',
    shape: 'gt',
    color: '#2563eb',
    dark: '#173a7a',
    accent: '#e8f1ff',
    desc: 'Balanced GT · the all-rounder',
    accel: 24,
    topSpeed: 52,      // 187 km/h
    brake: 32,
    reverseAccel: 15,
    grip: 13.0,
    turn: 2.8,
    length: 4.6,
    width: 2.2,
  },
  {
    id: 'comet',
    name: 'Iron Comet',
    shape: 'long',
    color: '#8b5cf6',
    dark: '#4c2a8f',
    accent: '#ffd23e',
    desc: 'Heavy long-nose · highest top speed',
    accel: 21,
    topSpeed: 58,      // 209 km/h
    brake: 30,
    reverseAccel: 14,
    grip: 11.5,
    turn: 2.5,
    length: 5.2,
    width: 2.1,
  },
];

export const AI_CARS = [
  { id: 'ai-1', name: 'Juno',   shape: 'gt',    color: '#f2c200', dark: '#8a6d00', accent: '#fff3b0', skill: 0.99, lane: -4.5, accel: 23.5, topSpeed: 51, brake: 32, reverseAccel: 15, grip: 12.8, turn: 2.8, length: 4.6, width: 2.2 },
  { id: 'ai-2', name: 'Kestrel', shape: 'wedge', color: '#ff4d8d', dark: '#8f2049', accent: '#ffd7e8', skill: 0.97, lane: 4.5, accel: 26, topSpeed: 45.5, brake: 34, reverseAccel: 16, grip: 14.2, turn: 3.0, length: 4.2, width: 2.0 },
  { id: 'ai-3', name: 'Bramble', shape: 'long', color: '#22d3ee', dark: '#0e7490', accent: '#d6f9ff', skill: 0.96, lane: -2.0, accel: 20.5, topSpeed: 57, brake: 30, reverseAccel: 14, grip: 11.3, turn: 2.5, length: 5.2, width: 2.1 },
  { id: 'ai-4', name: 'Pip',    shape: 'wedge', color: '#84cc16', dark: '#3f6212', accent: '#ecfccb', skill: 0.94, lane: 2.0, accel: 26.5, topSpeed: 45, brake: 34, reverseAccel: 16, grip: 14.0, turn: 3.1, length: 4.2, width: 2.0 },
  { id: 'ai-5', name: 'Marlow', shape: 'gt',    color: '#e8e8e8', dark: '#6b7280', accent: '#111827', skill: 0.93, lane: -6.0, accel: 23, topSpeed: 50.5, brake: 32, reverseAccel: 15, grip: 12.6, turn: 2.7, length: 4.6, width: 2.2 },
  { id: 'ai-6', name: 'Onyx',   shape: 'long',  color: '#2b2f36', dark: '#111318', accent: '#f2c200', skill: 0.92, lane: 6.0, accel: 21, topSpeed: 56, brake: 30, reverseAccel: 14, grip: 11.4, turn: 2.5, length: 5.2, width: 2.1 },
];

// A fresh race car state. `x, y, angle` come from the grid slot.
export function createCar(def, x, y, angle) {
  return {
    def,
    name: def.name,
    x, y, angle,
    vx: 0, vy: 0,
    // Track position, updated every step by physics.js.
    s: 0, sPrev: 0, hint: -1,
    lapCount: 0,          // laps completed (wraps of the start line)
    dist: 0,              // continuous distance along the lap (m, <0 on grid)
    lapStartTime: 0,      // race clock when the current lap began
    lapTimes: [],         // completed lap times (s)
    bestLap: Infinity,
    finished: false,
    finishTime: Infinity,
    offTrack: false,
    drifting: false,
    slip: 0,
    speed: 0,             // forward speed, m/s
    wallHit: 0,           // cooldown timer after a wall hit
    ai: null,             // AI controller state, set for rivals
  };
}

// km/h for the HUD.
export function kmh(car) {
  return Math.abs(car.speed) * 3.6;
}
