// ai.js — rival drivers for Ember Circuit.
// Each AI follows the centreline with a lookahead target and a per-car lane
// offset, brakes for the curvature ahead (the same braking zones the player
// sees), and gets a rubber band: a rival far behind the player runs a
// little faster, one far ahead a little slower, so the pack stays tight
// all race. No AI ever leaves the road on purpose; mistakes come from the
// grip limit in fast corners.

import { pointAt, cornerSpeed } from './track.js';

export function createAI(def) {
  return {
    lane: def.lane ?? 0,
    skill: def.skill ?? 0.95,
    targetSpeed: 0,
    steerSmooth: 0,
  };
}

// Rubber-band multiplier from the gap (in metres) to the player: positive
// when the AI trails the player. ±18–20% so the band can hold the pack
// together against the AI's ~27% top-speed spread; inside ±60 m it is
// off, so a fair fight at close range is not interfered with.
function rubberBand(gapToPlayer) {
  if (gapToPlayer > 60) return 1 + Math.min(0.20, gapToPlayer * 0.0016);
  if (gapToPlayer < -60) return 1 - Math.min(0.18, -gapToPlayer * 0.0016);
  return 1;
}

export function aiInput(car, track, playerDist, dt) {
  const ai = car.ai;
  const def = car.def;

  // --- steering: chase a point ahead on our lane ---
  const look = Math.min(42, Math.max(13, Math.abs(car.speed) * 0.62 + 9));
  const target = pointAt(track, car.s + look);
  const nx = -Math.sin(target.angle);
  const ny = Math.cos(target.angle);
  const tx = target.x + nx * ai.lane;
  const ty = target.y + ny * ai.lane;
  const want = Math.atan2(ty - car.y, tx - car.x);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steerRaw = Math.max(-1, Math.min(1, diff * 2.4));
  // Smooth the wheel so the car does not saw at the target.
  ai.steerSmooth += (steerRaw - ai.steerSmooth) * Math.min(1, dt * 9);
  const steer = ai.steerSmooth;

  // --- speed: slowest corner in the lookahead window sets the target ---
  const latAccel = def.grip * ai.skill;
  let targetSpeed = def.topSpeed;
  for (let d = 12; d <= 130; d += 12) {
    const v = cornerSpeed(track, car.s + d, latAccel);
    if (v < targetSpeed) targetSpeed = v;
  }
  // Leave a little margin so the AI brakes before the corner, not in it.
  targetSpeed *= 0.97;

  // --- rubber band vs the player ---
  const gap = playerDist - car.dist;
  const band = rubberBand(gap);
  car.rubber = band;
  targetSpeed *= band;
  ai.targetSpeed = targetSpeed;

  const speed = Math.abs(car.speed);
  let throttle = 0;
  let brake = 0;
  if (speed < targetSpeed) throttle = 1;
  else if (speed > targetSpeed * 1.06) brake = 1;
  // Hard brake when the corner ahead is much slower than we are.
  if (speed > targetSpeed * 1.18) brake = 1;

  return { throttle, brake, steer, handbrake: false };
}
