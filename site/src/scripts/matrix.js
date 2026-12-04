// 4x4 matrices as 16-number arrays in column order, the way WebGL wants them. Only what the room view needs.

export function perspective(fovDegrees, aspect, near, far) {
  const scale = 1 / Math.tan((fovDegrees * Math.PI) / 360);
  const depth = 1 / (near - far);
  return [scale / aspect, 0, 0, 0, 0, scale, 0, 0, 0, 0, (far + near) * depth, -1, 0, 0, 2 * far * near * depth, 0];
}

export function lookAt(eye, target) {
  const forward = normalise(subtract(eye, target));
  const right = normalise(cross([0, 1, 0], forward));
  const up = cross(forward, right);
  return [
    right[0],
    up[0],
    forward[0],
    0,
    right[1],
    up[1],
    forward[1],
    0,
    right[2],
    up[2],
    forward[2],
    0,
    -dot(right, eye),
    -dot(up, eye),
    -dot(forward, eye),
    1,
  ];
}

/** Slides the finished picture on the screen, in units of half the canvas width and height. */
export function shiftOnScreen(x, y) {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, 0, 1];
}

export function multiply(a, b) {
  const out = new Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[column * 4 + k];
      out[column * 4 + row] = sum;
    }
  }
  return out;
}

export const subtract = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mix = (a, b, amount) => a + (b - a) * amount;
export const mixPoints = (a, b, amount) => a.map((value, i) => mix(value, b[i], amount));
export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
export const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function normalise(v) {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}
