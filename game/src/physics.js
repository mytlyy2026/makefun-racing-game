// physics.js — arcade car dynamics for Ember Circuit.
// One model for the player and the AI: engine + brake + reverse, speed
// sensitive steering, lateral grip that bleeds off in a drift, off-track
// drag on grass/sand, wall clamps with sparks, and simple car-car bumps.
// Pure functions of (car, input, dt, track) plus a collision pass.

import { nearest, pointAt, wrapS } from './track.js';

const WALL_MARGIN = 4;      // metres past the road edge where the wall bites
const CAR_RADIUS = 2.7;     // collision circle

// Step one car. `input` is { throttle 0..1, brake 0..1, steer -1..1,
// handbrake bool }. Returns an events object the game turns into particles
// and sound: { wall: bool, drift: bool, offTrack: bool, slip }.
export function stepCar(car, input, dt, track) {
  const def = car.def;
  const events = { wall: false, drift: false, offTrack: false, slip: 0 };

  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const lx = -Math.sin(car.angle);
  const ly = Math.cos(car.angle);

  // Decompose velocity into forward / lateral.
  let vf = car.vx * fx + car.vy * fy;
  let vl = car.vx * lx + car.vy * ly;

  // Where are we on the road?
  const near = nearest(track, car.x, car.y, car.hint);
  car.hint = near.index;
  car.sPrev = car.s;
  car.s = near.s;
  const offTrack = Math.abs(near.lateral) > track.halfWidth - 2;
  events.offTrack = offTrack;
  car.offTrack = offTrack;

  // --- longitudinal ---
  const topSpeed = def.topSpeed * (car.rubber ?? 1);
  if (input.throttle > 0 && vf < topSpeed) {
    // Tapered so the car can actually reach its top speed (the old
    // taper + drag balanced out at ~65% of top speed).
    vf += def.accel * (car.rubber ?? 1) * input.throttle * dt * (1 - Math.max(0, vf) / (topSpeed * 1.6));
  }
  // Aerodynamic + rolling drag (light enough that top speed is reachable).
  vf -= (0.00035 * vf * Math.abs(vf) + 0.12 * vf) * dt;
  if (input.brake > 0) {
    if (vf > 0.5) vf -= def.brake * input.brake * dt;
    else vf = Math.max(vf - def.reverseAccel * input.brake * dt, -12);
  }
  if (offTrack) vf -= vf * 0.9 * dt; // grass/sand drag

  // Commit the longitudinal change to the velocity vector before the
  // steering rotation (otherwise the engine force is lost when vf is
  // recomputed against the new heading below).
  car.vx = fx * vf + lx * vl;
  car.vy = fy * vf + ly * vl;

  // --- steering ---
  // Turn rate is strongest at low-mid speed and fades as speed rises, so
  // entering a corner too fast pushes the car wide (understeer).
  const speedFactor = Math.min(1, Math.abs(vf) / 10) / (1 + Math.max(0, Math.abs(vf) - 26) * 0.03);
  const driftBoost = input.handbrake && Math.abs(vf) > 8 ? 1.45 : 1;
  const turnRate = input.steer * def.turn * speedFactor * driftBoost;
  car.angle += turnRate * dt * (vf >= 0 ? 1 : -1);

  // Recompute axes after the turn.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nlx = -Math.sin(car.angle);
  const nly = Math.cos(car.angle);
  // Keep the forward speed, recompute lateral against the new heading.
  const nvf = car.vx * nfx + car.vy * nfy;
  let nvl = car.vx * nlx + car.vy * nly;
  vf = nvf;

  // --- lateral grip ---
  // Grip pulls the velocity vector back toward the heading. The handbrake
  // (or grass) lowers it, so the tail steps out and the car drifts.
  let gripRate = def.grip * 0.62;
  if (input.handbrake) gripRate = 2.1;
  if (offTrack) gripRate = Math.min(gripRate, 3.2);
  nvl *= Math.exp(-gripRate * dt);

  car.vx = nfx * vf + nlx * nvl;
  car.vy = nfy * vf + nly * nvl;
  car.speed = vf;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // --- wall: clamp to the road edge + margin, kill outward velocity ---
  const after = nearest(track, car.x, car.y, car.hint);
  car.hint = after.index;
  if (Math.abs(after.lateral) > track.halfWidth + WALL_MARGIN) {
    const p = pointAt(track, after.s);
    const sign = Math.sign(after.lateral) || 1;
    const nx = -Math.sin(p.angle) * sign;
    const ny = Math.cos(p.angle) * sign;
    const edge = track.halfWidth + WALL_MARGIN;
    car.x = p.x + nx * edge;
    car.y = p.y + ny * edge;
    // Remove the velocity component pointing into the wall.
    const intoWall = car.vx * nx + car.vy * ny;
    if (intoWall > 0) {
      car.vx -= nx * intoWall * 1.4;
      car.vy -= ny * intoWall * 1.4;
    }
    car.vx *= 0.86;
    car.vy *= 0.86;
    car.speed *= 0.86;
    if (car.wallHit <= 0) {
      events.wall = true;
      car.wallHit = 0.35;
    }
  }
  if (car.wallHit > 0) car.wallHit -= dt;

  // --- lap / distance bookkeeping ---
  // s wraps from ~length to ~0 when the car crosses the line forward.
  if (car.sPrev > track.length * 0.8 && car.s < track.length * 0.2) car.lapCount++;
  else if (car.sPrev < track.length * 0.2 && car.s > track.length * 0.8) car.lapCount--;
  car.dist = car.lapCount * track.length + car.s - track.length;

  // Drift state for smoke, marks and sound.
  const slip = Math.abs(nvl) / Math.max(6, Math.abs(vf));
  car.slip = slip;
  const drifting = (input.handbrake && Math.abs(vf) > 8) || slip > 0.38;
  car.drifting = drifting;
  events.drift = drifting;
  events.slip = slip;
  return events;
}

// Pairwise car-car bumps. `contacts` remembers which pairs were already
// touching last step, so a fresh impact and sustained pushing are treated
// differently: a fresh impact trades speed along the normal and loses a
// little energy; sustained pushing just makes the pair move together
// (no per-step damping — damping a push 60x/s pinned the pack to ~14 m/s).
// Returns true only on a fresh impact (for the thud sound / bump flash).
export function collideCars(cars, contacts = new Set()) {
  let newImpact = false;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const key = i + ':' + j;
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const min = CAR_RADIUS * 2;
      if (d2 >= min * min || d2 === 0) {
        contacts.delete(key);
        continue;
      }
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const overlap = (min - d) / 2;
      // Positional separation every step, so cars never interpenetrate.
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
      // Closing speed along the contact normal.
      const avn = a.vx * nx + a.vy * ny;
      const bvn = b.vx * nx + b.vy * ny;
      const rel = bvn - avn;
      if (rel < 0) {
        if (!contacts.has(key)) {
          // Fresh impact: trade speed along the normal, lose a little.
          const impulse = -rel * 0.55;
          a.vx -= nx * impulse;
          a.vy -= ny * impulse;
          b.vx += nx * impulse;
          b.vy += ny * impulse;
          a.vx *= 0.995;
          a.vy *= 0.995;
          b.vx *= 0.995;
          b.vy *= 0.995;
          contacts.add(key);
          newImpact = true;
        } else {
          // Sustained push: just equalise the normal components so the
          // pair moves together; no energy loss.
          const impulse = -rel / 2;
          a.vx -= nx * impulse;
          a.vy -= ny * impulse;
          b.vx += nx * impulse;
          b.vy += ny * impulse;
        }
      }
    }
  }
  return newImpact;
}

// Distance along the lap from the start line, wrapped (used by the AI).
export function sAhead(track, s, d) {
  return wrapS(track, s + d);
}
