// The renderer for Sunset Ridge Grand Prix: a pseudo-3D road drawn on a plain
// 2D canvas. The sky is a sunset gradient with a low sun and two mountain
// ridges that slide with the bends; the road is a ribbon of projected
// segments with kerbs, lane dashes and desert on either side; rivals, palms,
// billboards and the chequered gantry are sprites scaled by the same
// projection. The HUD, the title screen and the results are drawn on top, so
// every screenshot shows the whole game at a glance.

import { DRAW_DISTANCE, PALETTE, ROAD_WIDTH, RUMBLE_LENGTH, SEGMENT_LENGTH, segmentAt, segmentPercent } from './track.js';
import { DISPLAY_TOP_SPEED } from './cars.js';
import { makeRng } from './rng.js';

const CAMERA_HEIGHT = 1050;
const FIELD_OF_VIEW = 100;
const CAMERA_DEPTH = 1 / Math.tan(((FIELD_OF_VIEW / 2) * Math.PI) / 180);
const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH;
const SPRITE_HEIGHTS = { palm: 6200, cactus: 3200, rock: 1900, billboard: 5200, gantry: 7800 };

const FONT = '"Arial Black", "Segoe UI", Arial, sans-serif';
const BODY_FONT = '"Segoe UI", Arial, sans-serif';

/** Precompute two jagged mountain ridges from the seed, for parallax. */
export function makeRidges(seed) {
  const rng = makeRng(seed + 977);
  const ridge = (points, minH, maxH) => {
    const heights = [];
    for (let i = 0; i < points; i += 1) heights.push(rng.range(minH, maxH));
    return heights;
  };
  return { far: ridge(26, 0.04, 0.13), near: ridge(34, 0.07, 0.2) };
}

/** Project one world point into screen space, from the camera's position. */
function projectPoint(p, camX, camY, camZ, width, height) {
  const relZ = p.z - camZ;
  const scale = CAMERA_DEPTH / Math.max(1, relZ);
  return {
    x: Math.round(width / 2 + scale * (p.x - camX) * (width / 2)),
    y: Math.round(height / 2 - scale * (p.y - camY) * (height / 2)),
    w: Math.round(scale * ROAD_WIDTH * (width / 2)),
    scale,
    z: relZ,
  };
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function drawRidge(ctx, heights, width, horizonY, offset, color) {
  const points = heights.length;
  const step = width / (points - 1);
  const shift = ((offset % step) + step) % step;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-step, horizonY + 2);
  for (let i = 0; i < points; i += 1) {
    ctx.lineTo(i * step - shift, horizonY - heights[i] * width * 0.55);
  }
  ctx.lineTo(width + step, horizonY + 2);
  ctx.closePath();
  ctx.fill();
}

function drawSky(ctx, width, height, skyOffset, ridges) {
  const horizonY = Math.round(height * 0.46);
  // Sand under the horizon first: the road's far end never quite reaches the
  // horizon line, and bare canvas would show through as a dark strip.
  ctx.fillStyle = PALETTE.sandDark;
  ctx.fillRect(0, horizonY, width, height - horizonY);
  const gradient = ctx.createLinearGradient(0, 0, 0, horizonY + 4);
  gradient.addColorStop(0, '#241047');
  gradient.addColorStop(0.42, '#7c2d5e');
  gradient.addColorStop(0.78, '#e2603f');
  gradient.addColorStop(1, '#ffb347');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, horizonY + 4);
  // The far ridge first, then the low sun sitting between the two ridges,
  // then the near ridge — so the sun stays visible instead of hiding behind
  // the mountains.
  drawRidge(ctx, ridges.far, width, horizonY, skyOffset * 0.35, '#5b2a63');
  const sunX = Math.round(width * 0.72);
  const sunY = horizonY - Math.round(height * 0.13);
  const sunR = Math.round(height * 0.085);
  const glow = ctx.createRadialGradient(sunX, sunY, sunR * 0.2, sunX, sunY, sunR * 2.6);
  glow.addColorStop(0, 'rgba(255, 214, 130, 0.85)');
  glow.addColorStop(0.35, 'rgba(255, 150, 80, 0.35)');
  glow.addColorStop(1, 'rgba(255, 150, 80, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - sunR * 3, sunY - sunR * 3, sunR * 6, sunR * 6);
  ctx.fillStyle = '#ffd682';
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.fill();
  drawRidge(ctx, ridges.near, width, horizonY, skyOffset * 0.8, '#3c1d4e');
  return horizonY;
}

function drawPalm(ctx, x, y, w, variant) {
  const h = w * 1.15;
  ctx.strokeStyle = '#6b4226';
  ctx.lineWidth = Math.max(2, w * 0.09);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + w * 0.12, y - h * 0.6, x + w * 0.05, y - h);
  ctx.stroke();
  ctx.fillStyle = variant === 0 ? '#2f7d32' : '#3d8b40';
  const topX = x + w * 0.05;
  const topY = y - h;
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI * (0.15 + i * 0.14)) + (variant === 1 ? 0.3 : 0);
    const len = w * (0.75 + (i % 2) * 0.2);
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.quadraticCurveTo(
      topX + Math.cos(angle) * len * 0.6, topY - Math.sin(angle) * len * 0.5 - h * 0.12,
      topX + Math.cos(angle) * len, topY - Math.sin(angle) * len * 0.4 + h * 0.16,
    );
    ctx.quadraticCurveTo(
      topX + Math.cos(angle) * len * 0.5, topY - Math.sin(angle) * len * 0.25 + h * 0.08,
      topX, topY,
    );
    ctx.fill();
  }
  ctx.fillStyle = '#8d5a2b';
  ctx.beginPath();
  ctx.arc(topX - w * 0.06, topY + h * 0.03, w * 0.09, 0, Math.PI * 2);
  ctx.arc(topX + w * 0.07, topY + h * 0.05, w * 0.08, 0, Math.PI * 2);
  ctx.fill();
}

function drawCactus(ctx, x, y, w, variant) {
  const h = w * 1.5;
  ctx.fillStyle = variant === 2 ? '#2e7d32' : '#388e3c';
  const trunkW = w * 0.34;
  ctx.fillRect(x - trunkW / 2, y - h, trunkW, h);
  ctx.beginPath();
  ctx.arc(x, y - h, trunkW / 2, Math.PI, 0);
  ctx.fill();
  const armY = y - h * (variant === 0 ? 0.55 : 0.68);
  const armLen = w * 0.42;
  ctx.fillRect(x - trunkW / 2 - armLen, armY, armLen + trunkW / 2, w * 0.22);
  ctx.fillRect(x - trunkW / 2 - armLen, armY - h * 0.22, w * 0.22, h * 0.22 + w * 0.22);
  ctx.fillRect(x + trunkW / 2, armY + h * 0.08, armLen, w * 0.2);
  ctx.fillRect(x + trunkW / 2 + armLen - w * 0.22, armY - h * 0.12, w * 0.22, h * 0.2 + w * 0.2);
}

function drawRock(ctx, x, y, w) {
  ctx.fillStyle = '#8d6e63';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.5, y);
  ctx.lineTo(x - w * 0.32, y - w * 0.42);
  ctx.lineTo(x + w * 0.08, y - w * 0.62);
  ctx.lineTo(x + w * 0.48, y - w * 0.28);
  ctx.lineTo(x + w * 0.5, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.32, y - w * 0.42);
  ctx.lineTo(x + w * 0.08, y - w * 0.62);
  ctx.lineTo(x + w * 0.2, y - w * 0.3);
  ctx.lineTo(x - w * 0.1, y - w * 0.22);
  ctx.closePath();
  ctx.fill();
}

function drawBillboard(ctx, x, y, w, text, variant) {
  const boardW = w * 2.4;
  const boardH = w * 0.95;
  const top = y - w * 1.5;
  ctx.fillStyle = '#4e342e';
  ctx.fillRect(x - w * 0.12, top + boardH * 0.5, w * 0.1, w * 1.0);
  ctx.fillRect(x + w * 0.02, top + boardH * 0.5, w * 0.1, w * 1.0);
  const colors = ['#ff7043', '#29b6f6', '#ffee58'];
  ctx.fillStyle = colors[variant] || colors[0];
  ctx.fillRect(x - boardW / 2, top, boardW, boardH);
  ctx.strokeStyle = '#3e2723';
  ctx.lineWidth = Math.max(2, w * 0.05);
  ctx.strokeRect(x - boardW / 2, top, boardW, boardH);
  ctx.fillStyle = '#263238';
  ctx.font = `900 ${Math.max(9, Math.round(boardH * 0.42))}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, top + boardH * 0.52);
}

function drawGantry(ctx, x, y, w) {
  const top = y - w * 1.05;
  const postW = w * 0.09;
  ctx.fillStyle = '#37474f';
  ctx.fillRect(x - w - postW / 2, top, postW, w * 1.05);
  ctx.fillRect(x + w - postW / 2, top, postW, w * 1.05);
  const squares = 14;
  const cell = (w * 2) / squares;
  for (let i = 0; i < squares; i += 1) {
    for (let r = 0; r < 2; r += 1) {
      ctx.fillStyle = (i + r) % 2 === 0 ? '#111111' : '#f5f5f5';
      ctx.fillRect(x - w + i * cell, top + r * cell, cell, cell);
    }
  }
  ctx.fillStyle = '#ff7a1a';
  ctx.font = `900 ${Math.max(10, Math.round(cell * 1.1))}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FINISH', x, top + cell * 2 + cell * 0.9);
}

/** One roadside prop, drawn at its segment's projected position. */
function drawSprite(ctx, sprite, screen, width, height) {
  const worldOffset = sprite.offset * ROAD_WIDTH;
  const x = screen.x + screen.scale * worldOffset * (width / 2);
  const y = screen.y;
  const w = screen.scale * (sprite.kind === 'gantry' ? ROAD_WIDTH : 900) * (width / 2);
  if (x < -w * 2 || x > width + w * 2 || w < 2) return;
  const kind = sprite.kind;
  if (kind === 'palm') drawPalm(ctx, x, y, w * 0.9, sprite.variant);
  else if (kind === 'cactus') drawCactus(ctx, x, y, w * 0.7, sprite.variant);
  else if (kind === 'rock') drawRock(ctx, x, y, w * 0.8);
  else if (kind === 'billboard') drawBillboard(ctx, x, y, w * 0.55, sprite.text || '', sprite.variant);
  else if (kind === 'gantry') drawGantry(ctx, x, y, screen.w);
  void height;
}

/**
 * A car seen from behind: wide haunches, a spoiler, a dark rear window, lit
 * tail lights and exhausts. `steer` leans it into the corner; `nitro` adds
 * flame. The same drawing serves the player's car and the rivals, at any size.
 */
export function drawCar(ctx, x, y, w, color, trim, steer, nitro, isPlayer) {
  const h = w * 0.52;
  const lean = Math.max(-1, Math.min(1, steer || 0)) * w * 0.045;
  ctx.save();
  ctx.translate(x + lean, y);
  // Shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.52, h * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wheels.
  ctx.fillStyle = '#16161c';
  ctx.fillRect(-w * 0.52, -h * 0.42, w * 0.14, h * 0.42);
  ctx.fillRect(w * 0.38, -h * 0.42, w * 0.14, h * 0.42);
  // Body: haunches, deck and nose taper, in the car's colour.
  const body = ctx.createLinearGradient(0, -h, 0, 0);
  body.addColorStop(0, color);
  body.addColorStop(1, shade(color, -0.35));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-w * 0.5, 0);
  ctx.lineTo(-w * 0.46, -h * 0.62);
  ctx.quadraticCurveTo(-w * 0.34, -h * 0.86, 0, -h * 0.86);
  ctx.quadraticCurveTo(w * 0.34, -h * 0.86, w * 0.46, -h * 0.62);
  ctx.lineTo(w * 0.5, 0);
  ctx.quadraticCurveTo(w * 0.3, h * 0.06, 0, h * 0.06);
  ctx.quadraticCurveTo(-w * 0.3, h * 0.06, -w * 0.5, 0);
  ctx.fill();
  // Rear window.
  ctx.fillStyle = '#1b2436';
  ctx.beginPath();
  ctx.moveTo(-w * 0.3, -h * 0.62);
  ctx.lineTo(-w * 0.22, -h * 0.82);
  ctx.lineTo(w * 0.22, -h * 0.82);
  ctx.lineTo(w * 0.3, -h * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.beginPath();
  ctx.moveTo(-w * 0.26, -h * 0.66);
  ctx.lineTo(-w * 0.2, -h * 0.8);
  ctx.lineTo(-w * 0.08, -h * 0.8);
  ctx.lineTo(-w * 0.16, -h * 0.66);
  ctx.closePath();
  ctx.fill();
  // Spoiler.
  ctx.fillStyle = shade(color, -0.25);
  ctx.fillRect(-w * 0.54, -h * 1.02, w * 1.08, h * 0.1);
  ctx.fillRect(-w * 0.54, -h * 1.02, w * 0.06, h * 0.3);
  ctx.fillRect(w * 0.48, -h * 1.02, w * 0.06, h * 0.3);
  // Trim stripe and tail lights.
  ctx.fillStyle = trim;
  ctx.fillRect(-w * 0.42, -h * 0.3, w * 0.84, h * 0.05);
  ctx.fillStyle = '#ff2d2d';
  ctx.fillRect(-w * 0.44, -h * 0.22, w * 0.26, h * 0.1);
  ctx.fillRect(w * 0.18, -h * 0.22, w * 0.26, h * 0.1);
  ctx.fillStyle = 'rgba(255, 60, 60, 0.45)';
  ctx.fillRect(-w * 0.46, -h * 0.24, w * 0.3, h * 0.14);
  ctx.fillRect(w * 0.16, -h * 0.24, w * 0.3, h * 0.14);
  // Exhausts, with flame while the nitro burns.
  ctx.fillStyle = '#9aa0a6';
  ctx.beginPath();
  ctx.arc(-w * 0.14, -h * 0.04, w * 0.045, 0, Math.PI * 2);
  ctx.arc(w * 0.14, -h * 0.04, w * 0.045, 0, Math.PI * 2);
  ctx.fill();
  if (nitro) {
    ctx.fillStyle = '#ff9d00';
    ctx.beginPath();
    ctx.moveTo(-w * 0.2, -h * 0.02);
    ctx.lineTo(-w * 0.08, -h * 0.02);
    ctx.lineTo(-w * 0.14, h * (0.28 + Math.random() * 0.12));
    ctx.closePath();
    ctx.moveTo(w * 0.08, -h * 0.02);
    ctx.lineTo(w * 0.2, -h * 0.02);
    ctx.lineTo(w * 0.14, h * (0.28 + Math.random() * 0.12));
    ctx.closePath();
    ctx.fill();
  }
  if (isPlayer) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = `900 ${Math.max(9, Math.round(w * 0.09))}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('YOU', 0, -h * 1.14);
  }
  ctx.restore();
}

/** Darken (negative) or lighten (positive) a #rrggbb colour by a fraction. */
function shade(hex, amount) {
  const num = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + 255 * amount));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + 255 * amount));
  const b = Math.max(0, Math.min(255, (num & 255) + 255 * amount));
  return `rgb(${r | 0}, ${g | 0}, ${b | 0})`;
}

/** Format a lap time in seconds as m:ss.cc. */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.--';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(2).padStart(5, '0')}`;
}

function panel(ctx, x, y, w, h, alpha = 0.72) {
  ctx.fillStyle = `rgba(12, 10, 26, ${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** The heads-up display: lap, position, speed, nitro and lap times. */
function drawHud(ctx, state, width, height) {
  const pad = Math.round(width * 0.014);
  ctx.textBaseline = 'alphabetic';
  // Top left: lap and position.
  panel(ctx, pad, pad, Math.round(width * 0.17), Math.round(height * 0.115));
  ctx.fillStyle = '#ffb347';
  ctx.font = `900 ${Math.round(height * 0.038)}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(state.lap, state.totalLaps)}/${state.totalLaps}`, pad + 14, pad + Math.round(height * 0.048));
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(height * 0.032)}px ${FONT}`;
  ctx.fillText(`POS ${state.position}/6`, pad + 14, pad + Math.round(height * 0.092));
  // Top right: speed and nitro.
  const speedW = Math.round(width * 0.17);
  panel(ctx, width - pad - speedW, pad, speedW, Math.round(height * 0.115));
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(height * 0.058)}px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(state.player.speed * (DISPLAY_TOP_SPEED / 12400))}`, width - pad - 16, pad + Math.round(height * 0.062));
  ctx.fillStyle = '#ffb347';
  ctx.font = `700 ${Math.round(height * 0.02)}px ${BODY_FONT}`;
  ctx.fillText('km/h', width - pad - 16, pad + Math.round(height * 0.096));
  const barX = width - pad - speedW + 14;
  const barY = pad + Math.round(height * 0.1);
  const barW = speedW - 28;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.fillRect(barX, barY, barW, 7);
  ctx.fillStyle = state.player.nitro > 25 ? '#29b6f6' : '#ff7043';
  ctx.fillRect(barX, barY, barW * Math.max(0, Math.min(1, state.player.nitro / 100)), 7);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.round(height * 0.016)}px ${BODY_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('NITRO [SPACE]', barX, barY - 5);
  // Bottom left: lap times.
  panel(ctx, pad, height - pad - Math.round(height * 0.115), Math.round(width * 0.21), Math.round(height * 0.115));
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.round(height * 0.021)}px ${BODY_FONT}`;
  ctx.textAlign = 'left';
  const lineH = Math.round(height * 0.03);
  const baseY = height - pad - Math.round(height * 0.085);
  ctx.fillText(`CURRENT  ${formatTime(state.raceTime - state.lapStart)}`, pad + 14, baseY);
  ctx.fillText(`LAST        ${formatTime(state.lapTimes[state.lapTimes.length - 1])}`, pad + 14, baseY + lineH);
  ctx.fillStyle = '#ffb347';
  ctx.fillText(`BEST       ${formatTime(state.bestLap)}`, pad + 14, baseY + lineH * 2);
  // Bottom right: controls hint.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.font = `700 ${Math.round(height * 0.018)}px ${BODY_FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText('← → steer · ↑ accelerate · ↓ brake · SPACE nitro · P pause · M mute', width - pad, height - pad - 6);
}

function bigCenterText(ctx, text, y, size, color, width) {
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size * 0.12);
  ctx.strokeStyle = 'rgba(20, 8, 32, 0.85)';
  ctx.strokeText(text, width / 2, y);
  ctx.fillStyle = color;
  ctx.fillText(text, width / 2, y);
}

function drawTitle(ctx, state, width, height) {
  ctx.fillStyle = 'rgba(16, 8, 30, 0.45)';
  ctx.fillRect(0, 0, width, height);
  bigCenterText(ctx, 'SUNSET RIDGE', height * 0.3, Math.round(height * 0.11), '#ffd682', width);
  bigCenterText(ctx, 'GRAND PRIX', height * 0.42, Math.round(height * 0.075), '#ff7a1a', width);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.round(height * 0.026)}px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('Ember Coast Circuit  ·  3 laps  ·  6 cars  ·  nitro on SPACE', width / 2, height * 0.54);
  ctx.font = `900 ${Math.round(height * 0.034)}px ${FONT}`;
  ctx.fillStyle = '#7dff9e';
  ctx.fillText('PRESS ENTER OR CLICK TO RACE', width / 2, height * 0.63);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.font = `700 ${Math.round(height * 0.02)}px ${BODY_FONT}`;
  ctx.fillText('Steer with ← → or A / D  ·  ↑ / W accelerate  ·  ↓ / S brake  ·  P pause  ·  R restart', width / 2, height * 0.72);
  ctx.fillText('Stay on the asphalt: the sand slows you down. Slipstream past all five rivals to win.', width / 2, height * 0.77);
}

function drawCountdown(ctx, state, width, height) {
  const shown = state.countdown > 0.2 ? `${Math.ceil(state.countdown)}` : 'GO!';
  bigCenterText(ctx, shown, height * 0.42, Math.round(height * 0.2), state.countdown > 0.2 ? '#ffd682' : '#7dff9e', width);
}

function drawPaused(ctx, width, height) {
  ctx.fillStyle = 'rgba(16, 8, 30, 0.55)';
  ctx.fillRect(0, 0, width, height);
  bigCenterText(ctx, 'PAUSED', height * 0.42, Math.round(height * 0.09), '#ffffff', width);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.font = `700 ${Math.round(height * 0.024)}px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('Press P to keep racing  ·  R to restart', width / 2, height * 0.54);
}

function drawResults(ctx, state, width, height) {
  ctx.fillStyle = 'rgba(16, 8, 30, 0.5)';
  ctx.fillRect(0, 0, width, height);
  const panelW = Math.round(width * 0.46);
  const panelH = Math.round(height * 0.52);
  panel(ctx, (width - panelW) / 2, height * 0.2, panelW, panelH, 0.85);
  const cx = width / 2;
  bigCenterText(ctx, state.position === 1 ? 'YOU WIN!' : 'RACE COMPLETE', height * 0.28, Math.round(height * 0.055), state.position === 1 ? '#7dff9e' : '#ffd682', width);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(height * 0.032)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`FINISHED ${ordinal(state.position)} OF 6`, cx, height * 0.37);
  ctx.font = `700 ${Math.round(height * 0.024)}px ${BODY_FONT}`;
  ctx.textAlign = 'left';
  const left = (width - panelW) / 2 + 28;
  const lines = [
    `Total time   ${formatTime(state.raceTime)}`,
    `Best lap      ${formatTime(state.bestLap)}`,
    ...state.lapTimes.map((lap, i) => `Lap ${i + 1}         ${formatTime(lap)}`),
  ];
  lines.forEach((line, i) => {
    ctx.fillText(line, left, height * 0.44 + i * Math.round(height * 0.038));
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7dff9e';
  ctx.font = `900 ${Math.round(height * 0.026)}px ${FONT}`;
  ctx.fillText('PRESS R TO RACE AGAIN', cx, height * 0.2 + panelH - Math.round(height * 0.035));
}

function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

/**
 * Draw one frame of the race: sky, road, sprites, cars, particles, then the
 * HUD and any screen overlay. `state` is the live race object main.js owns.
 */
export function render(ctx, state, ridges) {
  const { width, height } = state;
  const track = state.track;
  const player = state.player;
  const horizonY = drawSky(ctx, width, height, state.skyOffset, ridges);

  const baseSegment = segmentAt(track, player.z);
  const basePercent = segmentPercent(track, player.z);
  const playerY = baseSegment.p1.y + (baseSegment.p2.y - baseSegment.p1.y) * basePercent;
  const camX = player.x * ROAD_WIDTH;
  const camY = playerY + CAMERA_HEIGHT;
  const camZ = player.z - PLAYER_Z;

  // First pass, near to far: project every segment, draw the road, remember
  // the highest screen line drawn so far so hills hide what is behind them.
  const projected = new Array(DRAW_DISTANCE);
  let maxY = height;
  let x = 0;
  let dx = -(baseSegment.curve * basePercent);
  for (let n = 0; n < DRAW_DISTANCE; n += 1) {
    const segment = track.segments[(baseSegment.index + n) % track.length];
    const looped = segment.index < baseSegment.index;
    const zOffset = looped ? track.totalLength : 0;
    const p1 = projectPoint(
      { x: x, y: segment.p1.y, z: segment.p1.z + zOffset },
      camX, camY, camZ, width, height,
    );
    const p2 = projectPoint(
      { x: x + dx, y: segment.p2.y, z: segment.p2.z + zOffset },
      camX, camY, camZ, width, height,
    );
    x += dx;
    dx += segment.curve;
    projected[n] = { segment, p1, p2 };
    segment.clip = maxY;
    segment.fog = 1 - Math.pow(1 - n / DRAW_DISTANCE, 2);
    if (p1.z <= CAMERA_DEPTH || p2.y >= p1.y || p2.y >= maxY) continue;
    const alternate = Math.floor(segment.index / RUMBLE_LENGTH) % 2 === 0;
    polygon(ctx, 0, p1.y, width, p1.y, width, p2.y, 0, p2.y, alternate ? PALETTE.sandLight : PALETTE.sandDark);
    polygon(ctx, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y, alternate ? PALETTE.roadLight : PALETTE.roadDark);
    const kerbW1 = Math.max(1, Math.round(p1.w * 0.045));
    const kerbW2 = Math.max(1, Math.round(p2.w * 0.045));
    polygon(ctx, p1.x - p1.w - kerbW1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - kerbW2, p2.y, alternate ? PALETTE.kerbLight : PALETTE.kerbDark);
    polygon(ctx, p1.x + p1.w + kerbW1, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x + p2.w + kerbW2, p2.y, alternate ? PALETTE.kerbLight : PALETTE.kerbDark);
    if (alternate) {
      const laneW1 = Math.max(1, Math.round(p1.w * 0.012));
      const laneW2 = Math.max(1, Math.round(p2.w * 0.012));
      polygon(ctx, p1.x - laneW1, p1.y, p1.x + laneW1, p1.y, p2.x + laneW2, p2.y, p2.x - laneW2, p2.y, PALETTE.lane);
    }
    if (segment.fog > 0.02) {
      ctx.fillStyle = `${PALETTE.fog}${(segment.fog * 0.5).toFixed(3)})`;
      ctx.fillRect(0, p2.y, width, p1.y - p2.y);
    }
    maxY = p1.y;
  }

  // Second pass, far to near: sprites and rival cars, so nearer ones overlap.
  for (let n = DRAW_DISTANCE - 1; n >= 0; n -= 1) {
    const entry = projected[n];
    if (!entry) continue;
    const { segment, p1 } = entry;
    if (p1.z <= CAMERA_DEPTH) continue;
    for (const sprite of segment.sprites) {
      if (sprite.kind === 'gantry' && p1.y >= segment.clip) continue;
      drawSprite(ctx, sprite, p1, width, height);
    }
    for (const car of segment.cars) {
      const relZ = ((car.z - player.z) % track.totalLength + track.totalLength) % track.totalLength;
      if (relZ < 1 || relZ > DRAW_DISTANCE * SEGMENT_LENGTH) continue;
      // A car just past the line while the player is just before it needs its
      // z lifted by one lap, or the projection would put it behind the camera.
      const carZ = car.z < player.z ? car.z + track.totalLength : car.z;
      const carPoint = projectPoint(
        { x: car.offset * ROAD_WIDTH, y: segment.p1.y, z: carZ },
        camX, camY, camZ, width, height,
      );
      // The car sits on its own segment's projected centre line, offset
      // sideways by its lane position.
      const cx = p1.x + p1.scale * (car.offset * ROAD_WIDTH) * (width / 2);
      const carW = Math.max(3, carPoint.scale * 520 * (width / 2));
      if (carPoint.y < segment.clip && carW > 2) {
        drawCar(ctx, cx, carPoint.y, carW, car.color, car.trim, 0, false, false);
      }
    }
  }

  // Dust and sparks, in screen space.
  for (const particle of state.particles) {
    ctx.fillStyle = particle.color;
    ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // The player's car, fixed at the bottom centre, leaning with the steering.
  const carW = Math.round(width * 0.235);
  const carX = width / 2 + player.steerVisual * width * 0.02;
  const carY = height - Math.round(height * 0.015);
  drawCar(ctx, carX, carY, carW, '#ff7a1a', '#ffd9a8', player.steerVisual, player.nitroActive, state.screen !== 'title');

  // Speed streaks at the edges when the car is really moving.
  const speedRatio = player.speed / 12400;
  if (speedRatio > 0.72 && state.screen === 'racing') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 2;
    const streaks = Math.round((speedRatio - 0.72) * 30);
    for (let i = 0; i < streaks; i += 1) {
      const side = i % 2 === 0 ? 0 : 1;
      const sx = side === 0 ? (i * 37) % (width * 0.12) : width - ((i * 53) % (width * 0.12));
      const sy = (i * 91 + state.time * 900) % height;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx, sy + 26 + speedRatio * 40);
      ctx.stroke();
    }
  }

  // The race message banner (FINAL LAP, position gained, and the like).
  if (state.message && state.time < state.messageUntil) {
    ctx.font = `900 ${Math.round(height * 0.038)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(20, 8, 32, 0.85)';
    ctx.strokeText(state.message, width / 2, height * 0.16);
    ctx.fillStyle = '#7dff9e';
    ctx.fillText(state.message, width / 2, height * 0.16);
  }

  if (state.screen === 'racing' || state.screen === 'countdown' || state.screen === 'paused') {
    drawHud(ctx, state, width, height);
  }
  if (state.screen === 'title') drawTitle(ctx, state, width, height);
  if (state.screen === 'countdown') drawCountdown(ctx, state, width, height);
  if (state.screen === 'paused') drawPaused(ctx, width, height);
  if (state.screen === 'finished') drawResults(ctx, state, width, height);
  void horizonY;
}
