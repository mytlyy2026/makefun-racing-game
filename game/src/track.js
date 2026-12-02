// track.js — circuit definitions and geometry for Ember Circuit.
// A circuit is a closed centripetal Catmull-Rom spline through control points.
// The spline is resampled into a dense, arc-length-uniform table of points so the
// game can ask for the road at any distance s, the nearest road point to a car,
// and the curvature ahead (which the AI and the braking-zone markers use).
// World units are metres; y grows downward on the canvas.

export const TRACK_HALF_WIDTH = 11;

// ---------------------------------------------------------------------------
// Circuit definitions. Control points are ordered clockwise around the loop;
// index 0 sits on the start/finish straight, heading along the straight.
// ---------------------------------------------------------------------------

export const TRACK_DEFS = [
  {
    id: 'sunset-hairpin',
    name: 'Sunset Hairpin',
    tagline: 'Hairpin + S-curves · high grip · technical',
    desc: 'A tight 180° hairpin and a flicking S-section. Brake early, carry speed out of the hairpin.',
    grip: 1.0,
    surface: 'tarmac',
    colors: {
      grass: '#5d7a33', grassAlt: '#55702e', sand: '#b59a5e',
      asphalt: '#3c3f45', asphaltEdge: '#2f3237',
      curbA: '#d8443c', curbB: '#f2ede2', line: '#f2ede2',
    },
    // Start/finish sits mid-straight: index 0 is (950, 1300), the middle of
    // the bottom straight, so the grid forms on straight road. The circuit
    // runs clockwise: a long bottom straight, fast right-hand sweepers, a
    // flowing S along the top, then a tight hairpin hanging down into the
    // infield. The hairpin is entered down its east leg straight off the
    // top straight and left up its west leg to the top-left corner, so the
    // entry and the exit sit on opposite sides of the U and never meet.
    controlPoints: [
      [950, 1300], [1550, 1280], [1980, 1120], [2140, 830],
      [2060, 540], [1720, 340], [1450, 290], [1220, 360], [1050, 310],
      [900, 420], [930, 550], [915, 620], [885, 670], [850, 680],
      [822, 655], [810, 610], [808, 550], [830, 380], [700, 330],
      [420, 380], [380, 550], [380, 750], [400, 900], [450, 1050],
      [600, 1180],
    ],
  },
  {
    id: 'ember-ridge',
    name: 'Ember Ridge',
    tagline: 'Fast sweepers + one long straight · lower grip · drifty',
    desc: 'Big-radius sweepers and the longest straight on the calendar. Lower grip rewards a loose, drifty line.',
    grip: 0.9,
    surface: 'ridge tarmac',
    colors: {
      grass: '#7a5a2e', grassAlt: '#6e5128', sand: '#c2a05e',
      asphalt: '#413d3a', asphaltEdge: '#332f2d',
      curbA: '#d8443c', curbB: '#f2ede2', line: '#f2ede2',
    },
    // Start/finish sits mid-straight: index 0 is (1100, 1260), the middle of
    // the long bottom straight, so the grid forms on straight road.
    controlPoints: [
      [1100, 1260], [1950, 1220], [2380, 1020], [2500, 650],
      [2360, 360], [1950, 220], [1400, 230], [1150, 300], [950, 420],
      [1050, 600], [850, 700], [600, 650], [450, 450], [330, 600],
      [300, 900], [350, 1150],
    ],
  },
];

// ---------------------------------------------------------------------------
// Centripetal Catmull-Rom spline (alpha 0.5): no overshoot on the unevenly
// spaced control points around the hairpin.
// ---------------------------------------------------------------------------

function catmullRomSegment(p0, p1, p2, p3, t) {
  // Centripetal parameterisation.
  const dt = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5) || 1e-6;
  const t0 = 0;
  const t1 = t0 + dt(p0, p1);
  const t2 = t1 + dt(p1, p2);
  const t3 = t2 + dt(p2, p3);
  const tt = t1 + (t2 - t1) * t;
  const lerp = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  const a1 = lerp(p0, p1, (tt - t0) / (t1 - t0));
  const a2 = lerp(p1, p2, (tt - t1) / (t2 - t1));
  const a3 = lerp(p2, p3, (tt - t2) / (t3 - t2));
  const b1 = lerp(a1, a2, (tt - t0) / (t2 - t0));
  const b2 = lerp(a2, a3, (tt - t1) / (t3 - t1));
  return lerp(b1, b2, (tt - t1) / (t2 - t1));
}

function sampleSplineClosed(points, stepsPerSegment) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let j = 0; j < stepsPerSegment; j++) {
      out.push(catmullRomSegment(p0, p1, p2, p3, j / stepsPerSegment));
    }
  }
  return out;
}

// Resample a dense polyline into points spaced `ds` apart by arc length.
// The polyline is closed: the closing chord back to poly[0] is part of the
// length, so no sample ever extrapolates past the last point.
function resampleByArcLength(poly, ds) {
  const closed = [...poly, poly[0]];
  const cum = [0];
  for (let i = 1; i < closed.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(closed[i][0] - closed[i - 1][0], closed[i][1] - closed[i - 1][1]));
  }
  const total = cum[cum.length - 1];
  const count = Math.max(8, Math.round(total / ds));
  const step = total / count;
  const out = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = k * step;
    while (seg < cum.length - 2 && cum[seg + 1] < target) seg++;
    const segLen = cum[seg + 1] - cum[seg] || 1;
    const u = Math.min(1, Math.max(0, (target - cum[seg]) / segLen));
    const a = closed[seg];
    const b = closed[seg + 1];
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
  }
  return { points: out, length: total, step };
}

// ---------------------------------------------------------------------------
// Built track: sampled centreline + helpers.
// ---------------------------------------------------------------------------

// The circuits are drawn at 0.7 scale (a similarity transform: shape,
// proportions and the no-self-intersection property are preserved, the
// road stays 22 m wide). Full size gave ~135 s laps — a 3-lap race took
// ~7 minutes, too long for an arcade entry. At 0.7 the laps run ~100 s.
const TRACK_SCALE = 0.7;

export function buildTrack(def) {
  const scaled = def.controlPoints.map((p) => [p[0] * TRACK_SCALE, p[1] * TRACK_SCALE]);
  const dense = sampleSplineClosed(scaled, 24);
  const { points, length, step } = resampleByArcLength(dense, 2);
  const n = points.length;

  // Per-sample tangent angle and signed curvature (1/metre, + = turning left
  // in y-down screen space, i.e. clockwise on screen — sign only matters
  // relative to the driving direction, which is consistent around the loop).
  const angle = new Float64Array(n);
  const curv = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = points[(i - 1 + n) % n];
    const b = points[(i + 1) % n];
    angle[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  for (let i = 0; i < n; i++) {
    let d = angle[(i + 1) % n] - angle[(i - 1 + n) % n];
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    curv[i] = d / (2 * step);
  }
  // Light smoothing (±3 samples, ±6 m) so one corner reads as one corner:
  // raw sample-to-sample curvature is noisy and would fragment braking zones
  // and make the AI's target speed jitter.
  const smooth = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = -3; k <= 3; k++) sum += curv[(i + k + n) % n];
    smooth[i] = sum / 7;
  }
  curv.set(smooth);

  // Braking zones: approach to every corner whose radius drops under 95 m.
  // A zone runs from 55 m before the corner entry to the entry itself.
  // The scan runs over a doubled curvature array so a corner straddling the
  // s=0 wrap is found once, instead of resetting the scan backwards forever.
  const brakingZones = [];
  const cornerThreshold = 1 / 95;
  const curv2 = new Float64Array(2 * n);
  curv2.set(curv);
  curv2.set(curv, n);
  let i = 0;
  while (i < n) {
    if (Math.abs(curv2[i]) >= cornerThreshold) {
      let j = i;
      let peak = Math.abs(curv2[i]);
      while (j + 1 < i + n && Math.abs(curv2[j + 1]) >= cornerThreshold * 0.6) {
        j++;
        peak = Math.max(peak, Math.abs(curv2[j]));
      }
      const entryS = i * step;
      const s0 = ((entryS - 55) % length + length) % length;
      brakingZones.push({ s0, s1: entryS, peak, radius: 1 / peak });
      i = j + 1;
    } else {
      i++;
    }
  }

  // Merge zones that overlap or sit within 60 m of each other along the lap
  // (one corner, one braking zone), keeping the tightest radius.
  const mergedZones = [];
  for (const z of brakingZones) {
    const prev = mergedZones[mergedZones.length - 1];
    const gap = prev ? (z.s0 - prev.s1 + length) % length : Infinity;
    if (prev && (gap < 60 || z.s0 < prev.s1)) {
      prev.s1 = Math.max(prev.s1, z.s1);
      prev.peak = Math.max(prev.peak, z.peak);
      prev.radius = 1 / prev.peak;
    } else {
      mergedZones.push({ ...z });
    }
  }

  const track = {
    def,
    id: def.id,
    name: def.name,
    tagline: def.tagline,
    desc: def.desc,
    length,
    step,
    count: n,
    points,
    angle,
    curv,
    halfWidth: TRACK_HALF_WIDTH,
    brakingZones: mergedZones,
    // World-space bounding box of the centreline (for the menu overview).
    bounds: points.reduce(
      (b, p) => ({
        minX: Math.min(b.minX, p[0]), maxX: Math.max(b.maxX, p[0]),
        minY: Math.min(b.minY, p[1]), maxY: Math.max(b.maxY, p[1]),
      }),
      { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity },
    ),
  };
  return track;
}

export function buildTracks() {
  return TRACK_DEFS.map(buildTrack);
}

// Wrap a distance into [0, length).
export function wrapS(track, s) {
  let v = s % track.length;
  if (v < 0) v += track.length;
  return v;
}

// Centreline pose at distance s (metres from the start line, along the loop).
export function pointAt(track, s) {
  const w = wrapS(track, s);
  const f = w / track.step;
  const i0 = Math.floor(f) % track.count;
  const i1 = (i0 + 1) % track.count;
  const u = f - Math.floor(f);
  const x = track.points[i0][0] + (track.points[i1][0] - track.points[i0][0]) * u;
  const y = track.points[i0][1] + (track.points[i1][1] - track.points[i0][1]) * u;
  let a = track.angle[i0] + (track.angle[i1] - track.angle[i0]) * u;
  // Angles wrap; keep the interpolation on the short way around.
  let d = track.angle[i1] - track.angle[i0];
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  a = track.angle[i0] + d * u;
  const c = track.curv[i0] + (track.curv[i1] - track.curv[i0]) * u;
  return { x, y, angle: a, curv: c, s: w };
}

// Nearest centreline sample to (x, y). `hint` is the sample index from the
// previous frame; the search stays local when the hint is close, and falls
// back to a full scan when the car has teleported (shot setup, reset).
export function nearest(track, x, y, hint = -1) {
  const n = track.count;
  const pts = track.points;
  const dist2 = (i) => {
    const dx = pts[i][0] - x;
    const dy = pts[i][1] - y;
    return dx * dx + dy * dy;
  };
  let best = -1;
  let bestD = Infinity;
  const scan = (from, to) => {
    for (let k = from; k <= to; k++) {
      const idx = ((k % n) + n) % n;
      const d = dist2(idx);
      if (d < bestD) { bestD = d; best = idx; }
    }
  };
  if (hint >= 0 && hint < n) {
    const halfWindow = 140; // samples; cars move far less than this per frame
    scan(hint - halfWindow, hint + halfWindow);
    // If the best sits on the window edge the hint was stale: full scan.
    if (Math.abs(best - hint) >= halfWindow - 1) {
      best = -1;
      bestD = Infinity;
      scan(0, n - 1);
    }
  } else {
    scan(0, n - 1);
  }
  const px = pts[best][0];
  const py = pts[best][1];
  const ang = track.angle[best];
  // Lateral offset: + = to the left of the driving direction.
  const dx = x - px;
  const dy = y - py;
  const lateral = -dx * Math.sin(ang) + dy * Math.cos(ang);
  const along = dx * Math.cos(ang) + dy * Math.sin(ang);
  return {
    index: best,
    s: wrapS(track, best * track.step + along),
    dist: Math.sqrt(bestD),
    lateral,
    angle: ang,
    curv: track.curv[best],
  };
}

// Grid slot pose: `slot` 0..6, two columns staggered behind the start line.
// Row 0 is closest to the line; column 0 is the left of the driving direction.
export function gridPose(track, slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const behind = 14 + row * 9;
  const lateral = col === 0 ? -5.5 : 5.5;
  const p = pointAt(track, -behind);
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  return {
    x: p.x + nx * lateral,
    y: p.y + ny * lateral,
    angle: p.angle,
    s: wrapS(track, -behind),
    dist: -behind,
  };
}

// Maximum cornering speed (m/s) the road allows at distance s, from curvature
// and the track's grip: v = sqrt(latAccel / |curv|). Used by the AI.
export function cornerSpeed(track, s, latAccel) {
  const c = Math.abs(pointAt(track, s).curv);
  if (c < 1e-5) return Infinity;
  return Math.sqrt((latAccel * track.def.grip) / c);
}
