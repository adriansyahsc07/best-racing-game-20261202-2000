// The circuit for Sunset Ridge Grand Prix: "Ember Coast Circuit", a sunset
// desert highway that winds over dunes, climbs a ridge and dives back down to
// a long beach straight. Built from segments of fixed length; each segment
// carries a curve (how hard the road bends) and a height, and the renderer
// turns those numbers into the pseudo-3D road. The whole layout is a pure
// function of the seed, so every player races the same circuit.

import { makeRng } from './rng.js';

export const SEGMENT_LENGTH = 200;
export const RUMBLE_LENGTH = 3;
export const ROAD_WIDTH = 2100;
export const DRAW_DISTANCE = 210;

/** Palette of the sunset desert: dusk asphalt, warm sand, red/white kerbs. */
export const PALETTE = {
  roadLight: '#4b4b60',
  roadDark: '#434355',
  sandLight: '#cf9457',
  sandDark: '#c0884c',
  kerbLight: '#efe8d8',
  kerbDark: '#c0392b',
  lane: '#f2ead8',
  fog: 'rgba(255, 148, 92, ',
};

/** Roadside props the renderer can draw, keyed by name. */
export const SPRITE_KINDS = ['palm', 'cactus', 'rock', 'billboard', 'gantry'];

const easeInOut = (from, to, t) => from + (to - from) * ((-Math.cos(t * Math.PI) / 2) + 0.5);

/**
 * Build the circuit. Sections are (enter, hold, leave, curve, height): the road
 * eases into a bend, holds it, eases out, and climbs or drops to a new height.
 * The first section is the flat start/finish straight, where the gantry stands.
 */
export function buildTrack(seed) {
  const rng = makeRng(seed);
  const segments = [];
  let lastY = 0;

  function addSegment(curve, y) {
    const index = segments.length;
    segments.push({
      index,
      curve,
      p1: { y: lastY, z: index * SEGMENT_LENGTH },
      p2: { y, z: (index + 1) * SEGMENT_LENGTH },
      sprites: [],
      cars: [],
      clip: 0,
      fog: 0,
    });
    lastY = y;
  }

  function addRoad(enter, hold, leave, curve, height) {
    const startY = lastY;
    const endY = startY + height * SEGMENT_LENGTH;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n += 1) {
      addSegment(easeInOut(0, curve, n / enter), easeInOut(startY, endY, n / total));
    }
    for (let n = 0; n < hold; n += 1) {
      addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
    }
    for (let n = 0; n < leave; n += 1) {
      addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
    }
  }

  // The lap, in order: beach straight, dune climb, ridge sweep, S-bends,
  // the hairpin, the drop, the chicane, and the long run home.
  addRoad(40, 40, 40, 0, 0); // start/finish straight
  addRoad(30, 50, 30, 2, 22); // gentle right, climbing the dunes
  addRoad(25, 25, 25, 0, 0); // breather straight
  addRoad(35, 55, 35, -3.5, -14); // long left sweeper, dropping down
  addRoad(20, 25, 20, 3, 8); // right flick
  addRoad(20, 25, 20, -3, 8); // left flick (the S)
  addRoad(30, 40, 30, 0, 26); // climb to the ridge
  addRoad(25, 45, 25, 5, -6); // the hairpin, tight right
  addRoad(30, 30, 30, 0, 0); // short straight
  addRoad(35, 60, 35, -2.5, -30); // downhill left, the fastest corner
  addRoad(12, 12, 12, 4, 0); // chicane right
  addRoad(12, 12, 12, -4, 0); // chicane left
  addRoad(40, 60, 40, 1.5, 10); // final kink, back to the line

  // Roadside dressing: palms and cacti lean over the sand, rocks sit out wide,
  // billboards cheer the race on. Never on the start straight's first metres,
  // so the grid shot stays clean.
  const billboards = ['SUNSET RIDGE', 'EMBER COAST', 'NITRO COLA', 'TURBO 95', 'GRAND PRIX'];
  for (let i = 8; i < segments.length; i += 1) {
    if (i % 5 !== 0) continue;
    const side = rng.chance(0.5) ? -1 : 1;
    const offset = rng.range(1.9, 3.4) * side;
    const roll = rng.next();
    let kind = 'palm';
    if (roll < 0.22) kind = 'cactus';
    else if (roll < 0.38) kind = 'rock';
    else if (roll < 0.5) kind = 'palm';
    segments[i].sprites.push({ kind, offset, variant: rng.int(0, 2) });
    if (i % 130 === 0) {
      const boardSide = rng.chance(0.5) ? -1 : 1;
      segments[i].sprites.push({
        kind: 'billboard',
        offset: 3.1 * boardSide,
        text: billboards[(i / 130) % billboards.length | 0],
        variant: rng.int(0, 2),
      });
    }
  }
  // The chequered gantry over the start/finish line.
  segments[0].sprites.push({ kind: 'gantry', offset: 0, variant: 0 });

  return {
    segments,
    length: segments.length,
    totalLength: segments.length * SEGMENT_LENGTH,
  };
}

/** The segment under world position `z` (wraps around the lap). */
export function segmentAt(track, z) {
  const wrapped = ((z % track.totalLength) + track.totalLength) % track.totalLength;
  return track.segments[Math.floor(wrapped / SEGMENT_LENGTH) % track.length];
}

/** Fraction of the way through the segment under `z`, for smooth interpolation. */
export function segmentPercent(track, z) {
  const wrapped = ((z % track.totalLength) + track.totalLength) % track.totalLength;
  return (wrapped % SEGMENT_LENGTH) / SEGMENT_LENGTH;
}
