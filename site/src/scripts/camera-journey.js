// Where the room's camera sits for each station of the home page. Scrolling moves the camera from one of these
// to the next, so the wireframe room behind the page keeps changing: walking in, looking up at the ceiling,
// rising over the top, unfolding flat, folding back up.
//
// Station 0 is the hero, whose camera the hero's own buttons control, so this list starts at station 1.
//
// Outside the room, yaw and pitch say which side the camera sits on (yaw 0 is in front of the open side,
// pitch above 0 is higher than the room) and distance is how far it is from the middle of the room.
// Inside, the camera stands at the viewer's spot and yaw and pitch say where it looks (yaw 0 is the back wall,
// above 0 turns left, pitch above 0 looks up).
//
// fold:  1 the room stands up, 0 it lies flat round the back wall
// shift: slides the finished picture across the window, in half-window units
// dim:   how strongly the room shows behind the station, 0 to 1
// sway:  how far the camera drifts back and forth on its own, in radians

import { VIEWER, ROOM } from './room-geometry.js';
import { mix, mixPoints, easeInOut, clamp } from './matrix.js';

const POSES = [
  null, // the hero
  { name: 'back wall', inside: 1, yaw: 0, pitch: 0, fov: 88, fold: 1, dim: 0.27, sway: 0.12 },
  { name: 'ceiling', inside: 1, yaw: 0.2, pitch: 0.8, fov: 96, fold: 1, dim: 0.24, sway: 0.1 },
  { name: 'left wall', inside: 1, yaw: 0.95, pitch: 0.05, fov: 100, fold: 1, dim: 0.22, sway: 0.07 },
  { name: 'unfolded', inside: 0, yaw: -0.25, pitch: 0.1, distance: 6.2, fov: 40, fold: 0, shift: [-0.35, 0], dim: 0.34, sway: 0.12 },
  { name: 'from above', inside: 0, yaw: 0.6, pitch: 1.15, distance: 5, fov: 40, fold: 1, dim: 0.27, sway: 0.15 },
  { name: 'floor', inside: 1, yaw: -0.5, pitch: -0.75, fov: 96, fold: 1, dim: 0.26, sway: 0.1 },
  { name: 'far away', inside: 0, yaw: -1.05, pitch: 0.32, distance: 10, fov: 38, fold: 0.55, dim: 0.44, sway: 0.2 },
  { name: 'low corner', inside: 0, yaw: 1.15, pitch: -0.12, distance: 3.4, fov: 52, fold: 1, dim: 0.32, sway: 0.1 },
  { name: 'flat, from below', inside: 0, yaw: 0.15, pitch: -0.35, distance: 7, fov: 40, fold: 0, dim: 0.3, sway: 0.12 },
  { name: 'front', inside: 0, yaw: 0.35, pitch: 0.16, distance: 4.4, fov: 40, fold: 1, shift: [0, 0.32], dim: 0.48, sway: 0.25 },
];

const ROOM_CENTRE = [0, ROOM.height / 2, ROOM.depth / 2];

/** The camera for one pose: eye, target, field of view, picture shift, fold and dimming. */
function cameraForPose(pose, seconds) {
  const yaw = pose.yaw + Math.sin(seconds * 0.13) * pose.sway;
  const pitch = pose.pitch + Math.sin(seconds * 0.09) * pose.sway * 0.25;
  let eye;
  let target;
  if (pose.inside) {
    eye = VIEWER;
    target = [VIEWER[0] - Math.sin(yaw) * Math.cos(pitch), VIEWER[1] + Math.sin(pitch), VIEWER[2] - Math.cos(yaw) * Math.cos(pitch)];
  } else {
    const direction = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    eye = ROOM_CENTRE.map((value, i) => value + direction[i] * pose.distance);
    target = ROOM_CENTRE;
  }
  return { eye, target, fov: pose.fov, shift: pose.shift ?? [0, 0], fold: pose.fold, dim: pose.dim };
}

/** Blends two cameras. Eye and target move in straight lines, so the camera walks in and out of the room. */
export function mixCameras(a, b, amount) {
  return {
    eye: mixPoints(a.eye, b.eye, amount),
    target: mixPoints(a.target, b.target, amount),
    fov: mix(a.fov, b.fov, amount),
    shift: [mix(a.shift[0], b.shift[0], amount), mix(a.shift[1], b.shift[1], amount)],
    fold: mix(a.fold, b.fold, amount),
    dim: mix(a.dim, b.dim, amount),
  };
}

/**
 * The camera at a point on the page. `position` counts stations (1.5 is halfway from the second to the third).
 * `heroCamera` is used for station 0. The move between two stations eases in and out, so the camera rests
 * while a station is in front of you and travels while you scroll between them.
 */
export function journeyCamera(position, seconds, heroCamera) {
  const last = POSES.length - 1;
  const at = clamp(position, 0, last);
  const from = Math.floor(at);
  const to = Math.min(last, from + 1);
  const camera = (index) => (index === 0 ? heroCamera : cameraForPose(POSES[index], seconds));
  return mixCameras(camera(from), camera(to), easeInOut(at - from));
}
