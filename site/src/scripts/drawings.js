// The larger wireframe drawings, by the name used in a canvas's data-scene attribute.

import { clamp, ease, samples } from './math.js';
import { orbitCamera, addPath, addSegment, strokePath, drawLabel } from './canvas.js';
import { ACCENT, LINE_COLOUR, scrollProgress } from './page.js';
import { WIDTH, HEIGHT, DEPTH, SURFACE, drawCube } from './cube.js';
import { heroWalk, placeWallPanel } from './hero.js';
import { drawNodes } from './drawing-nodes.js';

const toDegrees = (radians) => (radians * 57.3).toFixed(1);

/** A field of white and gold lines running back into the distance. The scroll tips it and moves it on. */
function waves(context, view, seconds) {
  const progress = scrollProgress(view.canvas.parentElement);
  const project = orbitCamera(view, {
    yaw: 0.18 * Math.sin(seconds * 0.07),
    pitch: 0.3 + progress * 0.25,
    distance: 4.2,
    target: [0, 0, 1.2],
    zoom: 0.95,
  });
  const rows = 16;
  for (let row = 0; row < rows; row++) {
    const z = 3.4 - row * 0.42;
    const gold = row % 4 === 1;
    context.beginPath();
    addPath(
      context,
      project,
      samples(80, (u) => {
        const x = -6 + 12 * u;
        return [
          x,
          0.22 * Math.sin(x * 1.1 + seconds * 0.55 + row * 0.55 + progress * 5) + 0.1 * Math.sin(x * 2.7 - seconds * 0.4 + row),
          z,
        ];
      }),
    );
    strokePath(context, gold ? ACCENT : LINE_COLOUR, gold ? 1.3 : 1, (gold ? 0.75 : 0.22) * (1 - row / rows));
  }
}

/** The hero's cube. Scrolling the pinned hero walks the camera into it (mid-size screens). */
function hero(context, view, seconds) {
  const narrow = view.width < 760;
  const walk = ease(heroWalk());
  const yaw = (0.4 - walk * 0.3) * Math.sin(seconds * 0.16);
  const pitch = 0.16 * (1 - walk);
  const project = orbitCamera(view, {
    yaw,
    pitch,
    distance: 3.6 - walk * 2.75,
    target: [narrow ? 0 : -0.8 * (1 - walk), HEIGHT / 2, (DEPTH / 2) * (1 - walk)],
    zoom: (narrow ? 0.5 : 0.66) - walk * (narrow ? 0.22 : 0.38),
    centreY: narrow ? 0.7 - walk * 0.2 : 0.5,
  });
  drawCube(context, project, 1, seconds, { waves: 7, box: true });
  placeWallPanel(view, project, walk);
  const readout = document.querySelector('.hero .readout');
  if (readout && Math.floor(seconds * 10) % 3 === 0)
    readout.textContent = `YAW ${toDegrees(yaw).padStart(6)}°\nPITCH ${toDegrees(pitch).padStart(5)}°\nSURFACES 5`;
}

/** The canvas folding into the room as its section scrolls in, with each surface labelled. */
function fold(context, view, seconds) {
  const box = view.canvas.closest('.split') || view.canvas;
  const folded = ease(clamp((scrollProgress(box) - 0.2) / 0.4, 0, 1));
  const project = orbitCamera(view, {
    yaw: 0.5 + folded * 0.15,
    pitch: 0.2 + folded * 0.1,
    distance: 6.2 - folded * 1.2,
    target: [0, HEIGHT / 2, (DEPTH / 2) * folded],
    zoom: 0.48 + 0.14 * folded,
  });
  drawCube(context, project, folded, seconds, { waves: 5, box: true });
  const angle = (folded * Math.PI) / 2;
  if (view.width < 520) return;
  drawLabel(context, 'CEILING', project(SURFACE.ceiling(WIDTH / 2, DEPTH * 0.9, angle)));
  drawLabel(context, 'BACK', project(SURFACE.back(WIDTH / 2 - 0.02, HEIGHT - 0.02)), -40, 14);
  drawLabel(context, 'LEFT', project(SURFACE.left(DEPTH * 0.9, HEIGHT, angle)), -10);
  drawLabel(context, 'RIGHT', project(SURFACE.right(DEPTH * 0.95, HEIGHT, angle)), -24);
  drawLabel(context, 'FLOOR', project(SURFACE.floor(WIDTH / 2, DEPTH * 0.9, angle)), 6, 14);
  const readout = view.canvas.parentElement.querySelector('.label.r');
  if (readout) readout.textContent = `FOLD ${(folded * 90).toFixed(0).padStart(2, '0')}°`;
}

/** The cube turning slowly, for the layout card. */
function cube(context, view, seconds) {
  const project = orbitCamera(view, {
    yaw: 0.6 * Math.sin(seconds * 0.25),
    pitch: 0.25,
    distance: 5,
    target: [0, HEIGHT / 2, DEPTH / 2],
    zoom: 0.6 + view.hover * 0.06,
  });
  drawCube(context, project, 1, seconds, { waves: 4 });
}

/** A curved wall split into two outputs. */
function curved(context, view, seconds) {
  const project = orbitCamera(view, {
    yaw: 0.5 * Math.sin(seconds * 0.22),
    pitch: 0.3,
    distance: 4.4,
    target: [0, 0.55, 0.5],
    zoom: 0.74 + view.hover * 0.06,
  });
  const radius = 1.5;
  const span = 2.4;
  const wallHeight = 1.1;
  const columns = 28;
  const pointOnWall = (column, y) => {
    const angle = -span / 2 + (span * column) / columns;
    return [Math.sin(angle) * radius, y, 1.1 - Math.cos(angle) * radius];
  };
  context.beginPath();
  for (let i = 0; i <= columns; i++) addSegment(context, project, pointOnWall(i, 0), pointOnWall(i, wallHeight));
  for (let i = 0; i <= columns; i += 2) {
    addSegment(context, project, pointOnWall(i, 0), [0, 0, 1.1]);
    addSegment(context, project, pointOnWall(i, wallHeight), [0, wallHeight, 1.1]);
  }
  strokePath(context, LINE_COLOUR, 1, 0.12);
  context.beginPath();
  for (const y of [0, wallHeight])
    addPath(
      context,
      project,
      samples(columns, (u) => pointOnWall(u * columns, y)),
    );
  addSegment(context, project, pointOnWall(0, 0), pointOnWall(0, wallHeight));
  addSegment(context, project, pointOnWall(columns, 0), pointOnWall(columns, wallHeight));
  strokePath(context, LINE_COLOUR, 1.4, 0.55);
  // where the two outputs meet
  context.beginPath();
  addSegment(context, project, pointOnWall(columns / 2, -0.05), pointOnWall(columns / 2, wallHeight + 0.05));
  strokePath(context, ACCENT, 1.6, 0.9);
  for (let k = 0; k < 4; k++) {
    const y = ((k / 4) * wallHeight + seconds * 0.12) % wallHeight;
    context.beginPath();
    addPath(
      context,
      project,
      samples(columns, (u) => pointOnWall(u * columns, clamp(y + 0.05 * Math.sin(u * columns * 0.5 + seconds * 1.4 + k), 0, wallHeight))),
    );
    strokePath(context, LINE_COLOUR, 1.1, 0.35);
  }
  drawLabel(context, 'WALL L', project(pointOnWall(columns * 0.25, wallHeight + 0.12)), -20, 0);
  drawLabel(context, 'WALL R', project(pointOnWall(columns * 0.75, wallHeight + 0.12)), -20, 0);
}

/** A row of monitors on a desk: a wide screen between two turned-in ones. */
function desk(context, view, seconds) {
  const project = orbitCamera(view, {
    yaw: 0.45 * Math.sin(seconds * 0.24),
    pitch: 0.18,
    distance: 4.2,
    target: [0, 0.4, 0],
    zoom: 0.8 + view.hover * 0.06,
  });
  const monitor = (centreX, centreZ, turn, width, height) => {
    const pointOn = (u, v) => [
      centreX + (u - 0.5) * width * Math.cos(turn),
      0.15 + v * height,
      centreZ + (u - 0.5) * width * Math.sin(turn),
    ];
    context.beginPath();
    addPath(context, project, [pointOn(0, 0), pointOn(1, 0), pointOn(1, 1), pointOn(0, 1)], true);
    strokePath(context, LINE_COLOUR, 1.4, 0.6);
    context.beginPath();
    for (let k = 0; k < 3; k++) {
      const v = (k / 3 + seconds * 0.15) % 1;
      addPath(
        context,
        project,
        samples(20, (u) => pointOn(u, clamp(v + 0.04 * Math.sin(u * 14 + seconds * 2 + k), 0, 1))),
      );
    }
    strokePath(context, LINE_COLOUR, 1, 0.3);
    context.beginPath();
    addSegment(context, project, pointOn(0.5, 0), [centreX, 0, centreZ]);
    strokePath(context, LINE_COLOUR, 1, 0.3);
  };
  monitor(0, 0, 0, 1.6, 0.45);
  monitor(-1.15, 0.28, -0.5, 0.78, 0.44);
  monitor(1.15, 0.28, 0.5, 0.78, 0.44);
  context.beginPath();
  addPath(
    context,
    project,
    [
      [-1.7, 0, -0.3],
      [1.7, 0, -0.3],
      [1.7, 0, 0.8],
      [-1.7, 0, 0.8],
    ],
    true,
  );
  strokePath(context, LINE_COLOUR, 1, 0.15);
  context.beginPath();
  addPath(context, project, [
    [-0.8, 0.148, 0.001],
    [-0.8 + 1.6 * ((seconds * 0.2) % 1), 0.148, 0.001],
  ]);
  strokePath(context, ACCENT, 2, 0.9);
}

/** The strip of lines at the top of each docs page. */
function strip(context, view, seconds) {
  const project = orbitCamera(view, { yaw: 0, pitch: 1.05, distance: 6, target: [0, 0, 0], zoom: 2.2 });
  const waveAt = (x, z) => [x, 0.12 * Math.sin(x * 1.3 + seconds * 0.8 + z * 2), z];
  context.beginPath();
  for (let k = 0; k < 9; k++) {
    const z = -2 + k * 0.5 - ((seconds * 0.25) % 0.5);
    addPath(
      context,
      project,
      samples(40, (u) => waveAt(-6 + u * 12, z)),
    );
  }
  for (let i = 0; i <= 40; i++) addSegment(context, project, [-6 + i * 0.3, 0, -2], [-6 + i * 0.3, 0, 2.5]);
  strokePath(context, LINE_COLOUR, 1, 0.14);
  context.beginPath();
  addPath(
    context,
    project,
    samples(40, (u) => waveAt(-6 + u * 12, 0.5)),
  );
  strokePath(context, ACCENT, 1.4, 0.8);
}

/** A tablet sending steps to the cube, for the remote page. */
function remote(context, view, seconds) {
  const { width, height } = view;
  const tablet = { x: width * 0.1, y: height * 0.3, width: width * 0.2, height: height * 0.4 };
  const project = orbitCamera(view, { yaw: -0.5, pitch: 0.25, distance: 5, target: [0, HEIGHT / 2, DEPTH / 2], zoom: 0.42 });
  context.save();
  context.translate(width * 0.2, 0);
  drawCube(context, project, 1, seconds, { waves: 3 });
  context.restore();
  context.strokeStyle = LINE_COLOUR;
  context.globalAlpha = 0.6;
  context.lineWidth = 1.4;
  context.strokeRect(tablet.x, tablet.y, tablet.width, tablet.height);
  context.globalAlpha = 1;
  const rowHeight = (tablet.height - 28) / 4;
  const current = Math.floor(seconds * 0.8) % 4;
  for (let i = 0; i < 4; i++) {
    context.fillStyle = i === current ? ACCENT : '#2a2a2a';
    context.fillRect(tablet.x + 10, tablet.y + 14 + i * rowHeight, tablet.width - 20, rowHeight - 6);
  }
  const from = [tablet.x + tablet.width + 6, tablet.y + tablet.height / 2];
  const to = [width * 0.6, height * 0.5];
  context.setLineDash([3, 5]);
  context.beginPath();
  context.moveTo(from[0], from[1]);
  context.lineTo(to[0], to[1]);
  strokePath(context, LINE_COLOUR, 1, 0.3);
  context.setLineDash([]);
  context.fillStyle = ACCENT;
  for (let k = 0; k < 3; k++) {
    const along = (seconds * 0.6 + k / 3) % 1;
    context.fillRect(from[0] + (to[0] - from[0]) * along - 2, from[1] + (to[1] - from[1]) * along - 2, 4, 4);
  }
}

export const DRAWINGS = { waves, hero, fold, cube, curved, desk, nodes: drawNodes, strip, remote };
