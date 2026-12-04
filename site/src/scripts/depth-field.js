// The wireframe corridor behind the home page's stations, drawn in thin lines on a 2D canvas.
//
// Every station has a frame hanging in space, one behind another down a long corridor. The frame of the station
// in front of you sits just inside the edge of the window. The next ones show small in the distance, so you can
// see where the page goes next without any of their text showing through. Rails join the frames' corners and a
// grid runs along the corridor floor. Scrolling flies the camera down the corridor, and loose specks of light
// stretch into streaks the faster you go.

import { clamp, mix } from './matrix.js';

const LINE = '235, 235, 235';
const ACCENT = '224, 184, 74';
const FRAMES_AHEAD = 4; // how many frames are drawn in front of the camera
const SPECKS = 260;
const FLOOR_DIVISIONS = 6; // grid lines across the floor between two frames
const STREAK_LENGTH = 0.9; // how long a speck's streak is for each station per second of speed

/**
 * Frame i sits at depth i (in stations). Each one is turned and moved a little from the last, so the corridor
 * bends and twists as it goes.
 */
function framePlacement(index) {
  return {
    roll: [0, 0.07, -0.05, 0.1, -0.08, 0.04][index % 6],
    x: [0, 0.06, -0.08, 0.04, -0.03, 0.07][index % 6],
    y: [0, -0.03, 0.02, 0.04, -0.02, 0][index % 6],
  };
}

export function createDepthField(canvas, stationCount) {
  // specks sit round the corridor in a loose tube: angle, distance from the middle, and depth in stations
  const specks = Array.from({ length: SPECKS }, (unused, i) => ({
    angle: random(i, 1) * Math.PI * 2,
    radius: mix(0.75, 1.9, random(i, 2)),
    depth: random(i, 3) * (FRAMES_AHEAD + 1),
    size: mix(0.6, 1.6, random(i, 4)),
  }));
  const view = { context: canvas.getContext('2d'), width: 0, height: 0, pixelRatio: 1 };

  function fit() {
    view.pixelRatio = Math.min(2, window.devicePixelRatio || 1);
    view.width = canvas.clientWidth;
    view.height = canvas.clientHeight;
    canvas.width = Math.round(view.width * view.pixelRatio);
    canvas.height = Math.round(view.height * view.pixelRatio);
  }

  return {
    /** Draws the corridor with the camera `cameraAt` stations along it, moving at `speed` stations a second. */
    draw(cameraAt, speed, seconds) {
      // the canvas is hidden until depth mode starts, so it is measured again whenever its size changes
      if (canvas.clientWidth !== view.width || canvas.clientHeight !== view.height) fit();
      view.context.setTransform(view.pixelRatio, 0, 0, view.pixelRatio, 0, 0);
      view.context.clearRect(0, 0, view.width, view.height);
      drawSpecks(view, specks, cameraAt, speed, seconds);
      drawCorridor(view, stationCount, cameraAt);
    },
  };
}

/**
 * Turns a point in the corridor into a point on the screen. x and y are in half-window units at the depth of a
 * resting frame, depth is in stations ahead of the camera. Returns null for points behind the camera.
 */
function project({ width, height }, x, y, depth) {
  // a resting frame is 1 unit ahead; every station further on adds SPACING units
  const distance = 1 + depth * SPACING;
  if (distance < 0.08) return null;
  return [width / 2 + (x * width) / 2 / distance, height / 2 - (y * height) / 2 / distance, distance];
}

/** A point of a frame's plane, turned and moved the way the frame is. */
function turnedPoint(placement, x, y) {
  const { roll } = placement;
  return [x * Math.cos(roll) - y * Math.sin(roll) + placement.x, x * Math.sin(roll) + y * Math.cos(roll) + placement.y];
}

function frameCorners(view, index, cameraAt) {
  const placement = framePlacement(index);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([cx, cy]) => project(view, ...turnedPoint(placement, cx * FRAME_SIZE[0], cy * FRAME_SIZE[1]), index - cameraAt));
}

/** A thin line from a to b. `look` is { alpha, colour, width }; only alpha is needed. */
function line({ context }, a, b, { alpha, colour = LINE, width = 1 }) {
  if (!a || !b) return;
  context.strokeStyle = `rgba(${colour}, ${alpha})`;
  context.lineWidth = width;
  context.beginPath();
  context.moveTo(a[0], a[1]);
  context.lineTo(b[0], b[1]);
  context.stroke();
}

/** How strongly something this many stations ahead is drawn: faint far off, fading out as it passes. */
const fadeWithDepth = (ahead) => (ahead < 0 ? clamp(1 + ahead * 3, 0, 1) : clamp(1 - ahead / (FRAMES_AHEAD + 0.5), 0, 1));

function drawFrame(view, index, cameraAt) {
  const ahead = index - cameraAt;
  const corners = frameCorners(view, index, cameraAt);
  if (corners.some((corner) => !corner)) return corners;
  const alpha = fadeWithDepth(ahead) * 0.32;
  // the frame in front of you is mostly corner brackets, so it frames the station without boxing it in
  const resting = clamp(1 - Math.abs(ahead) * 2.5, 0, 1);
  const bracketColour = resting > 0.5 ? ACCENT : LINE;
  const bracket = { alpha: Math.max(alpha, resting * 0.7), colour: bracketColour, width: 1.2 };
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 4];
    line(view, a, b, { alpha: alpha * (1 - resting * 0.75) });
    line(view, a, [mix(a[0], b[0], BRACKET), mix(a[1], b[1], BRACKET)], bracket);
    line(view, b, [mix(b[0], a[0], BRACKET), mix(b[1], a[1], BRACKET)], bracket);
  });
  // the station's number, written small at the frame's top left corner
  const [x, y, distance] = corners[0];
  const size = clamp(12 / distance, 5, 12);
  view.context.fillStyle = `rgba(${bracketColour}, ${Math.max(alpha * 1.6, resting * 0.8)})`;
  view.context.font = `500 ${size}px "Cascadia Mono", Consolas, monospace`;
  view.context.fillText(String(index + 1).padStart(2, '0'), x + 4 + 6 / distance, y + size + 2 + 4 / distance);
  return corners;
}

function drawCorridor(view, stationCount, cameraAt) {
  const first = clamp(Math.floor(cameraAt), 0, stationCount - 1);
  const last = Math.min(stationCount - 1, first + FRAMES_AHEAD);
  let previous = null;
  for (let index = first; index <= last; index++) {
    const corners = drawFrame(view, index, cameraAt);
    if (previous && previous.every(Boolean) && corners.every(Boolean)) {
      // rails from each corner to the same corner of the next frame, and the floor grid between them
      const alpha = fadeWithDepth(index - 0.5 - cameraAt) * 0.16;
      for (let i = 0; i < 4; i++) line(view, previous[i], corners[i], { alpha });
      drawFloor(view, index - 1, cameraAt, alpha);
    }
    previous = corners;
  }
}

/** Lines across the corridor floor between frame `index` and the next one. */
function drawFloor(view, index, cameraAt, alpha) {
  const from = framePlacement(index);
  const to = framePlacement(index + 1);
  for (let step = 1; step < FLOOR_DIVISIONS; step++) {
    const along = step / FLOOR_DIVISIONS;
    const placement = { roll: mix(from.roll, to.roll, along), x: mix(from.x, to.x, along), y: mix(from.y, to.y, along) };
    const ends = [-1, 1].map((side) =>
      project(view, ...turnedPoint(placement, side * FRAME_SIZE[0], -FRAME_SIZE[1]), index + along - cameraAt),
    );
    line(view, ends[0], ends[1], { alpha: alpha * 0.8 });
  }
}

function drawSpecks(view, specks, cameraAt, speed, seconds) {
  const span = FRAMES_AHEAD + 1;
  const streak = clamp(Math.abs(speed) * STREAK_LENGTH, 0.004, 1.2) * Math.sign(speed || 1);
  for (const speck of specks) {
    // each speck drifts slowly towards you even when the page is still
    const depth = mod(speck.depth - cameraAt - seconds * 0.02, span) - 0.15;
    const x = Math.cos(speck.angle) * speck.radius;
    const y = Math.sin(speck.angle) * speck.radius * 0.7;
    const near = project(view, x, y, depth);
    const far = project(view, x, y, depth + streak);
    if (!near || !far) continue;
    const alpha = clamp(1 - depth / span, 0, 1) * clamp(depth * 4 + 0.6, 0, 1) * 0.55;
    line(view, near, far, { alpha, width: speck.size / Math.sqrt(near[2]) });
  }
}

// how far apart frames are, in units of a resting frame's distance from the camera
const SPACING = 2.4;
// half the width and height of a frame, in half-window units: a resting frame sits just inside the window's edge
const FRAME_SIZE = [0.94, 0.9];
// how much of each edge a corner bracket covers
const BRACKET = 0.1;

const mod = (value, size) => ((value % size) + size) % size;

/** The same number between 0 and 1 for the same inputs, so the specks sit in the same places on every visit. */
function random(index, salt) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}
