// Canvas drawing helpers: a canvas that animates itself, a small 3D camera for wireframe drawings, and line helpers.

import { REDUCED_MOTION, cssColour } from './page.js';

/**
 * Runs draw(context, view, seconds) on a canvas every frame while it is on screen. The canvas keeps its size in step
 * with its layout box. view holds width and height in CSS pixels, the canvas itself, and hover, which eases from 0
 * to 1 while the pointer is over it. With reduced motion the drawing is still and only redrawn when needed.
 */
export function animateCanvas(canvas, draw) {
  const context = canvas.getContext('2d');
  const view = { width: 0, height: 0, canvas, hovered: false, hover: 0 };
  let pixelRatio = 1;
  let frameRequest = 0;
  let onScreen = false;
  let lastTime = 0;
  let seconds = 0;

  const resize = () => {
    // the layout size, not the size on screen, so a canvas inside a section warped onto a wall stays sharp
    pixelRatio = Math.min(2, devicePixelRatio || 1);
    view.width = canvas.clientWidth;
    view.height = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(view.width * pixelRatio));
    canvas.height = Math.max(1, Math.round(view.height * pixelRatio));
  };
  const redraw = () => {
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, view.width, view.height);
    draw(context, view, seconds);
  };
  const tick = (now) => {
    const step = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0;
    lastTime = now;
    view.hover += ((view.hovered ? 1 : 0) - view.hover) * Math.min(1, step * 6);
    seconds += step;
    redraw();
    frameRequest = onScreen && !REDUCED_MOTION ? requestAnimationFrame(tick) : 0;
  };

  const hoverArea = canvas.closest('[data-hover]') || canvas.parentElement;
  hoverArea.addEventListener('pointermove', () => (view.hovered = true));
  hoverArea.addEventListener('pointerleave', () => (view.hovered = false));
  new ResizeObserver(() => {
    resize();
    redraw();
  }).observe(canvas);
  const visibility = new IntersectionObserver(
    ([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen && !frameRequest && !REDUCED_MOTION) {
        lastTime = 0;
        frameRequest = requestAnimationFrame(tick);
      }
    },
    { rootMargin: '60px' },
  );
  visibility.observe(canvas);
  if (REDUCED_MOTION) {
    seconds = 2.4;
    addEventListener('scroll', () => requestAnimationFrame(redraw), { passive: true });
  }
}

/**
 * A camera that turns round a target point, for the small wireframe drawings. Returns a function that turns a 3D
 * point into [x, y, depth] on the canvas. yaw and pitch are in radians; zoom scales the picture; centreY moves the
 * target up or down the canvas (0.5 is the middle).
 */
export function orbitCamera(view, { yaw, pitch, distance, target, zoom = 0.9, centreY = 0.5 }) {
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const focal = Math.min(view.width, view.height * 1.6) * zoom;
  return (point) => {
    const x = point[0] - target[0];
    const y = point[1] - target[1];
    const z = point[2] - target[2];
    const turnedX = x * cosYaw - z * sinYaw;
    const turnedZ = x * sinYaw + z * cosYaw;
    const tiltedY = y * cosPitch - turnedZ * sinPitch;
    const depth = distance - (y * sinPitch + turnedZ * cosPitch);
    return [view.width / 2 + (turnedX * focal) / depth, view.height * centreY - (tiltedY * focal) / depth, depth];
  };
}

const NEAR = 0.05; // points closer than this to the camera, or behind it, are skipped

/** Adds a straight line between two 3D points to the current path. */
export function addSegment(context, project, from, to) {
  const start = project(from);
  const end = project(to);
  if (start[2] < NEAR || end[2] < NEAR) return;
  context.moveTo(start[0], start[1]);
  context.lineTo(end[0], end[1]);
}

/** Adds a line through a list of 3D points to the current path, breaking it where points go behind the camera. */
export function addPath(context, project, points, closed) {
  let penUp = true;
  for (const point of points) {
    const [x, y, depth] = project(point);
    if (depth < NEAR) {
      penUp = true;
      continue;
    }
    if (penUp) context.moveTo(x, y);
    else context.lineTo(x, y);
    penUp = false;
  }
  if (closed && points.length) {
    const [x, y] = project(points[0]);
    context.lineTo(x, y);
  }
}

/** Strokes the current path. */
export function strokePath(context, colour, width, alpha = 1) {
  context.strokeStyle = colour;
  context.lineWidth = width;
  context.globalAlpha = alpha;
  context.stroke();
  context.globalAlpha = 1;
}

/** A small grey label beside a point on the canvas. */
export function drawLabel(context, text, [x, y], offsetX = 6, offsetY = -6) {
  context.fillStyle = '#7a7a7a';
  context.font = '600 10px ' + cssColour('mono');
  context.fillText(text, x + offsetX, y + offsetY);
}
