// The small turning wireframe drawings of each kind of room, on a 2D canvas. They turn at one steady speed.

import { SURFACES, foldAngle } from './room-geometry.js';

const LINE = '#ebebeb';
const GRID_DIVISIONS = 8;
const TURN_SPEED = 0.25; // how fast the drawings sway, in radians of phase a second

// A room is a list of outlines. Each outline is a list of [x, y, z] points, closed back to its start.
const closedFold = foldAngle(1);
const SURFACE_CORNERS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const ROOM_OUTLINES = {
  cube: {
    lookAt: [0, 0.6, 0.55],
    distance: 5,
    outlines: SURFACES.map((surface) => SURFACE_CORNERS.map(([u, v]) => surface.point(u, v, closedFold))),
    gridLines: SURFACES.flatMap(surfaceGrid),
  },
  curved: { lookAt: [0, 0.55, 0.5], distance: 4.4, ...curvedWall() },
  desk: { lookAt: [0, 0.4, 0], distance: 4.2, outlines: deskOutlines() },
};

/** Lines across a surface of the cube, eight each way. */
function surfaceGrid(surface) {
  const lines = [];
  for (let step = 1; step < GRID_DIVISIONS; step++) {
    const along = step / GRID_DIVISIONS;
    lines.push([surface.point(along, 0, closedFold), surface.point(along, 1, closedFold)]);
    lines.push([surface.point(0, along, closedFold), surface.point(1, along, closedFold)]);
  }
  return lines;
}

function curvedWall() {
  const radius = 1.5;
  const sweep = 2.4;
  const height = 1.1;
  const steps = 24;
  const onWall = (step, y) => {
    const angle = -sweep / 2 + (sweep * step) / steps;
    return [Math.sin(angle) * radius, y, 1.1 - Math.cos(angle) * radius];
  };
  const half = (from, to) => {
    const bottom = [];
    const top = [];
    for (let step = from; step <= to; step++) {
      bottom.push(onWall(step, 0));
      top.unshift(onWall(step, height));
    }
    return [...bottom, ...top];
  };
  const floor = [];
  for (let step = 0; step <= steps; step++) floor.push(onWall(step, 0));
  const uprights = [];
  for (let step = 1; step < steps; step++) uprights.push([onWall(step, 0), onWall(step, height)]);
  const outlines = [half(0, steps / 2), half(steps / 2, steps), floor, floor.map(([x, , z]) => [x, height, z])];
  return { outlines, gridLines: uprights };
}

function deskOutlines() {
  const screen = (centreX, centreZ, turn, width, height) => {
    const across = [Math.cos(turn) * width * 0.5, Math.sin(turn) * width * 0.5];
    return [
      [centreX - across[0], 0.15, centreZ - across[1]],
      [centreX + across[0], 0.15, centreZ + across[1]],
      [centreX + across[0], 0.15 + height, centreZ + across[1]],
      [centreX - across[0], 0.15 + height, centreZ - across[1]],
    ];
  };
  const desk = [
    [-1.7, 0, -0.3],
    [1.7, 0, -0.3],
    [1.7, 0, 0.8],
    [-1.7, 0, 0.8],
  ];
  return [screen(0, 0, 0, 1.6, 0.45), screen(-1.15, 0.28, -0.5, 0.78, 0.44), screen(1.15, 0.28, 0.5, 0.78, 0.44), desk];
}

/** Turns a 3D point into canvas pixels for a camera circling `lookAt` at the given yaw. */
function projector(width, height, room, yaw) {
  const pitch = 0.25;
  const focal = Math.min(width, height * 1.6) * 0.7;
  return ([x, y, z]) => {
    const dx = x - room.lookAt[0];
    const dy = y - room.lookAt[1];
    const dz = z - room.lookAt[2];
    const turnedX = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const turnedZ = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    const tiltedY = dy * Math.cos(pitch) - turnedZ * Math.sin(pitch);
    const depth = room.distance - (dy * Math.sin(pitch) + turnedZ * Math.cos(pitch));
    return [width / 2 + (turnedX * focal) / depth, height / 2 - (tiltedY * focal) / depth];
  };
}

function drawRoom(context, width, height, room, seconds) {
  const project = projector(width, height, room, Math.sin(seconds * TURN_SPEED) * 0.6);
  context.clearRect(0, 0, width, height);
  context.strokeStyle = LINE;
  strokeLines(context, project, room.gridLines ?? [], { width: 0.5, opacity: 0.22, closed: false });
  strokeLines(context, project, room.outlines, { width: 0.8, opacity: 0.8, closed: true });
}

function strokeLines(context, project, lines, { width, opacity, closed }) {
  context.lineWidth = width;
  context.globalAlpha = opacity;
  context.beginPath();
  for (const line of lines) {
    line.forEach((point, i) => {
      const [x, y] = project(point);
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    if (closed) context.closePath();
  }
  context.stroke();
}

export function setUpRoomDrawings(reducedMotion) {
  for (const canvas of document.querySelectorAll('canvas[data-room]')) {
    const room = ROOM_OUTLINES[canvas.dataset.room];
    if (!room) continue;
    const context = canvas.getContext('2d');
    let visible = false;

    const draw = (time) => {
      const scale = Math.min(2, window.devicePixelRatio || 1);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      drawRoom(context, width, height, room, reducedMotion ? 1.5 : time / 1000);
      if (visible && !reducedMotion) requestAnimationFrame(draw);
    };

    new IntersectionObserver(([entry]) => {
      const wasVisible = visible;
      visible = entry.isIntersecting;
      if (visible && !wasVisible) requestAnimationFrame(draw);
    }).observe(canvas);
  }
}
