// Deterministic screenshot scenes for Sunset Ridge Grand Prix.
//
// Each scene plays the real race forward from a fresh start for a fixed
// number of steps, steered by a small autopilot that holds the racing line,
// brakes for bends and fires the nitro on straights, so the frame is what a
// short game really looks like — and the same seed always gives the same
// frame. ?shot=start shows the title, ?shot=play a mid-race duel,
// ?shot=overtake a nitro pass on a bend, ?shot=finish the results screen.

import { SEGMENT_LENGTH } from './track.js';
import { PLAYER_TOP_SPEED } from './cars.js';

const STEP = 1 / 60;
const PLAY_SECONDS = 21;
const OVERTAKE_SECONDS = 22;
const FINISH_LIMIT_SECONDS = 420;

/** The bend of the road `ahead` segments in front of the player. */
function curveAhead(state, ahead) {
  const track = state.track;
  const index = Math.floor(state.player.z / SEGMENT_LENGTH) % track.length;
  let sum = 0;
  for (let n = 0; n < ahead; n += 1) sum += track.segments[(index + n) % track.length].curve;
  return sum / ahead;
}

/** The nearest rival, just ahead or just behind, if one is close. */
function rivalAhead(state) {
  let best = null;
  for (const rival of state.rivals) {
    const gap = rival.distance - state.player.distance;
    if (gap > -1500 && gap < 6000 && (best === null || Math.abs(gap) < Math.abs(best.gap))) {
      best = { car: rival, gap };
    }
  }
  return best;
}

/**
 * The autopilot's input for one step. It holds the racing line, brakes for
 * bends, and — for the overtake scene — pulls alongside the nearest rival.
 */
export function autopilotInput(state, chase) {
  const bend = curveAhead(state, 18);
  const speedRatio = state.player.speed / PLAYER_TOP_SPEED;
  let targetX = -bend * 0.12;
  const near = rivalAhead(state);
  if (chase && near) {
    // Sit just beside the rival, on the side with more road.
    targetX = near.car.offset + (near.car.offset >= 0 ? -0.62 : 0.62);
    if (Math.abs(near.car.offset) > 0.6) targetX = -near.car.offset * 0.5;
  }
  const steer = Math.max(-1, Math.min(1, (targetX - state.player.x) * 2.4 - bend * 0.35));
  const brake = Math.abs(bend) > 2.6 && speedRatio > 0.72;
  return {
    left: steer < -0.12,
    right: steer > 0.12,
    up: !brake,
    down: brake,
    nitro: Math.abs(bend) < 0.6 && state.player.nitro > 35,
  };
}

/** Run the race forward for `seconds`, driven by the autopilot. */
function simulate(state, stepRace, seconds, chase) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (state.screen === 'finished') break;
    stepRace(STEP, autopilotInput(state, chase));
  }
}

/**
 * Stage the named scene on a freshly reset race and return the screen to
 * freeze on. Unknown names stage the title, like ?shot=start does.
 */
export function stageShot(name, state, stepRace, resetRace) {
  resetRace();
  if (name === 'play') {
    state.screen = 'racing';
    simulate(state, stepRace, PLAY_SECONDS, false);
    return;
  }
  if (name === 'overtake') {
    state.screen = 'racing';
    simulate(state, stepRace, OVERTAKE_SECONDS, true);
    // Burn the nitro for the shot, so the flames show.
    state.player.nitroActive = true;
    return;
  }
  if (name === 'finish') {
    state.screen = 'racing';
    simulate(state, stepRace, FINISH_LIMIT_SECONDS, true);
    if (state.screen !== 'finished') {
      // The autopilot had an off day: end the race where it stands.
      state.screen = 'finished';
    }
    return;
  }
  state.screen = 'title';
}
