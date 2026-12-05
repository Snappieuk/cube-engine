// The cube scene, used on large screens with motion on. The home page becomes one 3D scene: a cube over a field of
// gold and white lines, with each section on a surface of the cube, five inside and four outside. Scrolling moves
// one camera round it from section to section. When the camera rests on a surface, that section is laid flat on
// the window so it can be read and used.

import { clamp, ease, DEGREES, add, subtract, scale, dot, cross } from './math.js';
import { twoDigits } from './page.js';
import { quadMatrix } from './sheet-transform.js';
import { FIELD_OF_VIEW, forwardOf, upOf, projector, sheetMatrix, travelCamera } from './scene-camera.js';
import { CUBE, drawScene } from './scene-drawing.js';

const CENTRE = [0, CUBE.height / 2, CUBE.depth / 2];
// how much scrolling, in window heights, the camera rests on each section and takes to travel between them
const REST = 0.32;
const TRAVEL = 1.25;
const TOUR_REST = 1.5;
const STATEMENT_REST = 0.55;
// the opening view only holds for a moment before the zoom into the cube starts
const OPENING_REST = 0.12;
// the opening view, outside the front, and the view after stepping back out of the cube
const OPENING_VIEW = { eye: [0.2, 1.55, 6.2], yaw: 19, pitch: -9 };
// the way out of the cube: just outside its open front, by the front right corner, looking back across it. The camera
// passes through this view without stopping on its way round to the outside walls, so it never pulls far away.
const CORNER_VIEW = { eye: [1.85, 0.8, 2.85], yaw: 45, pitch: -6 };
// the closing view: back to the opening view, a full turn on so the camera keeps turning the same way. The download
// section fades in over it, the way the opening heading sits over the opening view.
const CLOSING_VIEW = { ...OPENING_VIEW, yaw: OPENING_VIEW.yaw + 360 };
const CLOSING_REST = 0.4;

/**
 * The surfaces, in the order the camera visits them. Each has its middle, the yaw and pitch of the camera that reads
 * it (which faces the surface straight on), its width and height, and whether it is on the outside of the cube.
 */
function surfaces() {
  const { width, height, depth } = CUBE;
  const surface = (selector, centre, facing, size, outside = false) => ({
    element: document.querySelector(selector),
    centre,
    yaw: facing[0],
    pitch: facing[1],
    width: size[0],
    height: size[1],
    outside,
  });
  return [
    surface('[data-wall-panel]', [0, height / 2, 0], [0, 0], [width, height]), // back wall
    surface('.tour', [-width / 2, height / 2, depth / 2], [90, 0], [depth, height]), // left wall
    surface('.deck', [width / 2, height / 2, depth / 2], [-90, 0], [depth, height]), // right wall
    surface('[data-chapter="Content"]', [0, 0, depth / 2], [0, -90], [width, depth]), // floor
    surface('[data-chapter="Layouts"]', [0, height, depth / 2], [0, 90], [width, depth]), // ceiling
    surface('[data-chapter="Visuals"]', [width / 2, height / 2, depth / 2], [90, 0], [depth, height], true), // right wall, outside
    surface('[data-chapter="Shows"]', [0, height / 2, 0], [180, 0], [width, height], true), // back wall, outside
    surface('.statement', [-width / 2, height / 2, depth / 2], [270, 0], [depth, height], true), // left wall, outside
  ].filter((face) => face.element);
}

/** The rectangle a section takes on its surface: as big as fits, the same shape as the window. */
function rectangleOf(face, view) {
  const halfWidth = Math.min(face.width / 2, (face.height / 2) * view.aspect);
  const halfHeight = halfWidth / view.aspect;
  const up = upOf(face.yaw, face.pitch);
  const right = cross(forwardOf(face.yaw, face.pitch), up);
  const corner = (across, upwards) => add(add(face.centre, scale(right, across * halfWidth)), scale(up, upwards * halfHeight));
  return { corners: [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)], halfHeight };
}

/** The camera that reads a section: straight on, far enough back for its rectangle to fill the window. */
function readingCamera(face, view) {
  const distance = rectangleOf(face, view).halfHeight / Math.tan((FIELD_OF_VIEW / 2) * DEGREES);
  return { eye: subtract(face.centre, scale(forwardOf(face.yaw, face.pitch), distance)), yaw: face.yaw, pitch: face.pitch };
}

/**
 * The timeline: resting on the opening view, then for each surface a travel and a rest. Between the inside and the
 * outside the camera passes through the view outside the cube without stopping.
 */
function buildTimeline(faces, view) {
  const stops = [{ view: OPENING_VIEW, face: null }];
  faces.forEach((face) => {
    if (face.outside && !stops.some((stop) => stop.passing)) stops.push({ view: CORNER_VIEW, face: null, passing: true });
    stops.push({ view: readingCamera(face, view), face });
  });
  stops.push({ view: CLOSING_VIEW, face: null, closing: true });
  const restLength = (stop) => {
    if (stop.passing) return 0;
    if (stop === stops[0]) return OPENING_REST;
    if (stop.closing) return CLOSING_REST;
    if (stop.face && stop.face.element.classList.contains('tour')) return TOUR_REST;
    if (stop.face && stop.face.element.classList.contains('statement')) return STATEMENT_REST;
    return REST;
  };
  const timeline = [];
  stops.forEach((stop, i) => {
    if (i > 0)
      timeline.push({
        kind: 'travel',
        from: stops[i - 1],
        to: stop,
        length: stop.passing || stops[i - 1].passing ? TRAVEL * 0.6 : TRAVEL,
      });
    if (restLength(stop)) timeline.push({ kind: 'rest', stop, length: restLength(stop) });
  });
  return { stops, timeline, length: timeline.reduce((sum, part) => sum + part.length, 0) };
}

/** Which part of the timeline a scroll position is in, and how far through that part. */
function partAt(timeline, position) {
  let start = 0;
  for (const part of timeline) {
    if (position < start + part.length || part === timeline[timeline.length - 1])
      return { part, progress: clamp((position - start) / part.length, 0, 1) };
    start += part.length;
  }
  return null;
}

// The cube's walls are solid from outside. Sections on the inside show only while the camera is inside the cube or
// in front of its open side, and sections on the outside only while it is outside.
const insideCube = ([x, y, z]) => Math.abs(x) < CUBE.width / 2 && y > 0 && y < CUBE.height && z > 0 && z < CUBE.depth;
const canSee = (face, eye) => (face.outside ? !insideCube(eye) : insideCube(eye) || eye[2] > CUBE.depth);

/**
 * Puts a section onto its rectangle. flat lays it onto the whole window instead, for reading: 1 at rest, easing off
 * as the camera leaves.
 */
function placeSection(face, project, { flat, presence, view }) {
  const element = face.element;
  // a wall stays empty until the camera heads for it, so the cube reads as clean lines from outside
  if (presence <= 0.001) {
    element.classList.remove('shown');
    return;
  }
  element.style.opacity = presence >= 0.999 ? '' : presence.toFixed(3);
  const { eye } = project.camera;
  const rectangle = rectangleOf(face, view).corners;
  const corners = rectangle.map(project);
  // the sheet faces the camera that reads it. From behind, or entirely behind the camera, it is hidden.
  const facing = dot(subtract(eye, face.centre), forwardOf(face.yaw, face.pitch)) < 0;
  const inFront = corners.some((corner) => corner[2] > 0.05);
  if (flat < 0.001 && (!canSee(face, eye) || !facing || !inFront)) {
    element.classList.remove('shown');
    return;
  }
  element.classList.add('shown');
  if (flat >= 0.999) element.style.transform = 'none';
  else if (flat > 0.001 && corners.every((corner) => corner[2] > 0.05)) {
    // lifting off or settling onto the window: blend the corners towards the window's corners
    const window = [
      [0, 0],
      [view.width, 0],
      [view.width, view.height],
      [0, view.height],
    ];
    element.style.transform = quadMatrix(
      view.width,
      view.height,
      corners.map(([x, y], i) => [x + (window[i][0] - x) * flat, y + (window[i][1] - y) * flat]),
    );
  } else element.style.transform = sheetMatrix(project.camera, rectangle, view);
  const nearest = Math.max(0, Math.min(...corners.map((corner) => corner[2])));
  element.style.zIndex = String(1000 + Math.round(flat * 1000) - Math.round(nearest * 50));
  element.classList.toggle('live', flat >= 0.999);
}

/** The download section fades in as the camera arrives back at the opening view. Returns how far it has come in. */
function showEnding(closing, part, progress) {
  const ending =
    part.kind === 'rest'
      ? Number(Boolean(part.stop.closing))
      : Number(Boolean(part.to.closing)) * ease(clamp((progress - 0.5) / 0.5, 0, 1));
  if (closing) {
    closing.style.opacity = ending.toFixed(3);
    closing.style.visibility = ending === 0 ? 'hidden' : 'visible';
    closing.style.transform = `translateY(${((1 - ending) * 30).toFixed(1)}px)`;
  }
  return ending;
}

/**
 * How much each section shows on its wall. Only the section the camera is at, or moving between, is there: the one
 * being left fades from its wall in the second half of the move, the one being reached fades on in the first half.
 */
function presenceOf(part, progress) {
  const presence = new Map();
  if (part.kind === 'rest') {
    if (part.stop.face) presence.set(part.stop.face, 1);
    return presence;
  }
  if (part.from.face) presence.set(part.from.face, 1 - clamp((progress - 0.45) / 0.4, 0, 1));
  if (part.to.face) presence.set(part.to.face, Math.max(presence.get(part.to.face) || 0, clamp((progress - 0.05) / 0.4, 0, 1)));
  return presence;
}

/** Each section's content sits in an inner box that shrinks to fit the window if it has to. */
function wrapSections() {
  for (const element of document.querySelectorAll('[data-stop]:not([data-nofit]), [data-wall-panel]')) {
    const inner = document.createElement('div');
    inner.className = 'stop-in';
    inner.append(...element.childNodes);
    element.append(inner);
  }
}
function fitSections() {
  for (const inner of document.querySelectorAll('.stop-in')) {
    inner.style.transform = '';
    const host = inner.parentElement;
    const display = host.style.display;
    host.style.display = 'flex'; // a hidden section has no height to measure
    const fit = clamp((innerHeight - 90) / Math.max(1, inner.scrollHeight), 0.55, 1);
    host.style.display = display;
    inner.style.transform = fit < 1 ? `scale(${fit})` : '';
  }
}

/** What moves on a section while the camera rests on it: the tour's screenshots and the statement's words. */
function restingEffects() {
  const tour = document.querySelector('.tour');
  const slides = tour ? [...tour.querySelectorAll('.slide')] : [];
  const pips = tour ? [...tour.querySelectorAll('.rail i')] : [];
  const counter = tour && tour.querySelector('.rail b');
  const words = [...document.querySelectorAll('.lit span')];
  if (slides[0]) slides[0].classList.add('on');
  return (face, progress) => {
    if (!face) return;
    if (face.element === tour && slides.length) {
      // one screenshot at a time: the scroll steps through them
      const current = clamp(Math.floor(progress * slides.length), 0, slides.length - 1);
      slides.forEach((slide, i) => slide.classList.toggle('on', i === current));
      pips.forEach((pip, i) => pip.classList.toggle('on', i <= current));
      if (counter) counter.textContent = `${twoDigits(current + 1)} / ${twoDigits(slides.length)}`;
    }
    if (face.element.classList.contains('statement')) {
      const lit = Math.round(clamp(progress * 1.3, 0, 1) * words.length);
      words.forEach((word, i) => word.classList.toggle('on', i < lit));
    }
  };
}

/** The section number and name in the top bar. */
function chapterReadout() {
  const number = document.querySelector('.chap .cn');
  const name = document.querySelector('.chap .ct');
  const chapters = [...document.querySelectorAll('[data-chapter]')];
  return (face) => {
    if (!number) return;
    const chapter = face && (face.element.dataset.chapter ? face.element : face.element.querySelector('[data-chapter]'));
    const index = chapter ? chapters.indexOf(chapter) : -1;
    number.textContent = index < 0 ? '00' : twoDigits(index + 1);
    name.textContent = index < 0 ? 'Start' : chapter.dataset.chapter;
  };
}

/**
 * The move from the last section inside the cube to the view outside it. The camera lowers its gaze early and leaves
 * through the open front of the cube, so the cube stays in view the whole way out.
 */
// the two halves of one eased move, for the two legs either side of the view outside the cube, so the camera passes
// through it without slowing down
const easeInHalf = (progress) => ease(progress / 2) * 2;
const easeOutHalf = (progress) => (ease(0.5 + progress / 2) - 0.5) * 2;
function leavingCamera(from, to, progress) {
  const amount = easeInHalf(progress);
  const exit = [0.5, CUBE.height * 0.6, CUBE.depth + 0.9];
  const eye = add(add(scale(from.eye, (1 - amount) ** 2), scale(exit, 2 * amount * (1 - amount))), scale(to.eye, amount ** 2));
  const turn = ease(clamp(progress * 1.8, 0, 1));
  return { eye, yaw: from.yaw + (to.yaw - from.yaw) * amount, pitch: from.pitch + (to.pitch - from.pitch) * turn };
}

/** Where the camera is, which sections lie flat, and which section is current, at one point of the timeline. */
function shotAt(part, progress, cubeCentre) {
  const flat = new Map();
  if (part.kind === 'rest') {
    if (part.stop.face) flat.set(part.stop.face, 1);
    return { camera: part.stop.view, flat, current: part.stop.face };
  }
  // the section being left lifts off the window and settles onto its surface; the next one does the reverse
  if (part.from.face) flat.set(part.from.face, 1 - ease(clamp(progress / 0.4, 0, 1)));
  if (part.to.face) flat.set(part.to.face, ease(clamp((progress - 0.6) / 0.4, 0, 1)));
  return {
    camera: part.to.passing
      ? leavingCamera(part.from.view, part.to.view, progress)
      : travelCamera(part.from.view, part.to.view, progress, cubeCentre, part.from.passing ? easeOutHalf : ease),
    flat,
    // a move through a view with no section keeps showing the last section until the next one arrives
    current: (progress < 0.5 ? part.from.face : part.to.face) || part.from.face || part.to.face,
  };
}

/**
 * Long jumps, such as Home, a link back to the top or dragging the scrollbar, would race the camera past every
 * surface. Instead the scene fades to dark, the camera is put down a short way before where it is going, and the
 * scene fades back in while the camera glides the last bit.
 */
function jumpCuts(veil) {
  const JUMP = 1.5,
    LANDING = 0.4,
    OUT = 0.22,
    IN = 0.45;
  let cut = null;
  return function (position, target, step, end) {
    if (Math.abs(target - position) > JUMP && (!cut || cut.phase === 'in')) cut = { phase: 'out', time: 0, from: cut ? cut.shade : 0 };
    if (!cut) return { position, glide: true };
    cut.time += step;
    if (cut.phase === 'out') {
      cut.shade = cut.from + (1 - cut.from) * clamp(cut.time / OUT, 0, 1);
      if (cut.shade >= 1) {
        position = clamp(target - Math.sign(target - position) * LANDING, 0, end);
        Object.assign(cut, { phase: 'in', time: 0 });
      }
    } else {
      cut.shade = 1 - clamp(cut.time / IN, 0, 1);
    }
    veil.style.opacity = cut.shade.toFixed(3);
    const glide = cut.phase === 'in';
    if (cut.shade <= 0 && glide) cut = null;
    return { position, glide };
  };
}

export function setUpCubeScene() {
  const canvas = document.querySelector('[data-scene-art]');
  const track = document.querySelector('[data-scene-track]');
  const heroText = document.querySelector('.hero > .wrap');
  const closing = document.querySelector('.closing');
  const context = canvas.getContext('2d');
  const view = { width: innerWidth, height: innerHeight, aspect: innerWidth / innerHeight };
  wrapSections();
  const faces = surfaces();
  for (const face of faces) if (face.outside) face.element.classList.add('outer');
  let plan = buildTimeline(faces, view);
  const whileResting = restingEffects();
  const showChapter = chapterReadout();
  const veil = document.createElement('div');
  veil.className = 'scene-veil';
  document.body.append(veil);
  const cutJumps = jumpCuts(veil);
  let position = 0;
  let lastTime = 0;
  let seconds = 0;

  function frame(now) {
    const step = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0;
    lastTime = now;
    seconds += step;
    // the camera follows the scrollbar with easing, so every move glides to a stop
    const target = clamp(scrollY / innerHeight, 0, plan.length);
    const jump = cutJumps(position, target, step, plan.length);
    position = jump.position;
    if (jump.glide) position = step ? position + (target - position) * (1 - Math.exp(-step * 7)) : target;
    if (Math.abs(target - position) < 0.0005) position = target;
    const { part, progress } = partAt(plan.timeline, position);
    const shot = shotAt(part, progress, CENTRE);
    if (part.kind === 'rest') whileResting(shot.current, progress);
    const project = projector(shot.camera, view);
    drawScene(context, project, view, seconds);
    const presence = presenceOf(part, progress);
    for (const face of faces) placeSection(face, project, { flat: shot.flat.get(face) || 0, presence: presence.get(face) || 0, view });
    // the opening heading belongs to the opening view and goes as soon as the camera moves off it
    const opening =
      part.kind === 'rest' ? Number(part.stop === plan.stops[0]) : Number(part.from === plan.stops[0]) * (1 - clamp(progress * 3, 0, 1));
    heroText.style.opacity = opening.toFixed(3);
    heroText.style.visibility = opening === 0 ? 'hidden' : '';
    const ending = showEnding(closing, part, progress);
    showChapter(ending > 0.5 && closing ? { element: closing } : shot.current);
    requestAnimationFrame(frame);
  }

  function resize() {
    Object.assign(view, { width: innerWidth, height: innerHeight, aspect: innerWidth / innerHeight });
    const pixelRatio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(view.width * pixelRatio);
    canvas.height = Math.round(view.height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    plan = buildTimeline(faces, view);
    track.style.height = `${Math.round((plan.length + 1) * innerHeight)}px`;
    fitSections();
  }
  addEventListener('resize', resize);
  resize();
  position = clamp(scrollY / innerHeight, 0, plan.length);
  requestAnimationFrame(frame);
}
