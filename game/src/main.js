// Sunset Ridge Grand Prix: the game loop, the race rules and the screens.
//
// The player races three laps of the Ember Coast Circuit against five rivals.
// Steering, braking, nitro, off-road slowdown, collisions and lap timing all
// live here; track.js owns the circuit, cars.js the rivals, render.js the
// drawing and audio.js the sound. A ?shot= query freezes a staged scene for
// screenshots instead of playing.

import { buildTrack, segmentAt, segmentPercent, SEGMENT_LENGTH } from './track.js';
import { makeRivals, updateRival, PLAYER_TOP_SPEED } from './cars.js';
import { render, makeRidges } from './render.js';
import { SoundEngine } from './audio.js';
import { installInput, held, pressed, endFrame } from './input.js';
import { stageShot } from './shots.js';

const TOTAL_LAPS = 3;
const STEP = 1 / 60;
const ACCEL = PLAYER_TOP_SPEED / 2.6;
const BRAKE = PLAYER_TOP_SPEED * 1.05;
const DECEL = PLAYER_TOP_SPEED / 6;
const OFF_ROAD_LIMIT = PLAYER_TOP_SPEED * 0.34;
const CENTRIFUGAL = 0.32;
const NITRO_DRAIN = 38;
const NITRO_REFILL = 5;

const params = new URLSearchParams(window.location.search);
const SEED = Number(params.get('seed') || 1) || 1;
const SHOT = params.get('shot');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const sound = new SoundEngine();
const ridges = makeRidges(SEED);

const state = {
  screen: 'title',
  track: buildTrack(SEED),
  rivals: [],
  player: null,
  lap: 1,
  totalLaps: TOTAL_LAPS,
  position: 6,
  lapTimes: [],
  bestLap: Infinity,
  raceTime: 0,
  lapStart: 0,
  countdown: 3,
  lastCount: 4,
  time: 0,
  skyOffset: 0,
  message: '',
  messageUntil: 0,
  particles: [],
  width: 1280,
  height: 800,
  frozen: false,
};

function freshPlayer() {
  return {
    x: 0,
    z: 0,
    distance: 0,
    speed: 0,
    width: 0.62,
    steer: 0,
    steerVisual: 0,
    nitro: 100,
    nitroActive: false,
    offRoad: false,
    sliding: false,
    bumpCooldown: 0,
  };
}

/** Put every car back on the grid and clear the clocks. */
function resetRace() {
  state.track = buildTrack(SEED);
  state.rivals = makeRivals();
  state.player = freshPlayer();
  state.lap = 1;
  state.position = 6;
  state.lapTimes = [];
  state.bestLap = Infinity;
  state.raceTime = 0;
  state.lapStart = 0;
  state.countdown = 3;
  state.lastCount = 4;
  state.skyOffset = 0;
  state.message = '';
  state.messageUntil = 0;
  state.particles = [];
  assignRivalsToSegments();
}

function showMessage(text, seconds = 2.2) {
  state.message = text;
  state.messageUntil = state.time + seconds;
}

/** Announce the state for screen readers, without touching the canvas. */
function announce(text) {
  if (statusLine) statusLine.textContent = text;
}

/** Each rival belongs to the segment under it, so the renderer finds it. */
function assignRivalsToSegments() {
  for (const segment of state.track.segments) segment.cars.length = 0;
  for (const rival of state.rivals) {
    const segment = segmentAt(state.track, rival.z);
    segment.cars.push(rival);
  }
}

function spawnDust(x, y, count, color) {
  for (let i = 0; i < count; i += 1) {
    state.particles.push({
      x: x + (Math.random() - 0.5) * 90,
      y: y + (Math.random() - 0.5) * 20,
      vx: (Math.random() - 0.5) * 60,
      vy: -Math.random() * 50 - 10,
      size: 3 + Math.random() * 7,
      life: 0.7,
      maxLife: 0.7,
      color,
    });
  }
}

function updateParticles(dt) {
  for (const particle of state.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}

/** One fixed step of the race: physics, rivals, laps, collisions. */
function stepRace(dt, input) {
  const player = state.player;
  const track = state.track;
  const segment = segmentAt(track, player.z);
  const speedRatio = player.speed / PLAYER_TOP_SPEED;

  // Steering: the wheel follows the keys, and the bend pushes the car out.
  const steerTarget = input.left ? -1 : input.right ? 1 : 0;
  player.steer += (steerTarget - player.steer) * Math.min(1, dt * 9);
  player.steerVisual += (player.steer - player.steerVisual) * Math.min(1, dt * 8);
  const steerEffect = dt * 2.1 * speedRatio;
  player.x += player.steer * steerEffect;
  player.x -= steerEffect * speedRatio * segment.curve * CENTRIFUGAL;

  // Speed: accelerate, brake, coast, and the nitro's kick.
  const wantsNitro = input.nitro && player.nitro > 0 && player.speed > PLAYER_TOP_SPEED * 0.25;
  if (wantsNitro && !player.nitroActive) sound.nitroWhoosh();
  player.nitroActive = wantsNitro;
  const topSpeed = wantsNitro ? PLAYER_TOP_SPEED * 1.32 : PLAYER_TOP_SPEED;
  if (input.up) player.speed += ACCEL * (wantsNitro ? 1.6 : 1) * dt;
  else if (input.down) player.speed -= BRAKE * dt;
  else player.speed -= DECEL * dt;
  player.offRoad = Math.abs(player.x) > 1;
  if (player.offRoad && player.speed > OFF_ROAD_LIMIT) {
    player.speed = Math.max(OFF_ROAD_LIMIT, player.speed - PLAYER_TOP_SPEED * 1.4 * dt);
  }
  if (player.nitroActive) player.nitro = Math.max(0, player.nitro - NITRO_DRAIN * dt);
  else player.nitro = Math.min(100, player.nitro + NITRO_REFILL * dt);
  player.speed = Math.max(0, Math.min(topSpeed, player.speed));
  player.x = Math.max(-2.4, Math.min(2.4, player.x));

  // Move, and count a lap each time the distance passes the line.
  const previousLap = Math.floor(player.distance / track.totalLength);
  player.distance += player.speed * dt;
  player.z = player.distance % track.totalLength;
  const currentLap = Math.floor(player.distance / track.totalLength);
  if (currentLap > previousLap) {
    const lapTime = state.raceTime - state.lapStart;
    state.lapTimes.push(lapTime);
    state.bestLap = Math.min(state.bestLap, lapTime);
    state.lapStart = state.raceTime;
    state.lap = currentLap + 1;
    if (state.lap > TOTAL_LAPS) {
      finishRace();
    } else if (state.lap === TOTAL_LAPS) {
      showMessage('FINAL LAP!');
      sound.beep(880, 0.2, 0.12);
    } else {
      showMessage(`LAP ${state.lap}`);
    }
  }

  // Rivals, and where the player stands against them.
  for (const rival of state.rivals) updateRival(rival, dt, track, state.time);
  assignRivalsToSegments();
  const ahead = state.rivals.filter((rival) => rival.distance > player.distance).length;
  const newPosition = ahead + 1;
  if (newPosition < state.position && state.screen === 'racing') {
    showMessage(`P${newPosition}!`);
  }
  state.position = newPosition;

  // Bumping a rival: a shove sideways, a speed penalty, and sparks.
  player.bumpCooldown = Math.max(0, player.bumpCooldown - dt);
  if (player.bumpCooldown <= 0) {
    for (const rival of state.rivals) {
      const gap = Math.abs(((rival.z - player.z) % track.totalLength + track.totalLength) % track.totalLength);
      const wrappedGap = Math.min(gap, track.totalLength - gap);
      if (wrappedGap < 340 && Math.abs(rival.offset - player.x) < 0.45) {
        player.speed *= 0.55;
        player.x += player.x < rival.offset ? -0.35 : 0.35;
        player.bumpCooldown = 1.2;
        spawnDust(state.width / 2, state.height - 60, 14, '#ffd54a');
        sound.beep(160, 0.12, 0.1);
        break;
      }
    }
  }

  // Off-road dust and the slide the sound engine hears.
  player.sliding = player.offRoad && player.speed > PLAYER_TOP_SPEED * 0.2;
  if (player.sliding && Math.random() < 0.5) {
    spawnDust(state.width / 2 + (Math.random() - 0.5) * 160, state.height - 30, 2, '#d7a05b');
  }

  // The mountains slide with the bends.
  state.skyOffset += segment.curve * speedRatio * dt * 55;
  state.raceTime += dt;
  updateParticles(dt);
  sound.update(speedRatio, player.sliding, player.nitroActive);
}

/** The countdown ticks down, then the lights go green. */
function stepCountdown(dt) {
  state.countdown -= dt;
  const count = Math.ceil(state.countdown);
  if (count !== state.lastCount && count > 0) {
    state.lastCount = count;
    sound.beep(440, 0.14, 0.14);
  }
  if (state.countdown <= 0) {
    state.screen = 'racing';
    showMessage('GO!', 1.4);
    sound.beep(880, 0.35, 0.16);
    announce('Go! Race started.');
  }
  updateParticles(dt);
}

/** Cross the line after lap three: stop the clocks and show the results. */
function finishRace() {
  state.screen = 'finished';
  state.player.speed = 0;
  sound.idle();
  sound.fanfare();
  announce(`Race finished. You placed ${state.position} of 6.`);
}

function startRace() {
  resetRace();
  state.screen = 'countdown';
  announce('Countdown. Get ready.');
}

/** Read the keys into one input object for this frame. */
function liveInput() {
  return {
    left: held('left'),
    right: held('right'),
    up: held('up'),
    down: held('down'),
    nitro: held('nitro'),
  };
}

function resize() {
  state.width = window.innerWidth;
  state.height = window.innerHeight;
  canvas.width = state.width;
  canvas.height = state.height;
}
window.addEventListener('resize', resize);
resize();

installInput(() => sound.ensure());
canvas.addEventListener('pointerdown', () => {
  if (state.screen === 'title') startRace();
});

resetRace();

if (SHOT) {
  stageShot(SHOT, state, stepRace, resetRace);
  state.frozen = true;
  state.time = 0;
  // The staged frame renders on the next animation frame, exactly as set.
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.time += dt;

  if (!state.frozen) {
    if (pressed('mute')) sound.setMuted(!sound.muted);
    if (state.screen === 'title' && (pressed('start'))) startRace();
    else if (state.screen === 'countdown') {
      if (pressed('pause')) state.screen = 'paused';
      else stepCountdown(dt);
    } else if (state.screen === 'racing') {
      if (pressed('pause')) {
        state.screen = 'paused';
        sound.idle();
      } else if (pressed('restart')) startRace();
      else stepRace(dt, liveInput());
    } else if (state.screen === 'paused') {
      if (pressed('pause')) state.screen = 'racing';
      else if (pressed('restart')) startRace();
    } else if (state.screen === 'finished') {
      if (pressed('restart') || pressed('start')) startRace();
    }
  }
  render(ctx, state, ridges);
  endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
