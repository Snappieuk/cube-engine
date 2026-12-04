// The CSS matrix3d that stretches a flat box onto any four corners on screen. Used to put a section onto a wall
// of the cube while the camera is moving.

/**
 * Maps a width by height box onto four screen corners, given as [x, y] in the order top left, top right,
 * bottom right, bottom left.
 */
export function quadMatrix(width, height, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const dy3 = y0 - y1 + y2 - y3;
  const determinant = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const perspectiveX = (dx3 * dy2 - dx2 * dy3) / determinant;
  const perspectiveY = (dx1 * dy3 - dx3 * dy1) / determinant;
  const acrossX = x1 - x0 + perspectiveX * x1;
  const acrossY = y1 - y0 + perspectiveX * y1;
  const downX = x3 - x0 + perspectiveY * x3;
  const downY = y3 - y0 + perspectiveY * y3;
  const matrix = [
    acrossX / width,
    acrossY / width,
    0,
    perspectiveX / width,
    downX / height,
    downY / height,
    0,
    perspectiveY / height,
    0,
    0,
    1,
    0,
    x0,
    y0,
    0,
    1,
  ];
  return `matrix3d(${matrix.map((value) => +value.toFixed(8)).join(',')})`;
}
