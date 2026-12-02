// render.js — canvas drawing for Ember Circuit: the static circuit layer
// (grass, asphalt, curbs, braking zones, start line, trees) is pre-rendered
// once per track into an offscreen canvas; each frame draws that layer plus
// skid marks, cars, smoke, sparks and speed lines under a following camera.

import { pointAt } from './track.js';
import { mulberry32 } from './state.js';

const LAYER_SCALE = 2; // world metres -> layer pixels (crisp at the ~3x follow zoom)

// ---------------------------------------------------------------------------
// Static circuit layer
// ---------------------------------------------------------------------------

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function buildTrackLayer(track) {
  const pad = 220; // margin beyond the track bounds, so the follow camera
  // (which shows ~200 m around the car) never looks past the layer edge.
  const w = Math.ceil((track.bounds.maxX - track.bounds.minX + pad * 2) * LAYER_SCALE);
  const h = Math.ceil((track.bounds.maxY - track.bounds.minY + pad * 2) * LAYER_SCALE);
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const g = layer.getContext('2d');
  const ox = (track.bounds.minX - pad) * LAYER_SCALE;
  const oy = (track.bounds.minY - pad) * LAYER_SCALE;
  const X = (x) => x * LAYER_SCALE - ox;
  const Y = (y) => y * LAYER_SCALE - oy;
  const rng = mulberry32(hashSeed(track.id));

  const c = track.def.colors;

  // Grass with mow stripes and speckles.
  g.fillStyle = c.grass;
  g.fillRect(0, 0, w, h);
  g.fillStyle = c.grassAlt;
  const stripeW = 90 * LAYER_SCALE;
  for (let x = 0; x < w; x += stripeW * 2) g.fillRect(x, 0, stripeW, h);
  for (let i = 0; i < Math.round((w * h) / 180); i++) {
    const x = rng() * w;
    const y = rng() * h;
    g.fillStyle = rng() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.045)';
    g.fillRect(x, y, 2.5, 2.5);
  }

  // Sand runoff outside the tight corners.
  for (const z of track.brakingZones) {
    if (z.radius > 60) continue;
    const p = pointAt(track, z.s1 + 12);
    const outside = -Math.sign(p.curv || 1);
    const sx = p.x + -Math.sin(p.angle) * outside * (track.halfWidth + 26);
    const sy = p.y + Math.cos(p.angle) * outside * (track.halfWidth + 26);
    g.fillStyle = c.sand;
    g.beginPath();
    g.ellipse(X(sx), Y(sy), 46 * LAYER_SCALE, 26 * LAYER_SCALE, p.angle, 0, Math.PI * 2);
    g.fill();
  }

  const path = () => {
    g.beginPath();
    for (let i = 0; i <= track.count; i++) {
      const p = track.points[i % track.count];
      if (i === 0) g.moveTo(X(p[0]), Y(p[1]));
      else g.lineTo(X(p[0]), Y(p[1]));
    }
    g.closePath();
  };

  // Asphalt: wide dark stroke, then a slightly narrower top coat.
  g.lineJoin = 'round';
  g.lineCap = 'round';
  path();
  g.strokeStyle = c.asphaltEdge;
  g.lineWidth = (track.halfWidth * 2 + 3) * LAYER_SCALE;
  g.stroke();
  path();
  g.strokeStyle = c.asphalt;
  g.lineWidth = track.halfWidth * 2 * LAYER_SCALE;
  g.stroke();

  // Braking zones: translucent red band + chevrons on the road.
  for (const z of track.brakingZones) {
    g.strokeStyle = 'rgba(216,68,60,0.20)';
    g.lineWidth = track.halfWidth * 2 * LAYER_SCALE;
    g.beginPath();
    let s = z.s0;
    let first = true;
    while (s <= z.s1) {
      const p = pointAt(track, s);
      if (first) { g.moveTo(X(p.x), Y(p.y)); first = false; }
      else g.lineTo(X(p.x), Y(p.y));
      s += 6;
    }
    g.stroke();
    // Chevron arrows pointing into the corner.
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (let ss = z.s0 + 8; ss < z.s1; ss += 16) {
      const p = pointAt(track, ss);
      const nx = -Math.sin(p.angle);
      const ny = Math.cos(p.angle);
      const ax = X(p.x);
      const ay = Y(p.y);
      const len = 7 * LAYER_SCALE;
      const wid = 5 * LAYER_SCALE;
      g.beginPath();
      g.moveTo(ax + Math.cos(p.angle) * len, ay + Math.sin(p.angle) * len);
      g.lineTo(ax + nx * wid, ay + ny * wid);
      g.lineTo(ax - nx * wid, ay - ny * wid);
      g.closePath();
      g.fill();
    }
  }

  // Edge lines.
  for (const side of [-1, 1]) {
    g.strokeStyle = 'rgba(242,237,226,0.85)';
    g.lineWidth = 1.4 * LAYER_SCALE;
    g.beginPath();
    for (let i = 0; i <= track.count; i++) {
      const p = track.points[i % track.count];
      const a = track.angle[i % track.count];
      const x = p[0] + -Math.sin(a) * side * (track.halfWidth - 1.2);
      const y = p[1] + Math.cos(a) * side * (track.halfWidth - 1.2);
      if (i === 0) g.moveTo(X(x), Y(y));
      else g.lineTo(X(x), Y(y));
    }
    g.closePath();
    g.stroke();
  }

  // Red/white curbs on both edges, alternating every 8 m.
  for (const side of [-1, 1]) {
    for (let i = 0; i < track.count; i += 4) {
      const p = track.points[i];
      const q = track.points[(i + 4) % track.count];
      const a = track.angle[i];
      const col = (Math.floor(i / 4) % 2 === 0) ? c.curbA : c.curbB;
      g.strokeStyle = col;
      g.lineWidth = 2.6 * LAYER_SCALE;
      g.beginPath();
      g.moveTo(X(p[0] + -Math.sin(a) * side * (track.halfWidth - 0.4)), Y(p[1] + Math.cos(a) * side * (track.halfWidth - 0.4)));
      g.lineTo(X(q[0] + -Math.sin(track.angle[(i + 4) % track.count]) * side * (track.halfWidth - 0.4)), Y(q[1] + Math.cos(track.angle[(i + 4) % track.count]) * side * (track.halfWidth - 0.4)));
      g.stroke();
    }
  }

  // Start/finish: checkered band across the road at s = 0.
  const p0 = pointAt(track, 0);
  const cell = 2.4 * LAYER_SCALE;
  for (let row = 0; row < 2; row++) {
    for (let lat = -track.halfWidth; lat < track.halfWidth; lat += 2.4) {
      const along = (row - 1) * 2.4;
      const cx = p0.x + Math.cos(p0.angle) * along + -Math.sin(p0.angle) * (lat + 1.2);
      const cy = p0.y + Math.sin(p0.angle) * along + Math.cos(p0.angle) * (lat + 1.2);
      const black = (Math.floor(lat / 2.4) + row) % 2 === 0;
      g.fillStyle = black ? '#141414' : '#f2ede2';
      g.save();
      g.translate(X(cx), Y(cy));
      g.rotate(p0.angle);
      g.fillRect(-cell / 2, -cell / 2, cell, cell);
      g.restore();
    }
  }

  // Trees and tyre stacks, seeded, kept off the road.
  const decorRng = mulberry32(hashSeed(track.id + ':decor'));
  for (let i = 0; i < 90; i++) {
    const s = decorRng() * track.length;
    const side = decorRng() > 0.5 ? 1 : -1;
    const lat = (track.halfWidth + 16 + decorRng() * 55) * side;
    const p = pointAt(track, s);
    const x = p.x + -Math.sin(p.angle) * lat;
    const y = p.y + Math.cos(p.angle) * lat;
    if (x < track.bounds.minX - 60 || x > track.bounds.maxX + 60) continue;
    if (decorRng() > 0.72) {
      // Tyre stack.
      g.fillStyle = '#22252a';
      for (let k = 0; k < 3; k++) {
        g.beginPath();
        g.arc(X(x + (k - 1) * 4 * LAYER_SCALE), Y(y), 5 * LAYER_SCALE, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#3a3e45';
      g.beginPath();
      g.arc(X(x), Y(y), 2.5 * LAYER_SCALE, 0, Math.PI * 2);
      g.fill();
    } else {
      // Tree: dark canopy + lighter crown.
      g.fillStyle = '#2e4d1e';
      g.beginPath();
      g.arc(X(x), Y(y), 8 * LAYER_SCALE, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#3f6b2a';
      g.beginPath();
      g.arc(X(x - 1.5), Y(y - 1.5), 5.5 * LAYER_SCALE, 0, Math.PI * 2);
      g.fill();
    }
  }

  return { canvas: layer, ox, oy, scale: LAYER_SCALE, w, h };
}

// ---------------------------------------------------------------------------
// Dynamic frame
// ---------------------------------------------------------------------------

export function createEffects() {
  return {
    smoke: [],   // {x,y,vx,vy,life,max,size}
    sparks: [],  // {x,y,vx,vy,life}
    marks: [],   // {x1,y1,x2,y2,life}
  };
}

function drawCarShape(g, def, number) {
  const L = def.length;
  const W = def.width;
  const hl = L / 2;
  const hw = W / 2;
  // Wheels.
  g.fillStyle = '#14161a';
  const wheelL = L * 0.22;
  const wheelW = 0.55;
  for (const [wx, wy] of [[hl * 0.55, -hw - 0.1], [hl * 0.55, hw - 0.45], [-hl * 0.55, -hw - 0.1], [-hl * 0.55, hw - 0.45]]) {
    g.fillRect(wx - wheelL / 2, wy, wheelL, wheelW);
  }
  // Body silhouette by shape.
  g.fillStyle = def.color;
  g.strokeStyle = def.dark;
  g.lineWidth = 0.28;
  g.beginPath();
  if (def.shape === 'wedge') {
    g.moveTo(hl, 0);
    g.lineTo(hl * 0.25, -hw);
    g.lineTo(-hl * 0.8, -hw * 0.92);
    g.lineTo(-hl, -hw * 0.55);
    g.lineTo(-hl, hw * 0.55);
    g.lineTo(-hl * 0.8, hw * 0.92);
    g.lineTo(hl * 0.25, hw);
  } else if (def.shape === 'long') {
    g.moveTo(hl, -hw * 0.55);
    g.lineTo(hl * 0.92, 0);
    g.lineTo(hl, hw * 0.55);
    g.lineTo(hl * 0.45, hw);
    g.lineTo(-hl * 0.85, hw * 0.9);
    g.lineTo(-hl, hw * 0.5);
    g.lineTo(-hl, -hw * 0.5);
    g.lineTo(-hl * 0.85, -hw * 0.9);
    g.lineTo(hl * 0.45, -hw);
  } else {
    // gt: rounded rectangle with a tapered nose.
    g.moveTo(hl * 0.86, -hw * 0.72);
    g.lineTo(hl, -hw * 0.28);
    g.lineTo(hl, hw * 0.28);
    g.lineTo(hl * 0.86, hw * 0.72);
    g.lineTo(-hl * 0.82, hw);
    g.lineTo(-hl, hw * 0.62);
    g.lineTo(-hl, -hw * 0.62);
    g.lineTo(-hl * 0.82, -hw);
  }
  g.closePath();
  g.fill();
  g.stroke();
  // Nose stripe + cockpit.
  g.fillStyle = def.accent;
  g.fillRect(hl * 0.42, -hw * 0.42, hl * 0.42, hw * 0.84);
  g.fillStyle = '#101418';
  const cw = L * 0.3;
  const ch = W * 0.52;
  g.beginPath();
  g.roundRect(-cw * 0.28, -ch / 2, cw, ch, 0.5);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.28)';
  g.beginPath();
  g.roundRect(-cw * 0.28, -ch / 2, cw * 0.45, ch, 0.5);
  g.fill();
  // Number on the roof.
  if (number != null) {
    g.fillStyle = '#ffffff';
    g.font = `bold ${Math.max(1.4, W * 0.52)}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(number), -cw * 0.28 + cw * 0.5, 0);
  }
}

export function renderFrame(ctx, view, race, fx, layer, dt) {
  const { width, height } = view;
  ctx.clearRect(0, 0, width, height);
  // Base fill: wherever the camera looks past the pre-rendered layer
  // (near the track edge) the ground must read as grass, not black void.
  ctx.fillStyle = race.track.def.colors.grass;
  ctx.fillRect(0, 0, width, height);
  const cam = view.camera;

  // --- world space ---
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);

  // Static circuit.
  ctx.drawImage(layer.canvas, layer.ox / layer.scale, layer.oy / layer.scale, layer.w / layer.scale, layer.h / layer.scale);

  // Skid marks (fade slowly).
  for (const m of fx.marks) {
    ctx.strokeStyle = `rgba(20,20,22,${(m.life * 0.5).toFixed(3)})`;
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(m.x1, m.y1);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();
  }

  // Cars, sorted so the player draws last (on top).
  const cars = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const car of cars) {
    ctx.save();
    ctx.translate(car.x, car.y);
    // Drop shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(0.3, 0.5, car.def.length * 0.55, car.def.width * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(car.angle);
    drawCarShape(ctx, car.def, car.slot + 1);
    ctx.restore();
    // Player marker: small chevron above the car.
    if (car.isPlayer) {
      ctx.save();
      ctx.translate(car.x, car.y - car.def.length * 0.75);
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.moveTo(0, 3.2);
      ctx.lineTo(-3.4, -1.4);
      ctx.lineTo(3.4, -1.4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Smoke.
  for (const p of fx.smoke) {
    const a = Math.max(0, p.life / p.max) * 0.4;
    ctx.fillStyle = `rgba(235,235,235,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1.6 - p.life / p.max * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  // Sparks.
  for (const p of fx.sparks) {
    ctx.strokeStyle = `rgba(255,190,60,${Math.max(0, p.life / 0.4).toFixed(3)})`;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05);
    ctx.stroke();
  }

  ctx.restore();

  // --- screen space: speed lines when fast ---
  const player = race.player;
  const speedRatio = Math.abs(player.speed) / player.def.topSpeed;
  if (race.phase === 'racing' && speedRatio > 0.60) {
    const n = Math.floor((speedRatio - 0.60) * 40);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < n; i++) {
      const seed = (i * 7919 + Math.floor(race.time * 47)) % 997;
      const edge = seed % 4;
      const t = (seed * 37 % 100) / 100;
      const len = 60 + (seed % 70);
      ctx.beginPath();
      if (edge === 0) { ctx.moveTo(t * width, 0); ctx.lineTo(t * width, len); }
      else if (edge === 1) { ctx.moveTo(t * width, height); ctx.lineTo(t * width, height - len); }
      else if (edge === 2) { ctx.moveTo(0, t * height); ctx.lineTo(len, t * height); }
      else { ctx.moveTo(width, t * height); ctx.lineTo(width - len, t * height); }
      ctx.stroke();
    }
    ctx.restore();
  }
}

// Update particle arrays from a race frame's events. Call once per step.
// `rand` defaults to Math.random; shot mode passes a seeded RNG so the
// scene renders identically on every load.
export function updateEffects(race, fx, frame, dt, rand = Math.random) {
  for (const car of race.cars) {
    if (!car.drifting) continue;
    // Rear wheels throw smoke + lay marks.
    const fx0 = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    const lx = -Math.sin(car.angle);
    const ly = Math.cos(car.angle);
    const rear = -car.def.length * 0.32;
    for (const side of [-1, 1]) {
      const wx = car.x + fx0 * rear + lx * side * car.def.width * 0.42;
      const wy = car.y + fy * rear + ly * side * car.def.width * 0.42;
      if (fx.smoke.length < 420) {
        fx.smoke.push({
          x: wx, y: wy,
          vx: (rand() - 0.5) * 3 - car.vx * 0.06,
          vy: (rand() - 0.5) * 3 - car.vy * 0.06,
          life: 1.2, max: 1.2, size: 1.6,
        });
      }
      const prev = car._markPrev?.[side + 1];
      if (prev) {
        fx.marks.push({ x1: prev[0], y1: prev[1], x2: wx, y2: wy, life: 1 });
        if (fx.marks.length > 900) fx.marks.splice(0, fx.marks.length - 900);
      }
      if (!car._markPrev) car._markPrev = {};
      car._markPrev[side + 1] = [wx, wy];
    }
    if (car.offTrack && fx.smoke.length < 420) {
      fx.smoke.push({
        x: car.x, y: car.y,
        vx: (rand() - 0.5) * 2, vy: (rand() - 0.5) * 2,
        life: 0.5, max: 0.5, size: 2.2,
      });
    }
  }
  for (const car of race.cars) if (!car.drifting) car._markPrev = null;

  if (frame.wall) {
    const car = frame.wall;
    for (let i = 0; i < 14 && fx.sparks.length < 120; i++) {
      const a = rand() * Math.PI * 2;
      const sp = 12 + rand() * 22;
      fx.sparks.push({ x: car.x, y: car.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4 });
    }
  }
  if (frame.bump) {
    const p = race.player;
    for (let i = 0; i < 6 && fx.sparks.length < 120; i++) {
      const a = rand() * Math.PI * 2;
      fx.sparks.push({ x: p.x, y: p.y, vx: Math.cos(a) * 10, vy: Math.sin(a) * 10, life: 0.3 });
    }
  }

  // Age everything.
  for (const p of fx.smoke) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.size += dt * 1.4; }
  fx.smoke = fx.smoke.filter((p) => p.life > 0);
  for (const p of fx.sparks) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  fx.sparks = fx.sparks.filter((p) => p.life > 0);
  for (const m of fx.marks) m.life -= dt * 0.045;
  fx.marks = fx.marks.filter((m) => m.life > 0);
}
