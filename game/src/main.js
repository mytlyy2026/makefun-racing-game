// main.js — wiring for Ember Circuit: canvas + loop + menus + shots.
// Logical view is 1280x800, letterboxed to the window. The loop runs the
// race on a fixed 1/60 s step; shot mode (?shot=…&seed=1) builds one
// deterministic scene and freezes it, so the same URL renders the same
// frame every time.

import { buildTracks, pointAt } from './track.js';
import { PLAYER_CARS, AI_CARS } from './cars.js';
import { createRace, stepRace, playerLap, LAPS, mulberry32 } from './state.js';
import { aiInput } from './ai.js';
import { buildTrackLayer, renderFrame, createEffects, updateEffects } from './render.js';
import { drawHUD, drawMenu, drawResults } from './hud.js';
import { AudioEngine } from './audio.js';
import { createInput } from './input.js';
import { setupShot, overviewCamera } from './shots.js';

const VIEW_W = 1280;
const VIEW_H = 800;
const STEP = 1 / 60;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const shotSeed = Number(params.get('seed') || '1') || 1;

const game = {
  tracks: buildTracks(),
  layers: [],
  race: null,
  fx: createEffects(),
  audio: new AudioEngine(),
  shot: shotName,
  shotCamera: null,
  view: { width: VIEW_W, height: VIEW_H, camera: { x: 0, y: 0, zoom: 0.6 } },
  ui: {
    selectedCar: 0,
    selectedTrack: 0,
    cars: PLAYER_CARS,
    tracks: null, // filled after buildTracks (needs length + zones)
    clickables: [],
  },
  mode: 'menu', // 'menu' | 'race'
  muted: false,
  shotReady: false,
  // Seeded particle RNG in shot mode so a scene renders identically on
  // every load; live play uses Math.random.
  rand: shotName ? mulberry32(shotSeed * 7919 + 13) : Math.random,
};
game.layers = game.tracks.map((t) => buildTrackLayer(t));
game.ui.tracks = game.tracks;
game.updateFx = (frame, dt) => updateEffects(game.race, game.fx, frame, dt, game.rand);

// --- canvas sizing: letterboxed 1280x800, capped devicePixelRatio 2 ---
let dpr = 1;
let scale = 1;
let offsetX = 0;
let offsetY = 0;
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  scale = Math.min(w / VIEW_W, h / VIEW_H);
  offsetX = (w - VIEW_W * scale) / 2;
  offsetY = (h - VIEW_H * scale) / 2;
  game.view.width = VIEW_W;
  game.view.height = VIEW_H;
}
window.addEventListener('resize', resize);
resize();

// Base fill for the whole canvas, before the letterboxed view is drawn:
// at a 16:9 window the 1280x800 view leaves side bars, and the track
// layer only paints world content there — past the layer edge the canvas
// stayed transparent, so the body #0e1116 showed through as a black
// band (most visible under the finish screen, whose dim only covers the
// view rect). In a race the bars read as grass; in the menu they stay dark.
function paintBase() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = game.mode === 'race' && game.race ? game.race.track.def.colors.grass : '#0e1116';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

const input = createInput(canvas, (cx, cy) => ({
  x: (cx - offsetX) / scale,
  y: (cy - offsetY) / scale,
}));

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function startRace() {
  game.audio.ensure();
  game.race = createRace(
    game.tracks[game.ui.selectedTrack],
    PLAYER_CARS[game.ui.selectedCar],
    AI_CARS,
    1,
  );
  game.fx = createEffects();
  game.mode = 'race';
  game.shotCamera = null;
  setStatus(`Racing ${game.race.track.name} in the ${game.race.player.name}. 3 laps.`);
}

function backToMenu() {
  game.mode = 'menu';
  game.race = null;
  game.shotCamera = null;
  setStatus('Ember Circuit menu.');
}

function handleAction(action) {
  if (action === 'mute') {
    game.muted = !game.muted;
    game.audio.setMuted(game.muted);
    return;
  }
  if (game.mode === 'menu') {
    if (action === 'enter') startRace();
    return;
  }
  const race = game.race;
  if (!race) return;
  if (action === 'pause' && (race.phase === 'racing' || race.phase === 'paused')) {
    race.phase = race.phase === 'paused' ? 'racing' : 'paused';
    return;
  }
  if (action === 'enter') {
    if (race.phase === 'finished') startRace();
    else if (race.phase === 'paused') race.phase = 'racing';
  }
}

function handleClick(x, y) {
  game.audio.ensure();
  const clickables = game.ui.clickables;
  for (const c of clickables) {
    if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) {
      const [kind, idx] = c.action.split(':');
      if (kind === 'car') game.ui.selectedCar = Number(idx);
      else if (kind === 'track') game.ui.selectedTrack = Number(idx);
      else if (kind === 'start' || kind === 'restart') startRace();
      else if (kind === 'menu') backToMenu();
      return;
    }
  }
}

// --- camera ---
function updateCamera(dt) {
  const view = game.view;
  const race = game.race;
  if (game.shotCamera) {
    view.camera = game.shotCamera;
    return;
  }
  if (game.mode === 'menu') {
    view.camera = overviewCamera(view, game.tracks[game.ui.selectedTrack]);
    return;
  }
  if (!race) return;
  const p = race.player;
  const speedRatio = Math.min(1, Math.abs(p.speed) / p.def.topSpeed);
  // Close enough that the cars read (a 4.6 m car is ~16 px), far enough
  // to see ~180 m of road ahead for braking. (The old 0.85 zoom made
  // every car a 4 px dot and showed black void past the layer edge.)
  let targetZoom = 3.6 - speedRatio * 0.5;
  let tx = p.x + p.vx * 0.32;
  let ty = p.y + p.vy * 0.32;
  if (race.phase === 'countdown') {
    targetZoom = 2.6; // grid + start line in view while the lights run
    tx = p.x;
    ty = p.y;
  }
  const cam = view.camera;
  const k = Math.min(1, dt * 4.5);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  cam.zoom += (targetZoom - cam.zoom) * Math.min(1, dt * 2.5);
}

// --- frame ---
let lastLights = 0;
function frame(now) {
  const dt = STEP;
  const { actions, click } = input.drainActions();
  for (const a of actions) {
    if (a === 'click' && click) handleClick(click.x, click.y);
    else handleAction(a);
  }

  const race = game.race;
  if (game.mode === 'race' && race) {
    if (race.phase === 'racing') {
      const playerInput = input.readPlayerInput();
      const f = stepRace(race, playerInput, dt);
      updateEffects(race, game.fx, f, dt);
      if (f.wall) game.audio.thud();
      if (f.bump) game.audio.thud();
      if (race.phase === 'finished') game.audio.fanfare();
      const speedRatio = Math.min(1, Math.abs(race.player.speed) / race.player.def.topSpeed);
      game.audio.update(speedRatio, playerInput.throttle, race.player.drifting, true);
    } else if (race.phase === 'countdown') {
      const f = stepRace(race, { throttle: 0, brake: 0, steer: 0, handbrake: false }, dt);
      if (race.lightsLit !== lastLights) {
        game.audio.countdownBeep(race.lightsLit);
        lastLights = race.lightsLit;
      }
      if (race.go) game.audio.countdownBeep(3);
      game.audio.update(0, 0, false, false);
    } else {
      game.audio.update(0, 0, false, false);
    }
  }

  updateCamera(dt);

  // --- draw ---
  paintBase();
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);
  ctx.fillStyle = '#0e1116';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (game.mode === 'menu') {
    const layer = game.layers[game.ui.selectedTrack];
    const cam = game.view.camera;
    ctx.save();
    ctx.translate(VIEW_W / 2, VIEW_H / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    ctx.drawImage(layer.canvas, layer.ox / layer.scale, layer.oy / layer.scale, layer.w / layer.scale, layer.h / layer.scale);
    ctx.restore();
    ctx.fillStyle = 'rgba(8,10,14,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawMenu(ctx, game.view, game.ui);
  } else if (race) {
    const layer = game.layers[game.tracks.indexOf(race.track)];
    renderFrame(ctx, game.view, race, game.fx, layer, dt);
    drawHUD(ctx, game.view, race);
    if (race.phase === 'finished' && race.results) {
      drawResults(ctx, game.view, race, game.ui);
    }
  }
}

// --- shot mode: build once, freeze, render the same frame forever ---
if (shotName) {
  const race = setupShot(game, shotName, shotSeed);
  if (race) {
    game.mode = 'race';
    game.shotReady = true;
    setStatus(`Ember Circuit shot: ${shotName}.`);
    updateCamera(1);
    // Render once per animation frame (same frozen state) so resizes work.
    const loop = () => {
      paintBase();
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);
      ctx.fillStyle = '#0e1116';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      const layer = game.layers[game.tracks.indexOf(game.race.track)];
      renderFrame(ctx, game.view, game.race, game.fx, layer, STEP);
      drawHUD(ctx, game.view, game.race);
      if (game.race.phase === 'finished' && game.race.results) {
        drawResults(ctx, game.view, game.race, game.ui);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  } else {
    setStatus(`Unknown shot: ${shotName}.`);
  }
} else {
  // --- live mode ---
  let last = performance.now();
  let acc = 0;
  const loop = (now) => {
    acc += Math.min(0.1, (now - last) / 1000);
    last = now;
    while (acc >= STEP) {
      frame(now);
      acc -= STEP;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

// Debug/test handle: lets a headless check read the live state and drive
// the race (countdown, laps, finish) without waiting out a whole race.
window.__ember = game;
game.debug = { createRace, stepRace, aiInput, pointAt, PLAYER_CARS, AI_CARS };
