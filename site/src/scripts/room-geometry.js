// The cube: a back wall, left and right walls, a floor and a ceiling, open at the front.
// The back wall stands on the x axis at z = 0. The other four surfaces hinge on its edges, so one "fold" number
// swings them from lying flat round the back wall (0) to standing as the room (1).

export const ROOM = { width: 2, height: 1.2, depth: 1.1 };

/** Where someone stands in the room. Content is drawn as seen from here, like in the app. */
export const VIEWER = [0, 0.72, 0.66];

const HALF = ROOM.width / 2;

// Each surface maps (u, v) in 0..1 to a point. u runs along the hinge, v runs away from the back wall.
// inward(angle) is the direction the surface's lit side faces.
export const SURFACES = [
  {
    name: 'back',
    point: (u, v) => [-HALF + u * ROOM.width, v * ROOM.height, 0],
    inward: () => [0, 0, 1],
  },
  {
    name: 'left',
    point: (u, v, angle) => [-HALF - v * ROOM.depth * Math.cos(angle), u * ROOM.height, v * ROOM.depth * Math.sin(angle)],
    inward: (angle) => [Math.sin(angle), 0, Math.cos(angle)],
  },
  {
    name: 'right',
    point: (u, v, angle) => [HALF + v * ROOM.depth * Math.cos(angle), u * ROOM.height, v * ROOM.depth * Math.sin(angle)],
    inward: (angle) => [-Math.sin(angle), 0, Math.cos(angle)],
  },
  {
    name: 'ceiling',
    point: (u, v, angle) => [-HALF + u * ROOM.width, ROOM.height + v * ROOM.depth * Math.cos(angle), v * ROOM.depth * Math.sin(angle)],
    inward: (angle) => [0, -Math.sin(angle), Math.cos(angle)],
  },
  {
    name: 'floor',
    point: (u, v, angle) => [-HALF + u * ROOM.width, -v * ROOM.depth * Math.cos(angle), v * ROOM.depth * Math.sin(angle)],
    inward: (angle) => [0, Math.sin(angle), Math.cos(angle)],
  },
];

export const foldAngle = (fold) => (fold * Math.PI) / 2;

// two triangles, then the outline, as (u, v) corners
const TRIANGLE_CORNERS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 0],
  [1, 1],
  [0, 1],
];
const OUTLINE_CORNERS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

/** The corner points of a surface at a fold, flattened to x, y, z, x, y, z… for a vertex buffer. */
export function trianglePoints(surface, fold) {
  return TRIANGLE_CORNERS.flatMap(([u, v]) => surface.point(u, v, foldAngle(fold)));
}

export function outlinePoints(surface, fold) {
  return OUTLINE_CORNERS.flatMap(([u, v]) => surface.point(u, v, foldAngle(fold)));
}

export function centre(surface, fold) {
  return surface.point(0.5, 0.5, foldAngle(fold));
}
