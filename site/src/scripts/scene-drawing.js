// The lines of the cube scene: a field of waves below the cube, the cube's edges, a faint grid on every surface,
// and gold and white waves running round the walls.

import { clamp, mixPoints, samples } from './math.js';
import { addPath, strokePath } from './canvas.js';
import { ACCENT, LINE_COLOUR } from './page.js';

export const CUBE = { width: 2, height: 1.25, depth: 2 };

// The field reaches well past the window on every side, and its far rows fade into the dark, so it never ends
// at a visible edge.
const FIELD_ROWS = 64;
const FIELD_HALF_WIDTH = 48;
function drawWaveField(context, project, seconds) {
  for (let row = 0; row < FIELD_ROWS; row++) {
    const z = 9 - row * 0.7;
    const gold = row % 4 === 1;
    const fade = clamp((z + 35) / 34, 0, 1) ** 1.6;
    if (fade <= 0) continue;
    context.beginPath();
    addPath(
      context,
      project,
      samples(240, (u) => {
        const x = -FIELD_HALF_WIDTH + 2 * FIELD_HALF_WIDTH * u;
        return [x, -1.1 + 0.16 * Math.sin(x * 0.9 + seconds * 0.45 + row * 0.6) + 0.06 * Math.sin(x * 2.3 - seconds * 0.3 + row), z];
      }),
    );
    strokePath(context, gold ? ACCENT : LINE_COLOUR, gold ? 1.2 : 1, (gold ? 0.4 : 0.12) * fade);
  }
}

function drawEdges(context, project) {
  const { width, height, depth } = CUBE;
  const corners = [
    [-width / 2, 0, 0],
    [width / 2, 0, 0],
    [width / 2, height, 0],
    [-width / 2, height, 0],
    [-width / 2, 0, depth],
    [width / 2, 0, depth],
    [width / 2, height, depth],
    [-width / 2, height, depth],
  ];
  const edges = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
  ];
  context.beginPath();
  for (const [a, b] of edges)
    addPath(
      context,
      project,
      samples(16, (u) => mixPoints(corners[a], corners[b], u)),
    );
  strokePath(context, LINE_COLOUR, 1.3, 0.6);
}

function drawGrid(context, project) {
  const { width, height, depth } = CUBE;
  const line = (pointAt) => addPath(context, project, samples(12, pointAt));
  context.beginPath();
  for (let i = 1; i < 10; i++) {
    const x = -width / 2 + (width * i) / 10;
    const y = (height * i) / 10;
    const z = (depth * i) / 10;
    for (const level of [0, height]) {
      line((u) => [x, level, depth * u]);
      line((u) => [-width / 2 + width * u, level, z]);
    }
    for (const side of [-width / 2, width / 2]) {
      line((u) => [side, height * u, z]);
      line((u) => [side, y, depth * u]);
    }
    line((u) => [x, height * u, 0]);
    line((u) => [-width / 2 + width * u, y, 0]);
  }
  strokePath(context, LINE_COLOUR, 1, 0.07);
}

/** A point on the walls: along runs from the front of the left wall, round the back, to the front of the right. */
function pointOnWalls(along, y) {
  const { width, depth } = CUBE;
  if (along < depth) return [-width / 2, y, depth - along];
  if (along < depth + width) return [-width / 2 + (along - depth), y, 0];
  return [width / 2, y, along - depth - width];
}

function drawWallWaves(context, project, seconds) {
  const { width, height, depth } = CUBE;
  const length = 2 * depth + width;
  for (let k = 0; k < 6; k++) {
    const base = ((k / 6) * height + seconds * 0.06) % height;
    context.beginPath();
    addPath(
      context,
      project,
      samples(90, (u) => pointOnWalls(length * u, clamp(base + 0.05 * Math.sin(u * 14 + seconds * 1.2 + k * 1.7), 0, height))),
    );
    const gold = k % 3 === 0;
    strokePath(context, gold ? ACCENT : LINE_COLOUR, 1.1, gold ? 0.7 : 0.25);
  }
}

export function drawScene(context, project, view, seconds) {
  context.clearRect(0, 0, view.width, view.height);
  drawWaveField(context, project, seconds);
  drawEdges(context, project);
  drawGrid(context, project);
  drawWallWaves(context, project, seconds);
}
