// Draws the cube in WebGL with a visual playing on its surfaces. The camera turns slowly round the room on its
// own, or stands inside it at the viewer's spot. Returns controls for the hero to wire to its buttons.

import { VERTEX_SHADER, FRAGMENT_SHADER } from './room-shaders.js';
import { SURFACES, VIEWER, ROOM, trianglePoints, outlinePoints, centre, foldAngle } from './room-geometry.js';
import { perspective, lookAt, multiply, shiftOnScreen, subtract, dot, mix, mixPoints, easeInOut } from './matrix.js';
import { journeyCamera } from './camera-journey.js';

const ROOM_CENTRE = [0, ROOM.height / 2, ROOM.depth / 2];
// how far the camera swings each way (radians), its tilt, and how fast it swings
const OUTSIDE = { distance: 5, unfoldedDistance: 9.5, fieldOfView: 38, swing: 0.6, pitch: 0.14, speed: 0.16 };
const INSIDE = { fieldOfView: 88, swing: 0.9, pitch: -0.05, speed: 0.12 };
const STILL_YAW = 0.35; // where the camera rests when motion is turned off
const STILL_SECONDS = 8; // the moment of each visual shown when motion is turned off
const CROSSFADE_SECONDS = 1.2;
const MOVE_SECONDS = 1.4; // folding, and walking in or out
const LINE_COLOUR = [0.92, 0.92, 0.92];
const BACKGROUND = [0.012, 0.012, 0.016];

export function createRoomView(canvas, { reducedMotion = false } = {}) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
  if (!gl) return null;
  const renderer = createRenderer(gl);

  // what the buttons and the page scroll ask for
  // journey: where the home page's depth scroll has got to, in stations, or null when it isn't running
  const goal = { folded: 1, inside: 0, visual: 0, scrollWalkIn: 0, journey: null };
  // where the animation has got to
  const state = { fold: 1, inside: 0, visual: 0, blend: 0, seconds: reducedMotion ? STILL_SECONDS : 0 };
  let lastFrameTime = 0;
  let onScreen = true;
  let frameRequest = 0;

  // the room is always folded while the camera is inside it
  const foldGoal = () => (goal.inside || goal.scrollWalkIn > 0 ? 1 : goal.folded);
  // the button and the page scroll can both walk the camera in: whichever has gone further wins
  const walkedIn = () => Math.max(easeInOut(state.inside), easeInOut(goal.scrollWalkIn));
  const stillMoving = () => state.fold !== foldGoal() || state.inside !== goal.inside || state.visual !== goal.visual;

  function advance(deltaSeconds) {
    state.seconds += deltaSeconds;
    state.fold = approach(state.fold, foldGoal(), deltaSeconds / MOVE_SECONDS);
    state.inside = approach(state.inside, goal.inside, deltaSeconds / MOVE_SECONDS);
    if (state.visual === goal.visual) return;
    state.blend += deltaSeconds / CROSSFADE_SECONDS;
    if (state.blend >= 1) {
      state.visual = goal.visual;
      state.blend = 0;
    }
  }

  function frame(time) {
    frameRequest = 0;
    advance(lastFrameTime ? Math.min(0.05, (time - lastFrameTime) / 1000) : 0);
    lastFrameTime = time;
    fitCanvasToItsBox(canvas);
    const camera = chooseCamera(canvas, state, goal.journey, walkedIn(), reducedMotion);
    renderer.draw({ eye: camera.eye, matrix: cameraMatrix(canvas, camera) }, { ...state, fold: camera.fold }, goal.visual);
    if (onScreen && (!reducedMotion || stillMoving())) requestFrame();
  }

  function requestFrame() {
    if (!frameRequest) frameRequest = requestAnimationFrame(frame);
  }

  function setGoal(name, value) {
    goal[name] = value;
    requestFrame();
  }

  redrawWhenShown(canvas, requestFrame, (visible) => {
    onScreen = visible;
    lastFrameTime = 0;
  });

  return {
    showVisual(index) {
      if (state.blend > 0) state.visual = goal.visual; // a fade was under way: finish it now
      state.blend = 0;
      goal.visual = index;
      requestFrame();
    },
    setFolded: (folded) => setGoal('folded', folded ? 1 : 0),
    setInside: (inside) => setGoal('inside', inside ? 1 : 0),
    /** How far the page's scroll has walked the camera in, 0 to 1. */
    setScrollWalkIn: (amount) => setGoal('scrollWalkIn', amount),
    /** Where the home page's depth scroll has got to, in stations (camera-journey.js), or null to stop following it. */
    setJourney: (position) => setGoal('journey', position),
  };
}

/**
 * The camera for this frame: the hero's own, or, while the home page's depth scroll runs, wherever the scroll has
 * taken it. The scroll also dims the room so the stations in front of it stay readable.
 */
function chooseCamera(canvas, state, journey, walkedIn, reducedMotion) {
  const heroCamera = cameraFor(canvas, state, walkedIn, reducedMotion ? STILL_YAW : undefined);
  const camera = journey === null ? heroCamera : journeyCamera(journey, state.seconds, heroCamera);
  canvas.style.opacity = journey === null ? '' : camera.dim.toFixed(3);
  return camera;
}

/** Where the hero's camera is. `walkedIn` is 0 outside, 1 inside. */
function cameraFor(canvas, state, walkedIn, fixedYaw) {
  const swing = mix(OUTSIDE.swing, INSIDE.swing, walkedIn);
  const speed = mix(OUTSIDE.speed, INSIDE.speed, walkedIn);
  const yaw = fixedYaw ?? Math.sin(state.seconds * speed) * swing;
  const pitch = mix(OUTSIDE.pitch, INSIDE.pitch, walkedIn);
  const direction = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];

  const distance = mix(OUTSIDE.unfoldedDistance, OUTSIDE.distance, easeInOut(state.fold));
  const outsideEye = ROOM_CENTRE.map((value, i) => value + direction[i] * distance);
  // inside, you look the opposite way to where the outside camera sat: towards the back wall
  const insideLookAt = [VIEWER[0] - direction[0], VIEWER[1] + direction[1], VIEWER[2] - direction[2]];

  const wide = canvas.width > canvas.height * 1.3;
  return {
    eye: mixPoints(outsideEye, VIEWER, walkedIn),
    target: mixPoints(ROOM_CENTRE, insideLookAt, walkedIn),
    fov: mix(wide ? OUTSIDE.fieldOfView : OUTSIDE.fieldOfView * 1.5, INSIDE.fieldOfView, walkedIn),
    // from outside, the room sits up and to the right of the heading on wide screens, and below it on narrow ones
    shift: [mix(wide ? 0.3 : 0, 0, walkedIn), mix(wide ? 0.18 : -0.22, 0, walkedIn)],
    fold: state.fold,
    dim: 1,
  };
}

/** The matrix that puts the room on the screen for a camera. */
function cameraMatrix(canvas, { eye, target, fov, shift }) {
  const projection = perspective(fov, canvas.width / canvas.height, 0.05, 50);
  return multiply(shiftOnScreen(shift[0], shift[1]), multiply(projection, lookAt(eye, target)));
}

/** Compiles the shaders and returns `draw(camera, state, nextVisual)`. */
function createRenderer(gl) {
  const program = buildProgram(gl);
  const uniform = (name) => gl.getUniformLocation(program, name);
  const positions = { buffer: gl.createBuffer(), attribute: gl.getAttribLocation(program, 'aPosition') };
  const foldedPositions = { buffer: gl.createBuffer(), attribute: gl.getAttribLocation(program, 'aFoldedPosition') };
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.enableVertexAttribArray(positions.attribute);
  gl.enableVertexAttribArray(foldedPositions.attribute);
  gl.uniform3fv(uniform('uViewer'), VIEWER);
  gl.uniform3fv(uniform('uLineColour'), LINE_COLOUR);

  function sendPoints({ buffer, attribute }, points) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(attribute, 3, gl.FLOAT, false, 0, 0);
  }

  function drawShape(pointsAt, surface, fold, mode, count) {
    sendPoints(positions, pointsAt(surface, fold));
    sendPoints(foldedPositions, pointsAt(surface, 1));
    gl.drawArrays(mode, 0, count);
  }

  function draw(camera, state, nextVisual) {
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clearColor(...BACKGROUND, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(uniform('uViewProjection'), false, camera.matrix);
    gl.uniform1f(uniform('uTime'), state.seconds);
    gl.uniform1f(uniform('uVisual'), state.visual);
    gl.uniform1f(uniform('uNextVisual'), nextVisual);
    gl.uniform1f(uniform('uBlend'), state.blend);

    // Only the lit side of a surface is filled. Seen from behind it is just its outline, so the camera can
    // always see into the room.
    for (const surface of SURFACES) {
      const towardsCamera = subtract(camera.eye, centre(surface, state.fold));
      const litSideFacesCamera = dot(surface.inward(foldAngle(state.fold)), towardsCamera) > 0;
      if (litSideFacesCamera) {
        gl.uniform1i(uniform('uDrawLine'), 0);
        drawShape(trianglePoints, surface, state.fold, gl.TRIANGLES, 6);
      }
      gl.uniform1i(uniform('uDrawLine'), 1);
      drawShape(outlinePoints, surface, state.fold, gl.LINE_LOOP, 4);
    }
  }

  return { draw };
}

/** Asks for a frame when the canvas changes size or scrolls into view, and reports whether it is in view. */
function redrawWhenShown(canvas, requestFrame, onVisibilityChange) {
  new ResizeObserver(requestFrame).observe(canvas);
  new IntersectionObserver(([entry]) => {
    onVisibilityChange(entry.isIntersecting);
    if (entry.isIntersecting) requestFrame();
  }).observe(canvas);
  requestFrame();
}

function fitCanvasToItsBox(canvas) {
  const scale = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.round(canvas.clientWidth * scale);
  const height = Math.round(canvas.clientHeight * scale);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

/** Moves a value towards a goal by at most `amount`, without overshooting. */
function approach(value, goal, amount) {
  return value < goal ? Math.min(goal, value + amount) : Math.max(goal, value - amount);
}

function buildProgram(gl) {
  const program = gl.createProgram();
  const sources = [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
  ];
  for (const [type, source] of sources) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return program;
}
