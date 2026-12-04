// A drawing of a small node network: boxes joined by wires, with dots travelling along the wires to an output
// that shows moving lines. It stands in for the node editor on the home page.

const LINE = '#ebebeb';
const ACCENT = '#e0b84a';
const DOT_SPEED = 0.35; // trips along a wire each second
const DOTS_PER_WIRE = 3;

// positions and sizes as fractions of the canvas
const BOXES = [
  { name: 'NOISE', x: 0.05, y: 0.16 },
  { name: 'TIME', x: 0.05, y: 0.62 },
  { name: 'WARP', x: 0.31, y: 0.39 },
  { name: 'COLOUR', x: 0.55, y: 0.39 },
];
const BOX_SIZE = { width: 0.17, height: 0.2 };
const OUTPUT = { x: 0.79, y: 0.14, width: 0.17, height: 0.72 };
// each wire joins the right side of one box to the left side of the next (or to the output)
const WIRES = [
  [BOXES[0], BOXES[2]],
  [BOXES[1], BOXES[2]],
  [BOXES[2], BOXES[3]],
  [BOXES[3], OUTPUT],
];

const rightSide = (box) => [box.x + BOX_SIZE.width, box.y + BOX_SIZE.height / 2];
const leftSide = (box) => [box.x, box.y + (box.height ?? BOX_SIZE.height) / 2];

/** A point part of the way along the S-shaped wire between two points. */
function pointOnWire([startX, startY], [endX, endY], along) {
  const bend = (endX - startX) / 2;
  const rest = 1 - along;
  const x = rest ** 3 * startX + 3 * rest ** 2 * along * (startX + bend) + 3 * rest * along ** 2 * (endX - bend) + along ** 3 * endX;
  const y = rest ** 3 * startY + 3 * rest ** 2 * along * startY + 3 * rest * along ** 2 * endY + along ** 3 * endY;
  return [x, y];
}

function drawWires(context, width, height, seconds) {
  WIRES.forEach(([from, to], wireIndex) => {
    const start = rightSide(from);
    const end = leftSide(to);
    const bend = (end[0] - start[0]) / 2;
    context.strokeStyle = LINE;
    context.globalAlpha = 0.45;
    context.beginPath();
    context.moveTo(start[0] * width, start[1] * height);
    context.bezierCurveTo(
      (start[0] + bend) * width,
      start[1] * height,
      (end[0] - bend) * width,
      end[1] * height,
      end[0] * width,
      end[1] * height,
    );
    context.stroke();
    context.globalAlpha = 1;
    context.fillStyle = ACCENT;
    for (let dot = 0; dot < DOTS_PER_WIRE; dot++) {
      const [x, y] = pointOnWire(start, end, (seconds * DOT_SPEED + dot / DOTS_PER_WIRE + wireIndex * 0.13) % 1);
      context.fillRect(x * width - 1.5, y * height - 1.5, 3, 3);
    }
  });
}

function drawBoxes(context, width, height, seconds) {
  context.font = `500 ${Math.max(9, width * 0.016)}px "Cascadia Mono", Consolas, monospace`;
  BOXES.forEach((box, boxIndex) => {
    const left = box.x * width;
    const top = box.y * height;
    const boxWidth = BOX_SIZE.width * width;
    const boxHeight = BOX_SIZE.height * height;
    context.globalAlpha = 0.8;
    context.strokeStyle = LINE;
    context.strokeRect(left + 0.5, top + 0.5, boxWidth, boxHeight);
    context.fillStyle = LINE;
    context.fillText(box.name, left + 10, top + 20);
    // the small preview inside each box
    context.globalAlpha = 0.5;
    context.beginPath();
    for (let step = 0; step <= 24; step++) {
      const x = left + 10 + ((boxWidth - 20) * step) / 24;
      const y = top + boxHeight * 0.68 + boxHeight * 0.1 * Math.sin(step * 0.7 + seconds * 2 + boxIndex * 2);
      if (step === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();
  });
}

function drawOutput(context, width, height, seconds) {
  const left = OUTPUT.x * width;
  const top = OUTPUT.y * height;
  const outputWidth = OUTPUT.width * width;
  const outputHeight = OUTPUT.height * height;
  const rows = 16;
  context.save();
  context.beginPath();
  context.rect(left, top, outputWidth, outputHeight);
  context.clip();
  for (let row = 0; row < rows; row++) {
    context.strokeStyle = row % 4 === 0 ? ACCENT : LINE;
    context.globalAlpha = row % 4 === 0 ? 0.9 : 0.35;
    context.beginPath();
    for (let step = 0; step <= 30; step++) {
      const x = left + (outputWidth * step) / 30;
      const y =
        top +
        (outputHeight * row) / (rows - 1) +
        9 * Math.sin(step * 0.4 + seconds * 1.6 + row * 0.6) +
        5 * Math.sin(step * 0.17 - seconds + row);
      if (step === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();
  }
  context.restore();
  context.globalAlpha = 0.8;
  context.strokeStyle = LINE;
  context.strokeRect(left + 0.5, top + 0.5, outputWidth, outputHeight);
}

export function setUpNodeDrawing(reducedMotion) {
  const canvas = document.querySelector('canvas[data-node-drawing]');
  if (!canvas) return;
  const context = canvas.getContext('2d');
  let visible = false;

  function draw(time) {
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.lineWidth = 0.8;
    const seconds = reducedMotion ? 1 : time / 1000;
    drawWires(context, width, height, seconds);
    drawBoxes(context, width, height, seconds);
    drawOutput(context, width, height, seconds);
    if (visible && !reducedMotion) requestAnimationFrame(draw);
  }

  new IntersectionObserver(([entry]) => {
    const wasVisible = visible;
    visible = entry.isIntersecting;
    if (visible && !wasVisible) requestAnimationFrame(draw);
  }).observe(canvas);
}
