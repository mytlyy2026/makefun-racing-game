// hud.js — HUD, menus and results, all drawn on the same canvas in screen
// space. Panels sit in the corners, translucent, and never cover the road:
// lap + position top-left, speed top-right, race time bottom-left, the
// minimap bottom-right. Menus and the results sheet are click targets the
// main loop hit-tests.

import { formatTime, formatLap, getStandings, playerLap, LAPS } from './state.js';
import { kmh } from './cars.js';
import { cornerSpeed } from './track.js';

const PANEL = 'rgba(8,10,14,0.66)';
const PANEL_LINE = 'rgba(255,255,255,0.16)';
const ACCENT = '#ff7a1a';
const TEXT = '#f4f1ea';
const MUTED = 'rgba(244,241,234,0.72)';

function panel(g, x, y, w, h, r = 10) {
  g.fillStyle = PANEL;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
  g.strokeStyle = PANEL_LINE;
  g.lineWidth = 1;
  g.stroke();
}

function bar(g, x, y, w, h, frac, color) {
  g.fillStyle = 'rgba(255,255,255,0.14)';
  g.beginPath();
  g.roundRect(x, y, w, h, h / 2);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x, y, Math.max(h, w * Math.max(0, Math.min(1, frac))), h, h / 2);
  g.fill();
}

// The braking zone the player is currently inside, if any. A zone may
// straddle the start line (s0 > s1 after the wrap), so test accordingly.
function brakingZoneAt(track, s) {
  for (const z of track.brakingZones) {
    const inside = z.s0 <= z.s1
      ? (s >= z.s0 && s <= z.s1)
      : (s >= z.s0 || s <= z.s1);
    if (inside) return z;
  }
  return null;
}

// --- in-race HUD -----------------------------------------------------------

export function drawHUD(g, view, race) {
  const { width: W, height: H } = view;
  const player = race.player;
  const standings = getStandings(race);
  const me = standings.find((s) => s.car.isPlayer);
  const lap = playerLap(race);
  const speed = kmh(player);

  g.textBaseline = 'alphabetic';

  // Top-left: lap + position + gaps.
  panel(g, 16, 14, 208, 112);
  g.fillStyle = TEXT;
  g.font = '800 30px sans-serif';
  g.textAlign = 'left';
  g.fillText(`LAP ${lap}/${LAPS}`, 30, 50);
  g.font = '800 22px sans-serif';
  g.fillStyle = ACCENT;
  g.fillText(`P${me.pos}/7`, 30, 82);
  g.font = '15px sans-serif';
  g.fillStyle = MUTED;
  const ahead = standings[me.pos - 2];
  const behind = standings[me.pos];
  g.fillText(ahead ? `▲ ahead ${ahead.gapText.replace('+', '')}s · ${ahead.car.name}` : '▲ leading the race', 30, 105);
  g.fillText(behind ? `▼ behind ${behind.gapText.replace('+', '')}s · ${behind.car.name}` : '▼ no one behind', 30, 121);

  // Top-right: speed, big and colour-shifting with speed.
  const ratio = Math.min(1, speed / 210);
  const speedColor = ratio < 0.55 ? '#f4f1ea' : ratio < 0.8 ? '#ffd23e' : '#ff5a2a';
  panel(g, W - 224, 14, 208, 112);
  g.textAlign = 'right';
  g.fillStyle = speedColor;
  g.font = `800 ${speed > 150 ? 52 : 46}px sans-serif`;
  g.fillText(String(Math.round(speed)), W - 34, 66);
  g.font = '15px sans-serif';
  g.fillStyle = MUTED;
  g.fillText('km/h', W - 34, 88);
  const lapTime = race.time - player.lapStartTime;
  g.textAlign = 'left';
  g.font = '15px monospace';
  g.fillStyle = TEXT;
  g.fillText(`LAP  ${formatLap(lapTime)}`, W - 208, 105);
  g.fillStyle = MUTED;
  g.fillText(`BEST ${formatLap(race.bestLap)}`, W - 208, 121);

  // Bottom-left: total time + track/car.
  panel(g, 16, H - 64, 300, 50);
  g.textAlign = 'left';
  g.font = '15px monospace';
  g.fillStyle = TEXT;
  g.fillText(`TIME ${formatTime(race.time)}`, 30, H - 33);
  g.font = '12px sans-serif';
  g.fillStyle = MUTED;
  g.fillText(`${race.track.name} · ${player.name}`, 30, H - 20);

  // Bottom-right: minimap with the whole circuit shape + car dots.
  drawMinimap(g, W - 216, H - 152, 200, 138, race);

  // Centre-top: countdown lights / banners.
  if (race.phase === 'countdown') {
    const cx = W / 2;
    const cy = 92;
    panel(g, cx - 108, cy - 30, 216, 60);
    for (let i = 0; i < 3; i++) {
      const x = cx - 62 + i * 62;
      const lit = race.lightsLit > i;
      g.fillStyle = lit ? '#ff2e2e' : 'rgba(255,255,255,0.18)';
      g.beginPath();
      g.arc(x, cy, 17, 0, Math.PI * 2);
      g.fill();
      if (lit) {
        g.fillStyle = 'rgba(255,46,46,0.35)';
        g.beginPath();
        g.arc(x, cy, 23, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.fillStyle = TEXT;
    g.font = '800 15px sans-serif';
    g.textAlign = 'center';
    g.fillText('GET READY', cx, cy + 48);
  }
  if (race.phase === 'racing' && race.go && race.time < 1.2) {
    g.fillStyle = '#37d67a';
    g.font = '800 44px sans-serif';
    g.textAlign = 'center';
    g.fillText('GO!', W / 2, 150);
  }
  // Brake cue: inside a braking zone and still above the corner's
  // target speed, say so in small amber type under the centre banner
  // (it never covers the road the player is steering onto).
  if (race.phase === 'racing') {
    const zone = brakingZoneAt(race.track, player.s);
    if (zone) {
      const target = cornerSpeed(race.track, zone.s1, player.def.grip) * 0.97;
      if (Math.abs(player.speed) > target) {
        g.fillStyle = '#ffb02e';
        g.font = '800 22px sans-serif';
        g.textAlign = 'center';
        g.fillText('▼ BRAKE', W / 2, 196);
      }
    }
  }
  if (race.phase === 'racing' && lap === LAPS && race.player.dist > (LAPS - 1) * race.track.length && !race.player.finished) {
    g.fillStyle = ACCENT;
    g.font = '800 26px sans-serif';
    g.textAlign = 'center';
    g.fillText('FINAL LAP', W / 2, 150);
  }
  if (race.phase === 'paused') {
    g.fillStyle = 'rgba(8,10,14,0.6)';
    g.fillRect(0, 0, W, H);
    g.fillStyle = TEXT;
    g.font = '800 40px sans-serif';
    g.textAlign = 'center';
    g.fillText('PAUSED', W / 2, H / 2 - 8);
    g.font = '16px sans-serif';
    g.fillStyle = MUTED;
    g.fillText('P to resume · Enter to restart', W / 2, H / 2 + 26);
  }
  if (race.phase === 'finished') {
    // The results sheet (drawn after this HUD) carries the finish; a
    // separate banner here would sit under its dimming overlay and
    // collide with the sheet's top edge.
  }
}

function drawMinimap(g, x, y, w, h, race) {
  const track = race.track;
  panel(g, x, y, w, h);
  const b = track.bounds;
  const pad = 12;
  const sx = (w - pad * 2) / (b.maxX - b.minX);
  const sy = (h - pad * 2) / (b.maxY - b.minY);
  const s = Math.min(sx, sy);
  const ox = x + (w - (b.maxX - b.minX) * s) / 2;
  const oy = y + (h - (b.maxY - b.minY) * s) / 2;
  const px = (wx) => ox + (wx - b.minX) * s;
  const py = (wy) => oy + (wy - b.minY) * s;
  g.strokeStyle = 'rgba(244,241,234,0.9)';
  g.lineWidth = 3;
  g.beginPath();
  for (let i = 0; i <= track.count; i += 4) {
    const p = track.points[i % track.count];
    if (i === 0) g.moveTo(px(p[0]), py(p[1]));
    else g.lineTo(px(p[0]), py(p[1]));
  }
  g.closePath();
  g.stroke();
  // Start line tick.
  const p0 = track.points[0];
  g.strokeStyle = ACCENT;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(px(p0[0]) - 5, py(p0[1]));
  g.lineTo(px(p0[0]) + 5, py(p0[1]));
  g.stroke();
  for (const car of race.cars) {
    g.fillStyle = car.isPlayer ? '#ffd23e' : car.def.color;
    g.beginPath();
    g.arc(px(car.x), py(car.y), car.isPlayer ? 6 : 4, 0, Math.PI * 2);
    g.fill();
    if (car.isPlayer) {
      g.strokeStyle = '#141414';
      g.lineWidth = 1;
      g.stroke();
    }
  }
}

// --- menus -----------------------------------------------------------------

export function drawMenu(g, view, ui) {
  const { width: W, height: H } = view;
  const cx = W / 2;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';

  g.fillStyle = '#ffd23e';
  g.font = '800 64px sans-serif';
  g.fillText('EMBER CIRCUIT', cx, 108);
  g.fillStyle = MUTED;
  g.font = '18px sans-serif';
  g.fillText('A hand-built top-down racer · 3 laps · 7 cars · brake early, carry speed', cx, 138);

  ui.clickables = [];

  // Car cards.
  g.textAlign = 'left';
  g.fillStyle = TEXT;
  g.font = '800 17px sans-serif';
  g.fillText('CHOOSE YOUR CAR', cx - 420, 178);
  const cardW = 270;
  const cardH = 148;
  ui.cars.forEach((car, i) => {
    const x = cx - 420 + i * (cardW + 15);
    const y = 190;
    const sel = ui.selectedCar === i;
    g.fillStyle = sel ? 'rgba(255,122,26,0.22)' : PANEL;
    g.beginPath();
    g.roundRect(x, y, cardW, cardH, 12);
    g.fill();
    g.strokeStyle = sel ? ACCENT : PANEL_LINE;
    g.lineWidth = sel ? 2.5 : 1;
    g.stroke();
    // Car chip.
    g.fillStyle = car.color;
    g.beginPath();
    g.roundRect(x + 16, y + 16, 54, 26, 6);
    g.fill();
    g.fillStyle = '#fff';
    g.font = '800 15px sans-serif';
    g.fillText(car.name, x + 82, y + 35);
    g.fillStyle = MUTED;
    g.font = '12px sans-serif';
    g.fillText(car.desc, x + 16, y + 62);
    const stats = [
      ['ACCEL', car.accel / 27],
      ['TOP SPEED', car.topSpeed / 58],
      ['GRIP', car.grip / 14.5],
    ];
    stats.forEach(([label, frac], k) => {
      const sy = y + 82 + k * 18;
      g.fillStyle = MUTED;
      g.font = '11px sans-serif';
      g.fillText(label, x + 16, sy + 3);
      bar(g, x + 96, sy - 6, cardW - 116, 9, frac, ACCENT);
    });
    ui.clickables.push({ x, y, w: cardW, h: cardH, action: `car:${i}` });
  });

  // Track cards.
  g.fillStyle = TEXT;
  g.font = '800 17px sans-serif';
  g.fillText('CHOOSE YOUR CIRCUIT', cx - 420, 378);
  ui.tracks.forEach((track, i) => {
    const x = cx - 420 + i * (cardW + 15) * 1.56;
    const y = 390;
    const w = 412;
    const h = 128;
    const sel = ui.selectedTrack === i;
    g.fillStyle = sel ? 'rgba(255,122,26,0.22)' : PANEL;
    g.beginPath();
    g.roundRect(x, y, w, h, 12);
    g.fill();
    g.strokeStyle = sel ? ACCENT : PANEL_LINE;
    g.lineWidth = sel ? 2.5 : 1;
    g.stroke();
    g.fillStyle = TEXT;
    g.font = '800 19px sans-serif';
    g.fillText(track.name, x + 18, y + 32);
    g.fillStyle = ACCENT;
    g.font = '13px sans-serif';
    g.fillText(track.tagline, x + 18, y + 54);
    g.fillStyle = MUTED;
    g.font = '12px sans-serif';
    g.fillText(track.desc, x + 18, y + 76);
    g.fillText(`${(track.length / 1000).toFixed(2)} km · ${track.brakingZones.length} braking zones`, x + 18, y + 98);
    ui.clickables.push({ x, y, w, h, action: `track:${i}` });
  });

  // Start button.
  const bw = 300;
  const bh = 58;
  const bx = cx - bw / 2;
  const by = 548;
  g.fillStyle = ACCENT;
  g.beginPath();
  g.roundRect(bx, by, bw, bh, 12);
  g.fill();
  g.fillStyle = '#141414';
  g.font = '800 24px sans-serif';
  g.textAlign = 'center';
  g.fillText('START RACE  ▶', cx, by + 38);
  ui.clickables.push({ x: bx, y: by, w: bw, h: bh, action: 'start' });

  g.fillStyle = MUTED;
  g.font = '14px sans-serif';
  g.fillText('Drive: ↑↓←→ or WASD · Space handbrake drift · P pause · M mute · Enter start', cx, 640);
  g.fillText('Brake in the red zones — carry speed out of the hairpin.', cx, 664);
  g.fillText('3 laps · first across the line wins · gaps shown live', cx, 688);
}

// --- results ---------------------------------------------------------------

export function drawResults(g, view, race, ui) {
  const { width: W, height: H } = view;
  const r = race.results;
  const cx = W / 2;
  const pw = 520;
  const ph = 560; // tall enough for all 7 classification rows + buttons
  const x = cx - pw / 2;
  const y = H / 2 - ph / 2;
  g.fillStyle = 'rgba(8,10,14,0.45)';
  g.fillRect(0, 0, W, H);
  panel(g, x, y, pw, ph, 16);
  g.textAlign = 'center';
  g.fillStyle = ACCENT;
  g.font = '800 20px sans-serif';
  g.fillText('RACE COMPLETE', cx, y + 40);
  g.fillStyle = TEXT;
  g.font = '800 52px sans-serif';
  g.fillText(`P${r.position} / 7`, cx, y + 100);
  g.font = '16px sans-serif';
  g.fillStyle = MUTED;
  g.fillText(`${race.track.name} · ${race.player.name}`, cx, y + 126);
  g.textAlign = 'left';
  g.font = '17px monospace';
  g.fillStyle = TEXT;
  g.fillText(`TOTAL TIME   ${formatTime(r.totalTime)}`, x + 48, y + 168);
  g.fillText(`BEST LAP     ${formatLap(r.bestLap)}`, x + 48, y + 196);
  r.lapTimes.forEach((t, i) => {
    g.fillStyle = MUTED;
    g.font = '14px monospace';
    g.fillText(`LAP ${i + 1}        ${formatLap(t)}`, x + 48, y + 226 + i * 22);
  });
  // Classification.
  g.fillStyle = TEXT;
  g.font = '800 14px sans-serif';
  g.fillText('CLASSIFICATION', x + 48, y + 316);
  r.standings.forEach((s, i) => {
    const sy = y + 340 + i * 20;
    g.fillStyle = s.isPlayer ? ACCENT : MUTED;
    g.font = '13px monospace';
    g.fillText(`P${s.pos}  ${s.name.padEnd(9, ' ')} ${s.totalTime != null ? formatTime(s.totalTime) : '—'}  ${s.gap}`, x + 48, sy);
  });
  // Buttons.
  ui.clickables = [];
  const bw = 200;
  const bh = 46;
  const by = y + ph - 66;
  g.fillStyle = ACCENT;
  g.beginPath();
  g.roundRect(cx - bw - 12, by, bw, bh, 10);
  g.fill();
  g.fillStyle = '#141414';
  g.font = '800 17px sans-serif';
  g.textAlign = 'center';
  g.fillText('RACE AGAIN', cx - 12 - bw / 2, by + 30);
  ui.clickables.push({ x: cx - bw - 12, y: by, w: bw, h: bh, action: 'restart' });
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.beginPath();
  g.roundRect(cx + 12, by, bw, bh, 10);
  g.fill();
  g.fillStyle = TEXT;
  g.fillText('CHANGE CAR / TRACK', cx + 12 + bw / 2, by + 30);
  ui.clickables.push({ x: cx + 12, y: by, w: bw, h: bh, action: 'menu' });
}
