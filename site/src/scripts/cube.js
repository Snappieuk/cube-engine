// The cube in the small drawings: walls on the left, back and right, a floor and a ceiling, open at the front.
// The back wall is WIDTH wide and HEIGHT high at z = 0. The side walls, floor and ceiling are DEPTH deep.
// fold 0 lays them flat round the back wall, like the app's flat view, and 1 folds them up into the room.

import { clamp, samples } from './math.js';
import { addPath, strokePath } from './canvas.js';
import { ACCENT, LINE_COLOUR } from './page.js';

export const WIDTH = 2;
export const HEIGHT = 1.2;
export const DEPTH = 1.1;
export const WALL_STRIP = DEPTH + WIDTH + DEPTH; // left, back and right walls in a row
export const MIDDLE_STRIP = DEPTH + HEIGHT + DEPTH; // ceiling, back wall and floor in a column

// a point on each surface: along and up it, and how far the surface is folded up (angle in radians)
export const SURFACE = {
  back: (x, y) => [x, y, 0],
  left: (along, y, angle) => [-WIDTH / 2 - along * Math.cos(angle), y, along * Math.sin(angle)],
  right: (along, y, angle) => [WIDTH / 2 + along * Math.cos(angle), y, along * Math.sin(angle)],
  ceiling: (x, along, angle) => [x, HEIGHT + along * Math.cos(angle), along * Math.sin(angle)],
  floor: (x, along, angle) => [x, -along * Math.cos(angle), along * Math.sin(angle)],
};

const foldAngle = (fold) => (fold * Math.PI) / 2;

/** A point on the wall strip: along runs from the open edge of the left wall round to the open edge of the right. */
export function pointOnWalls(along, y, fold) {
  const angle = foldAngle(fold);
  const distance = clamp(along, 0, WALL_STRIP);
  if (distance < DEPTH) return SURFACE.left(DEPTH - distance, y, angle);
  if (distance < DEPTH + WIDTH) return SURFACE.back(-WIDTH / 2 + (distance - DEPTH), y);
  return SURFACE.right(distance - DEPTH - WIDTH, y, angle);
}

/** A point down the middle: along runs from the open edge of the ceiling, down the back wall, to the floor's edge. */
export function pointDownMiddle(x, along, fold) {
  const angle = foldAngle(fold);
  const distance = clamp(along, 0, MIDDLE_STRIP);
  if (distance < DEPTH) return SURFACE.ceiling(x, DEPTH - distance, angle);
  if (distance < DEPTH + HEIGHT) return SURFACE.back(x, HEIGHT - (distance - DEPTH));
  return SURFACE.floor(x, distance - DEPTH - HEIGHT, angle);
}

/** The outline of every surface of the cube, as lists of points. */
export function cubeOutlines(fold) {
  const angle = foldAngle(fold);
  const back = [
    SURFACE.back(-WIDTH / 2, 0),
    SURFACE.back(WIDTH / 2, 0),
    SURFACE.back(WIDTH / 2, HEIGHT),
    SURFACE.back(-WIDTH / 2, HEIGHT),
    SURFACE.back(-WIDTH / 2, 0),
  ];
  const sides = ['left', 'right'].map((side) => [
    SURFACE[side](0, 0, angle),
    SURFACE[side](DEPTH, 0, angle),
    SURFACE[side](DEPTH, HEIGHT, angle),
    SURFACE[side](0, HEIGHT, angle),
  ]);
  const caps = ['ceiling', 'floor'].map((cap) => [
    SURFACE[cap](-WIDTH / 2, 0, angle),
    SURFACE[cap](-WIDTH / 2, DEPTH, angle),
    SURFACE[cap](WIDTH / 2, DEPTH, angle),
    SURFACE[cap](WIDTH / 2, 0, angle),
  ]);
  return [back, ...sides, ...caps];
}

function drawGrid(context, project, fold) {
  context.beginPath();
  for (let i = 0; i <= 14; i++)
    addPath(
      context,
      project,
      samples(24, (k) => pointOnWalls((WALL_STRIP * i) / 14, HEIGHT * k, fold)),
    );
  for (let i = 0; i <= 6; i++)
    addPath(
      context,
      project,
      samples(30, (k) => pointOnWalls(WALL_STRIP * k, (HEIGHT * i) / 6, fold)),
    );
  for (let i = 0; i <= 8; i++) {
    const x = -WIDTH / 2 + (WIDTH * i) / 8;
    addPath(
      context,
      project,
      samples(12, (k) => pointDownMiddle(x, DEPTH * k, fold)),
    );
    addPath(
      context,
      project,
      samples(12, (k) => pointDownMiddle(x, DEPTH + HEIGHT + DEPTH * k, fold)),
    );
  }
  for (let i = 1; i <= 4; i++) {
    for (const along of [(DEPTH * i) / 5, DEPTH + HEIGHT + (DEPTH * i) / 5])
      addPath(
        context,
        project,
        samples(8, (k) => pointDownMiddle(-WIDTH / 2 + WIDTH * k, along, fold)),
      );
  }
  strokePath(context, LINE_COLOUR, 1, 0.08);
}

// content on the cube: waves that run round the walls, and waves from the ceiling down the back wall onto the floor
function drawWaves(context, project, fold, seconds, count) {
  for (let k = 0; k < count; k++) {
    const height = ((k / count) * HEIGHT + seconds * 0.07) % HEIGHT;
    context.beginPath();
    addPath(
      context,
      project,
      samples(64, (u) => pointOnWalls(WALL_STRIP * u, clamp(height + 0.05 * Math.sin(u * 9 + seconds * 1.3 + k * 1.7), 0, HEIGHT), fold)),
    );
    const gold = k % 3 === 0;
    strokePath(context, gold ? ACCENT : LINE_COLOUR, 1.2, gold ? 0.85 : 0.3);
  }
  for (let k = 0; k < 3; k++) {
    const x = -WIDTH / 2 + WIDTH * (0.2 + 0.3 * k);
    context.beginPath();
    addPath(
      context,
      project,
      samples(48, (u) =>
        pointDownMiddle(clamp(x + 0.06 * Math.sin(u * 10 + seconds * 1.6 + k), -WIDTH / 2, WIDTH / 2), MIDDLE_STRIP * u, fold),
      ),
    );
    strokePath(context, LINE_COLOUR, 1, 0.22);
  }
}

// a box on the canvas sliding round the walls and over the corners
function drawSlidingBox(context, project, fold, seconds) {
  const start = (seconds * 0.28) % (WALL_STRIP - 0.5);
  const boxWidth = 0.5;
  const bottom = HEIGHT * 0.32;
  const top = bottom + HEIGHT * 0.38;
  const outline = [
    ...samples(10, (k) => pointOnWalls(start + boxWidth * k, bottom, fold)),
    ...samples(10, (k) => pointOnWalls(start + boxWidth * (1 - k), top, fold)),
  ];
  context.beginPath();
  addPath(context, project, outline, true);
  context.fillStyle = ACCENT;
  context.globalAlpha = 0.1;
  context.fill();
  context.globalAlpha = 1;
  strokePath(context, ACCENT, 1.6, 0.95);
}

/** The whole cube: grid, edges, waves, and optionally the sliding box. options: { waves: count, box: true }. */
export function drawCube(context, project, fold, seconds, options = {}) {
  drawGrid(context, project, fold);
  context.beginPath();
  for (const outline of cubeOutlines(fold)) addPath(context, project, outline);
  strokePath(context, LINE_COLOUR, 1.4, 0.55);
  drawWaves(context, project, fold, seconds, options.waves || 6);
  if (options.box) drawSlidingBox(context, project, fold, seconds);
}
