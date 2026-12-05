// The camera of the cube scene: which way it faces, how it puts 3D points on the window, how a section's sheet is
// transformed onto its rectangle, and how it travels from one view to the next.

import { DEGREES, ease, add, subtract, scale, dot, cross, normalise, mixPoints } from './math.js';

export const FIELD_OF_VIEW = 56; // degrees, top to bottom

// Where a camera looks, from its yaw and pitch in degrees. Yaw 0 faces -z (the cube's back wall) and 90 faces -x
// (its left wall). Pitch 90 looks straight up.
export const forwardOf = (yaw, pitch) => [
  -Math.sin(yaw * DEGREES) * Math.cos(pitch * DEGREES),
  Math.sin(pitch * DEGREES),
  -Math.cos(yaw * DEGREES) * Math.cos(pitch * DEGREES),
];
export const upOf = (yaw, pitch) => [
  Math.sin(yaw * DEGREES) * Math.sin(pitch * DEGREES),
  Math.cos(pitch * DEGREES),
  Math.cos(yaw * DEGREES) * Math.sin(pitch * DEGREES),
];

/**
 * A projector for a camera { eye, yaw, pitch } on a window { width, height }. It turns a 3D point into
 * [x, y, depth] on the window, and keeps the camera's directions on projector.camera.
 */
export function projector(camera, view) {
  const forward = forwardOf(camera.yaw, camera.pitch);
  const up = upOf(camera.yaw, camera.pitch);
  const right = cross(forward, up);
  const focal = view.height / 2 / Math.tan((FIELD_OF_VIEW / 2) * DEGREES);
  const project = (point) => {
    const offset = subtract(point, camera.eye);
    const depth = dot(offset, forward);
    return [view.width / 2 + (dot(offset, right) * focal) / depth, view.height / 2 - (dot(offset, up) * focal) / depth, depth];
  };
  project.camera = { eye: camera.eye, forward, right, up, focal };
  return project;
}

/**
 * The exact CSS transform that puts a window-sized sheet onto a rectangle in the scene (corners top left, top right,
 * bottom right, bottom left), worked out from the camera itself. Parts of the sheet behind the camera are cut off by
 * the browser, so a section close to the camera stays on screen up to the window's edge.
 */
export function sheetMatrix(camera, [topLeft, topRight, , bottomLeft], view) {
  const across = scale(subtract(topRight, topLeft), 1 / view.width);
  const down = scale(subtract(bottomLeft, topLeft), 1 / view.height);
  const origin = subtract(topLeft, camera.eye);
  const axes = [across, down, origin];
  // for a point on the sheet: its depth, and its screen x and y before dividing by the depth
  const depth = axes.map((axis) => dot(axis, camera.forward));
  const screenX = axes.map((axis, i) => (view.width / 2) * depth[i] + camera.focal * dot(axis, camera.right));
  const screenY = axes.map((axis, i) => (view.height / 2) * depth[i] - camera.focal * dot(axis, camera.up));
  const matrix = [
    screenX[0],
    screenY[0],
    0,
    depth[0],
    screenX[1],
    screenY[1],
    0,
    depth[1],
    0,
    0,
    1,
    0,
    screenX[2],
    screenY[2],
    0,
    depth[2],
  ];
  // scaling everything by a positive number doesn't change the result, so keep the numbers near 1. Never flip the
  // sign: that would swap what is in front of the camera with what is behind it.
  const size = Math.abs(depth[2]) > 1e-6 ? Math.abs(depth[2]) : 1;
  return `matrix3d(${matrix.map((value) => +(value / size).toFixed(9)).join(',')})`;
}

/**
 * The camera part of the way from one view to the next. The eye curves outwards from the middle of the cube, so it
 * doesn't cut through a wall.
 */
export function travelCamera(from, to, progress, cubeCentre, curve = ease) {
  const amount = curve(progress);
  const middle = mixPoints(from.eye, to.eye, 0.5);
  const outwards = subtract(middle, cubeCentre);
  const bow = Math.hypot(...outwards) > 0.3 ? scale(normalise(outwards), Math.hypot(...subtract(from.eye, to.eye)) * 0.25) : [0, 0, 0];
  const control = add(middle, bow);
  const eye = add(add(scale(from.eye, (1 - amount) ** 2), scale(control, 2 * amount * (1 - amount))), scale(to.eye, amount ** 2));
  return { eye, yaw: from.yaw + (to.yaw - from.yaw) * amount, pitch: from.pitch + (to.pitch - from.pitch) * amount };
}
