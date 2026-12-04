// The node editor drawing: boxes joined by wires, with dots running along the wires into an output of waves.

import { ACCENT, cssColour } from './page.js';
import { strokePath, drawLabel } from './canvas.js';

/** A point along a wire from start to end, which leaves and arrives horizontally. along runs 0 to 1. */
function pointOnWire(start, end, along) {
  const pull = (end[0] - start[0]) * 0.5;
  const rest = 1 - along;
  const x =
    rest ** 3 * start[0] + 3 * rest ** 2 * along * (start[0] + pull) + 3 * rest * along ** 2 * (end[0] - pull) + along ** 3 * end[0];
  const y = rest ** 3 * start[1] + 3 * rest ** 2 * along * start[1] + 3 * rest * along ** 2 * end[1] + along ** 3 * end[1];
  return [x, y];
}

function drawWire(context, start, end, seconds, offset) {
  const pull = (end[0] - start[0]) * 0.5;
  context.beginPath();
  context.moveTo(start[0], start[1]);
  context.bezierCurveTo(start[0] + pull, start[1], end[0] - pull, end[1], end[0], end[1]);
  strokePath(context, '#ebebeb', 1.2, 0.35);
  context.fillStyle = ACCENT;
  for (let k = 0; k < 3; k++) {
    const [x, y] = pointOnWire(start, end, (seconds * 0.5 + k / 3 + offset) % 1);
    context.fillRect(x - 2, y - 2, 4, 4);
  }
}

function drawNodeBox(context, node, sizeScale, seconds) {
  context.fillStyle = '#131313';
  context.fillRect(node.x, node.y, node.width, node.height);
  context.fillStyle = node.colour;
  context.fillRect(node.x, node.y, node.width, 3);
  context.strokeStyle = '#333';
  context.lineWidth = 1;
  context.strokeRect(node.x + 0.5, node.y + 0.5, node.width - 1, node.height - 1);
  context.fillStyle = '#d2d2d2';
  context.font = '600 ' + Math.round(10 * Math.max(0.8, sizeScale)) + 'px ' + cssColour('mono');
  context.fillText(node.title, node.x + 10, node.y + 22 * sizeScale);
  // a small preview of what the box makes
  context.beginPath();
  for (let i = 0; i <= 20; i++) {
    const x = node.x + 10 + ((node.width - 20) * i) / 20;
    const y = node.y + node.height - 14 * sizeScale + 5 * sizeScale * Math.sin(i * 0.8 + seconds * 2 + node.x);
    if (i) context.lineTo(x, y);
    else context.moveTo(x, y);
  }
  strokePath(context, node.colour, 1, 0.8);
}

function drawOutput(context, output, seconds) {
  context.save();
  context.beginPath();
  context.rect(output.x, output.y, output.width, output.height);
  context.clip();
  context.fillStyle = '#0c0c0c';
  context.fillRect(output.x, output.y, output.width, output.height);
  for (let k = 0; k < 14; k++) {
    context.beginPath();
    for (let i = 0; i <= 30; i++) {
      const x = output.x + (output.width * i) / 30;
      const y =
        output.y + output.height * (k / 13) + 10 * Math.sin(i * 0.4 + seconds * 1.6 + k * 0.6) + 6 * Math.sin(i * 0.17 - seconds + k);
      if (i) context.lineTo(x, y);
      else context.moveTo(x, y);
    }
    strokePath(context, k % 4 === 0 ? ACCENT : cssColour('t-model'), 1.2, k % 4 === 0 ? 0.8 : 0.3);
  }
  context.restore();
  context.strokeStyle = '#555';
  context.strokeRect(output.x + 0.5, output.y + 0.5, output.width - 1, output.height - 1);
  drawLabel(context, 'OUT', [output.x, output.y], 0, -8);
}

export function drawNodes(context, view, seconds) {
  const { width, height } = view;
  const sizeScale = Math.min(1, width / 620);
  const node = (x, y, title, colour) => ({ x: x * width, y: y * height, width: 128 * sizeScale, height: 58 * sizeScale, title, colour });
  const nodes = [
    node(0.06, 0.18, 'NOISE', cssColour('t-visual')),
    node(0.06, 0.6, 'TIME', '#4a7fc1'),
    node(0.34, 0.38, 'WARP', cssColour('t-pano')),
    node(0.6, 0.38, 'COLOUR', cssColour('t-model')),
  ];
  const output = { x: width * 0.78, y: height * 0.16, width: width * 0.19, height: height * 0.68 };
  const outPort = (box) => [box.x + box.width, box.y + box.height / 2];
  const inPort = (box) => [box.x, box.y + box.height / 2];
  const wires = [
    [0, 2],
    [1, 2],
    [2, 3],
    [3, 'out'],
  ];
  for (const [from, to] of wires) {
    const end = to === 'out' ? [output.x, output.y + output.height / 2] : inPort(nodes[to]);
    drawWire(context, outPort(nodes[from]), end, seconds, from * 0.13);
  }
  for (const box of nodes) drawNodeBox(context, box, sizeScale, seconds);
  drawOutput(context, output, seconds);
}
