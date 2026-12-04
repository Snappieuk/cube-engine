// Small maths helpers shared by the drawings and the cube scene.

export const TAU = Math.PI * 2;
export const DEGREES = Math.PI / 180;

export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** Eases 0 to 1 in and out, so moves start and finish gently. */
export const ease = (amount) => (amount < 0.5 ? 4 * amount ** 3 : 1 - (-2 * amount + 2) ** 3 / 2);

export const mix = (a, b, amount) => a + (b - a) * amount;

// 3D points and directions as [x, y, z]
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const subtract = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, factor) => [a[0] * factor, a[1] * factor, a[2] * factor];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const normalise = (a) => scale(a, 1 / (Math.hypot(...a) || 1));
export const mixPoints = (a, b, amount) => add(a, scale(subtract(b, a), amount));

/** count + 1 points along a line or curve: pointAt gets 0 for the first and 1 for the last. */
export const samples = (count, pointAt) => Array.from({ length: count + 1 }, (unused, i) => pointAt(i / count));
