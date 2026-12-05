// The small animated drawing for each kind of content, by the name used in a canvas's data-icon attribute.
// Each gets the kind's own colour.

import { TAU, ease, samples } from './math.js';
import { orbitCamera, addPath, addSegment, strokePath } from './canvas.js';
import { ACCENT, LINE_COLOUR, cssColour } from './page.js';
import { WALL_STRIP, HEIGHT, DEPTH, cubeOutlines, pointOnWalls } from './cube.js';

/** A wireframe globe turning, for 360 content. */
function pano(context, view, seconds, colour) {
  const project = orbitCamera(view, { yaw: seconds * 0.6, pitch: 0.35, distance: 3.2, target: [0, 0, 0], zoom: 0.55 });
  context.beginPath();
  for (let i = 0; i < 8; i++) {
    const longitude = (i / 8) * Math.PI;
    addPath(
      context,
      project,
      samples(24, (k) => [Math.cos(k * TAU) * Math.cos(longitude), Math.sin(k * TAU), Math.cos(k * TAU) * Math.sin(longitude)]),
    );
  }
  for (const y of [-0.5, 0, 0.5]) {
    const radius = Math.sqrt(1 - y * y);
    addPath(
      context,
      project,
      samples(24, (k) => [Math.cos(k * TAU) * radius, y, Math.sin(k * TAU) * radius]),
    );
  }
  strokePath(context, colour, 1, 0.8);
}

/** A screen with a play button and a progress bar, for pictures and videos. */
function flat(context, view, seconds, colour) {
  const { width, height } = view;
  const boxWidth = Math.min(width * 0.6, height * 1.5);
  const boxHeight = boxWidth / 1.78;
  const x = (width - boxWidth) / 2;
  const y = (height - boxHeight) / 2 - 4;
  context.strokeStyle = colour;
  context.lineWidth = 1.2;
  context.strokeRect(x, y, boxWidth, boxHeight);
  context.beginPath();
  context.moveTo(width / 2 - 6, height / 2 - 12);
  context.lineTo(width / 2 + 9, height / 2 - 4);
  context.lineTo(width / 2 - 6, height / 2 + 4);
  context.closePath();
  context.fillStyle = colour;
  context.fill();
  context.fillStyle = '#333';
  context.fillRect(x, y + boxHeight + 6, boxWidth, 2);
  context.fillStyle = colour;
  context.fillRect(x, y + boxHeight + 6, boxWidth * ((seconds * 0.2) % 1), 2);
}

/** A slide sliding away to show the next one, for slides. */
function slides(context, view, seconds, colour) {
  const { width, height } = view;
  const boxWidth = Math.min(width * 0.5, height * 1.2);
  const boxHeight = boxWidth * 0.62;
  const x = (width - boxWidth) / 2;
  const y = (height - boxHeight) / 2;
  const cycle = (seconds * 0.5) % 1;
  const leaving = cycle > 0.7 ? ease((cycle - 0.7) / 0.3) : 0;
  const slideX = x - leaving * width * 0.6;
  context.strokeStyle = colour;
  context.globalAlpha = 0.4;
  context.strokeRect(x + 8, y - 6, boxWidth, boxHeight);
  context.globalAlpha = 1;
  context.fillStyle = '#090909';
  context.fillRect(slideX, y, boxWidth, boxHeight);
  context.strokeRect(slideX, y, boxWidth, boxHeight);
  context.fillStyle = colour;
  context.fillRect(slideX + 8, y + 8, boxWidth * 0.5, 3);
  context.globalAlpha = 0.5;
  context.fillRect(slideX + 8, y + 18, boxWidth * 0.7, 2);
  context.fillRect(slideX + 8, y + 25, boxWidth * 0.6, 2);
  context.globalAlpha = 1;
}

/** A browser window scrolling, for web pages. */
function web(context, view, seconds, colour) {
  const { width, height } = view;
  const boxWidth = Math.min(width * 0.6, height * 1.6);
  const boxHeight = height - 14;
  const x = (width - boxWidth) / 2;
  const y = 7;
  context.strokeStyle = colour;
  context.lineWidth = 1.2;
  context.strokeRect(x, y, boxWidth, boxHeight);
  context.beginPath();
  context.moveTo(x, y + 12);
  context.lineTo(x + boxWidth, y + 12);
  context.stroke();
  context.fillStyle = colour;
  for (let i = 0; i < 3; i++) context.fillRect(x + 5 + i * 6, y + 5, 3, 3);
  context.save();
  context.beginPath();
  context.rect(x + 1, y + 13, boxWidth - 2, boxHeight - 14);
  context.clip();
  for (let i = 0; i < 12; i++) {
    const lineY = y + 18 + i * 9 - ((seconds * 14) % 9);
    const heading = i % 4 === 0;
    context.globalAlpha = heading ? 0.9 : 0.4;
    context.fillRect(x + 8, lineY, (boxWidth - 16) * (heading ? 0.5 : 0.6 + 0.3 * Math.sin(i * 3.1)), 2);
  }
  context.restore();
  context.globalAlpha = 1;
}

/** A room with a wave running round its walls, for volume pages. */
function volume(context, view, seconds, colour) {
  const project = orbitCamera(view, {
    yaw: 0.6 * Math.sin(seconds * 0.8) + 0.4,
    pitch: 0.3,
    distance: 5,
    target: [0, HEIGHT / 2, DEPTH / 2],
    zoom: 0.62,
  });
  context.beginPath();
  for (const outline of cubeOutlines(1)) addPath(context, project, outline);
  strokePath(context, colour, 1.2, 0.9);
  context.beginPath();
  addPath(
    context,
    project,
    samples(30, (u) => pointOnWalls(WALL_STRIP * u, HEIGHT * 0.5 + 0.12 * Math.sin(u * 10 + seconds * 2), 1)),
  );
  strokePath(context, LINE_COLOUR, 1, 0.5);
}

/** A turning octahedron, for 3D models. */
function model(context, view, seconds, colour) {
  const project = orbitCamera(view, {
    yaw: seconds * 0.7,
    pitch: 0.5 + 0.2 * Math.sin(seconds * 0.5),
    distance: 4,
    target: [0, 0, 0],
    zoom: 0.95,
  });
  const corners = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  const opposite = (a, b) => Math.abs(a[0] + b[0]) + Math.abs(a[1] + b[1]) + Math.abs(a[2] + b[2]) < 0.5;
  context.beginPath();
  corners.forEach((a, i) => corners.slice(i + 1).forEach((b) => !opposite(a, b) && addSegment(context, project, a, b)));
  strokePath(context, colour, 1.2, 0.9);
}

/** Waves moving across, for visuals. */
function visual(context, view, seconds, colour) {
  const { width, height } = view;
  for (let k = 0; k < 6; k++) {
    context.beginPath();
    for (let i = 0; i <= 40; i++) {
      const x = width * 0.1 + (width * 0.8 * i) / 40;
      const y = height / 2 + (k - 2.5) * 8 + 9 * Math.sin(i * 0.3 + seconds * 2 + k * 0.7) * Math.sin(seconds * 0.5 + k);
      if (i) context.lineTo(x, y);
      else context.moveTo(x, y);
    }
    strokePath(context, k === 2 ? ACCENT : colour, 1.2, 0.8);
  }
}

/** A word being typed, for text. */
function text(context, view, seconds, colour) {
  const word = 'WELCOME';
  const shown = Math.min(word.length, Math.floor((seconds * 4) % (word.length + 6)));
  context.font = '700 22px ' + cssColour('mono');
  context.fillStyle = LINE_COLOUR;
  const x = (view.width - context.measureText(word).width) / 2;
  const y = view.height / 2 + 8;
  context.fillText(word.slice(0, shown), x, y);
  if (Math.floor(seconds * 2) % 2 === 0) {
    context.fillStyle = colour;
    context.fillRect(x + context.measureText(word.slice(0, shown)).width + 2, y - 18, 2, 22);
  }
}

/** A gradient slowly changing hue, for colours. */
function colours(context, view, seconds) {
  const { width, height } = view;
  const x = width * 0.15;
  const y = height * 0.25;
  const hue = (seconds * 30) % 360;
  const gradient = context.createLinearGradient(x, 0, x + width * 0.7, 0);
  gradient.addColorStop(0, `hsl(${hue},55%,45%)`);
  gradient.addColorStop(1, `hsl(${(hue + 120) % 360},55%,40%)`);
  context.fillStyle = gradient;
  context.fillRect(x, y, width * 0.7, height * 0.5);
  context.strokeStyle = LINE_COLOUR;
  context.globalAlpha = 0.3;
  context.strokeRect(x + 0.5, y + 0.5, width * 0.7 - 1, height * 0.5 - 1);
  context.globalAlpha = 1;
}

/** A lens with turning blades and a recording light, for cameras. */
function camera(context, view, seconds, colour) {
  const centreX = view.width / 2;
  const centreY = view.height / 2;
  const radius = Math.min(view.width, view.height) * 0.36;
  context.strokeStyle = colour;
  context.lineWidth = 1.2;
  for (const ring of [1, 0.72]) {
    context.beginPath();
    context.arc(centreX, centreY, radius * ring, 0, TAU);
    context.stroke();
  }
  context.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * TAU + seconds * 0.6;
    context.moveTo(centreX + Math.cos(angle) * radius * 0.72, centreY + Math.sin(angle) * radius * 0.72);
    context.lineTo(centreX + Math.cos(angle + 1.2) * radius * 0.3, centreY + Math.sin(angle + 1.2) * radius * 0.3);
  }
  context.globalAlpha = 0.6;
  context.stroke();
  context.globalAlpha = 1;
  if (Math.floor(seconds * 1.2) % 2 === 0) {
    context.fillStyle = cssColour('t-colour');
    context.beginPath();
    context.arc(centreX + radius + 8, centreY - radius + 4, 3, 0, TAU);
    context.fill();
  }
}

/** A desktop with windows and a moving pointer, for screen capture. */
function screen(context, view, seconds, colour) {
  const { width, height } = view;
  const boxWidth = Math.min(width * 0.62, height * 1.7);
  const boxHeight = height - 18;
  const x = (width - boxWidth) / 2;
  const y = 6;
  context.strokeStyle = colour;
  context.lineWidth = 1.2;
  context.strokeRect(x, y, boxWidth, boxHeight);
  context.globalAlpha = 0.35;
  context.strokeRect(x + 8, y + 8, boxWidth * 0.45, boxHeight * 0.5);
  context.strokeRect(x + boxWidth * 0.55, y + 14, boxWidth * 0.38, boxHeight * 0.6);
  context.globalAlpha = 1;
  const pointerX = x + boxWidth * (0.5 + 0.35 * Math.sin(seconds * 0.9));
  const pointerY = y + boxHeight * (0.5 + 0.3 * Math.sin(seconds * 1.3));
  context.beginPath();
  context.moveTo(pointerX, pointerY);
  context.lineTo(pointerX, pointerY + 11);
  context.lineTo(pointerX + 3, pointerY + 8);
  context.lineTo(pointerX + 7, pointerY + 9);
  context.closePath();
  context.fillStyle = LINE_COLOUR;
  context.fill();
  context.fillStyle = colour;
  context.fillRect(width / 2 - 10, y + boxHeight + 4, 20, 2);
}

export const ICONS = { pano, flat, slides, web, volume, model, visual, text, colour: colours, camera, screen };
