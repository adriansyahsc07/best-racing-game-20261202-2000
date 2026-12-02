// The cars of Sunset Ridge Grand Prix: the player's ember-orange GT and five
// rivals, each with its own colour, name and pace, so the field looks and
// plays differently. Rivals hold a line down the road, ease off for corners
// and weave a little when the road is clear; the player is the only car with
// nitro, so catching the leaders takes a brave line through the bends.

import { SEGMENT_LENGTH } from './track.js';

/** The player's top speed in world units per second (60 steps a second). */
export const PLAYER_TOP_SPEED = SEGMENT_LENGTH * 62;
/** What the speedometer shows at top speed, in km/h. */
export const DISPLAY_TOP_SPEED = 248;

/** The five rivals, slowest first: the field the player starts behind. */
export const RIVALS = [
  { name: 'Mara Vex', color: '#e74c3c', trim: '#f5b7b1', top: 0.82, weave: 0.10 },
  { name: 'Juno Park', color: '#3498db', trim: '#aed6f1', top: 0.86, weave: 0.14 },
  { name: 'Kaito Ren', color: '#f1c40f', trim: '#f9e79f', top: 0.90, weave: 0.08 },
  { name: 'Sable Noor', color: '#9b59b6', trim: '#d2b4de', top: 0.93, weave: 0.16 },
  { name: 'Dario Flint', color: '#1abc9c', trim: '#a3e4d7', top: 0.96, weave: 0.06 },
];

export const PLAYER_COLOR = '#ff7a1a';
export const PLAYER_TRIM = '#ffd9a8';

/** A fresh rival, placed on the grid ahead of the player. */
export function makeRival(definition, gridSlot) {
  // Grid slots stagger two abreast, a few car lengths ahead of the line.
  // `distance` never wraps: it is the car's total progress, used for positions.
  const distance = (2 + Math.floor(gridSlot / 2) * 3.4) * SEGMENT_LENGTH * 0.55;
  return {
    ...definition,
    distance,
    z: distance,
    offset: gridSlot % 2 === 0 ? -0.42 : 0.42,
    speed: 0,
    width: 0.62,
  };
}

/** All five rivals, in grid order (slowest at the back of the grid's front). */
export function makeRivals() {
  return RIVALS.map((definition, index) => makeRival(definition, index));
}

/**
 * Drive one rival forward. It chases its own top speed, brakes for the bend
 * ahead, and drifts gently across its lane; it never leaves the road, so the
 * player always has a clean line past it on one side or the other.
 */
export function updateRival(car, dt, track, time) {
  const ahead = track.segments[(Math.floor(car.z / SEGMENT_LENGTH) + 14) % track.length];
  const bend = Math.abs(ahead.curve);
  const cornerFactor = 1 - Math.min(0.38, bend * 0.085);
  const target = PLAYER_TOP_SPEED * car.top * cornerFactor;
  const accel = PLAYER_TOP_SPEED / 3.2;
  car.speed += (target - car.speed) * Math.min(1, (accel / PLAYER_TOP_SPEED) * dt * 3.2);
  if (car.speed > target) car.speed = Math.max(target, car.speed - accel * dt * 2);
  car.distance += car.speed * dt;
  car.z = car.distance % track.totalLength;
  const sway = Math.sin(time * 0.45 + car.z * 0.00012) * car.weave;
  const home = car.offset > 0 ? 0.42 : -0.42;
  car.offset += ((home + sway) - car.offset) * Math.min(1, dt * 0.7);
}
