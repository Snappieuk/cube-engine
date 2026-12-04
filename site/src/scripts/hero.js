// The hero on mid-size screens: the hero stays pinned while scrolling walks the camera into the cube, and the
// section on the back wall grows until it fills the window. (Large screens use the cube scene instead.)

import { clamp, ease } from './math.js';
import { REDUCED_MOTION } from './page.js';
import { quadMatrix } from './sheet-transform.js';
import { WIDTH, HEIGHT } from './cube.js';

/** How far the pinned hero has been scrolled through, 0 to 1. */
export function heroWalk() {
  const box = document.querySelector('.hero-scroll');
  if (!box || REDUCED_MOTION) return 0;
  const span = box.offsetHeight - innerHeight;
  return span > 20 ? clamp(-box.getBoundingClientRect().top / (span * 0.85), 0, 1) : 0;
}

const wallPanel = document.querySelector('[data-wall-panel]');

/**
 * Warps the back wall's section onto the wall's corners on screen. Towards the end of the walk the corners move out
 * to the corners of the window, so the section ends up flat and filling it.
 */
export function placeWallPanel(view, project, walk) {
  if (!wallPanel || getComputedStyle(wallPanel).position !== 'absolute') return;
  const wall = [
    [-WIDTH / 2, HEIGHT, 0],
    [WIDTH / 2, HEIGHT, 0],
    [WIDTH / 2, 0, 0],
    [-WIDTH / 2, 0, 0],
  ].map(project);
  if (wall.some((corner) => corner[2] < 0.05)) {
    wallPanel.style.visibility = 'hidden';
    return;
  }
  const flat = ease(clamp((walk - 0.5) / 0.5, 0, 1));
  const window = [
    [0, 0],
    [view.width, 0],
    [view.width, view.height],
    [0, view.height],
  ];
  const corners = wall.map(([x, y], i) => [x + (window[i][0] - x) * flat, y + (window[i][1] - y) * flat]);
  wallPanel.style.visibility = '';
  wallPanel.style.transform = quadMatrix(wallPanel.offsetWidth, wallPanel.offsetHeight, corners);
  wallPanel.classList.toggle('live', flat > 0.98);
}
