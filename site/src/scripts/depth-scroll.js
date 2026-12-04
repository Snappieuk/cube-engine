// Depth scroll: on a large enough screen the home page does not move down. Its sections ("stations") sit one
// behind another in 3D, and scrolling flies the camera forward through them. The page still scrolls underneath,
// so the wheel, keyboard, touch and scrollbar all work as usual: an invisible track gives it its length.
//
// Several things follow the same scroll position, eased so the flight glides to a stop:
// - each station arrives its own way (MOVES), rests in front of you, then passes the camera
// - inside a station, parts sit at different depths while it is in flight and close up as it settles:
//   data-layer="n" moves an element n pixels towards you, data-cascade spreads a list's items back into the
//   distance one after another, and data-scatter throws a grid's tiles about in space
// - the wireframe corridor behind the stations (depth-field.js) and the camera in the room (camera-journey.js)
// - the heading of each station decodes as it arrives, and a readout in the corner shows depth and speed
//
// On small screens, or with motion turned off, none of this runs and the page is an ordinary vertical one.

import { clamp, mix, easeInOut } from './matrix.js';
import { createDepthField } from './depth-field.js';
import { decodeText } from './decode-text.js';

const MIN_WIDTH = 1100;
const MIN_HEIGHT = 680;
const EASING = 7; // how quickly the flight catches up with the scrollbar: higher is snappier
const FIT_MARGIN = 64; // pixels kept clear above and below a station when it is shrunk to fit the window

/**
 * How a station arrives. Each gets `a`, from 1 (one station away) to 0 (resting in front of you), and returns
 * its transform and the point it turns about.
 */
const MOVES = {
  fly: (a) => ({ transform: `translate3d(0, 0, ${-a * 1600}px)` }),
  tilt: (a) => ({ transform: `translate3d(0, ${a * 120}px, ${-a * 500}px) rotateX(${a * 72}deg)`, origin: '50% 100%' }),
  drop: (a) => ({ transform: `translate3d(0, ${-a * 160}px, ${-a * 500}px) rotateX(${-a * 72}deg)`, origin: '50% 0%' }),
  'swing-left': (a) => ({ transform: `translate3d(${-a * 200}px, 0, ${-a * 600}px) rotateY(${-a * 78}deg)`, origin: '0% 50%' }),
  'swing-right': (a) => ({ transform: `translate3d(${a * 200}px, 0, ${-a * 600}px) rotateY(${a * 78}deg)`, origin: '100% 50%' }),
  spin: (a) => ({ transform: `translate3d(0, 0, ${-a * 1800}px) rotateZ(${a * 32}deg)` }),
  zoom: (a) => ({ transform: `translate3d(0, 0, ${-a * 3200}px)` }),
};

let depthMode = false;
export const isDepthMode = () => depthMode;

/** Where one station sits, `distance` stations ahead of the camera (negative once passed). */
function placeStation(station, distance) {
  const { fit, move } = station;
  let transform;
  let opacity;
  if (distance >= 0) {
    // arriving: invisible while it is a whole station away, so the text of the next station never shows
    // through the one you are reading, then fading up as it comes in
    const a = easeInOut(clamp(distance, 0, 1));
    const arriving = (MOVES[move] ?? MOVES.fly)(a);
    transform = arriving.transform;
    station.element.style.transformOrigin = arriving.origin ?? '50% 50%';
    opacity = clamp(1.12 - distance * 1.25, 0, 1);
  } else {
    // passing: rushes at the camera and is gone
    const b = clamp(-distance, 0, 1);
    transform = `translate3d(0, ${b * 40}px, ${b * 900}px)`;
    station.element.style.transformOrigin = '50% 50%';
    opacity = clamp(1 - b * 1.8, 0, 1);
  }
  station.element.style.transform = `${transform} scale(${fit})`;
  station.element.style.opacity = opacity.toFixed(3);
  station.element.style.visibility = opacity === 0 ? 'hidden' : 'visible';
  // only the station in front of you can be clicked
  station.element.style.pointerEvents = Math.abs(distance) < 0.5 ? 'auto' : 'none';
  if (opacity > 0) placeParts(station, distance);
}

/** Spreads a station's parts out in depth while it is in flight; at rest they all sit flat. */
function placeParts({ layers, cascades, scatters }, distance) {
  const spread = clamp(Math.abs(distance), 0, 1);
  for (const element of layers) {
    element.style.transform = `translateZ(${Number(element.dataset.layer) * spread * 1.6}px)`;
  }
  for (const items of cascades) {
    // later items lag behind, so the list builds up one item after another
    items.forEach((item, i) => {
      const lag = clamp(spread * (1 + i * 0.22), 0, 1);
      item.style.transform = `translate3d(0, ${lag * 30}px, ${-lag * 700}px) rotateX(${lag * 24}deg)`;
      item.style.opacity = (1 - lag).toFixed(3);
    });
  }
  for (const tiles of scatters) {
    const amount = easeInOut(clamp(spread * 1.3, 0, 1));
    tiles.forEach(({ element, x, y, z, turn }) => {
      element.style.transform = `translate3d(${x * amount}px, ${y * amount}px, ${z * amount}px) rotateY(${turn * amount}deg) rotateX(${turn * 0.5 * amount}deg)`;
    });
  }
}

/** The list of stations down the side of the window. Clicking one flies to it. */
function buildRail(rail, stations) {
  const links = stations.map((station, index) => {
    const link = document.createElement('button');
    link.type = 'button';
    link.innerHTML = '<span></span><b></b>';
    link.querySelector('span').textContent = String(index + 1).padStart(2, '0');
    link.querySelector('b').textContent = station.element.dataset.station;
    link.addEventListener('click', () => window.scrollTo({ top: index * window.innerHeight, behavior: 'smooth' }));
    return link;
  });
  const progress = document.createElement('i');
  progress.className = 'rail-progress';
  rail.replaceChildren(progress, ...links);
  return { links, progress };
}

/** Finds the parts of a station that move on their own while it is in flight. */
function readStation(element, index) {
  return {
    element,
    index,
    move: element.dataset.move,
    fit: 1,
    layers: [...element.querySelectorAll('[data-layer]')],
    cascades: [...element.querySelectorAll('[data-cascade]')].map((list) => [...list.children]),
    scatters: [...element.querySelectorAll('[data-scatter]')].map((grid) =>
      [...grid.children].map((tile, i) => ({
        element: tile,
        x: (random(i, 1) - 0.5) * 1400,
        y: (random(i, 2) - 0.5) * 700,
        z: mix(-1800, 400, random(i, 3)),
        turn: (random(i, 4) - 0.5) * 90,
      })),
    ),
    headings: [...element.querySelectorAll('h2, .section-head .label, .split-text .label')],
  };
}

/**
 * The list of stations down the side and the readout in the corner. Returns `show(position, speed)`, which also
 * decodes a station's headings when it becomes the one in front of you.
 */
function createReadout(rail, hud, stations) {
  const { links, progress } = buildRail(rail, stations);
  const depth = hud?.querySelector('[data-hud-depth]');
  const name = hud?.querySelector('[data-hud-station]');
  const speedBar = hud?.querySelector('[data-hud-speed]');
  const count = String(stations.length).padStart(2, '0');
  let nearest = -1;
  return (position, speed) => {
    const closest = clamp(Math.round(position), 0, stations.length - 1);
    if (closest !== nearest) {
      nearest = closest;
      links.forEach((link, index) => link.setAttribute('aria-current', String(index === nearest)));
      if (name) name.textContent = `${String(nearest + 1).padStart(2, '0')} / ${count}  ${stations[nearest].element.dataset.station}`;
      for (const heading of stations[nearest].headings) decodeText(heading);
    }
    progress.style.transform = `scaleY(${(position / (stations.length - 1)).toFixed(4)})`;
    if (depth) depth.textContent = `Z ${(position * 1000).toFixed(1).padStart(7, '0')}`;
    if (speedBar) speedBar.style.transform = `scaleX(${clamp(Math.abs(speed) / 4, 0, 1).toFixed(3)})`;
  };
}

/** Shrinks any station taller than the window so it fits, instead of running under the header. */
function fitStations(stations) {
  for (const station of stations) {
    station.element.style.transform = 'none';
    const contentHeight = [...station.element.children].reduce((sum, child) => sum + child.offsetHeight, 0);
    const space = station.element.clientHeight - FIT_MARGIN * 2;
    station.fit = clamp(space / Math.max(1, contentHeight), 0.6, 1);
  }
}

/** Takes off everything depth mode put on the stations, for the ordinary vertical page. */
function clearStations(stations) {
  for (const station of stations) {
    const tiles = station.scatters.flat().map((tile) => tile.element);
    for (const element of [station.element, ...station.layers, ...station.cascades.flat(), ...tiles]) {
      element.removeAttribute('style');
    }
  }
}

export function setUpDepthScroll(room, reducedMotion) {
  const stage = document.querySelector('[data-stage]');
  const track = document.querySelector('[data-depth-track]');
  const rail = document.querySelector('[data-depth-rail]');
  const fieldCanvas = document.querySelector('[data-depth-field]');
  if (!stage || !track || !rail || reducedMotion) return;
  const stations = [...stage.querySelectorAll('[data-station]')].map(readStation);
  const showWhereWeAre = createReadout(rail, document.querySelector('[data-depth-hud]'), stations);
  const field = fieldCanvas ? createDepthField(fieldCanvas, stations.length) : null;
  // one screen of scrolling for each station, each with a point the scroll settles on
  track.replaceChildren(...stations.map(() => document.createElement('div')));

  const flight = { position: 0, speed: 0, lastTime: 0, frameRequest: 0 }; // position in stations, speed a second
  const scrollTarget = () => clamp(window.scrollY / window.innerHeight, 0, stations.length - 1);

  function frame(time) {
    flight.frameRequest = 0;
    if (!depthMode) return;
    const delta = flight.lastTime ? Math.min(0.05, (time - flight.lastTime) / 1000) : 0;
    flight.lastTime = time;
    const target = scrollTarget();
    const previous = flight.position;
    flight.position = delta ? mix(previous, target, 1 - Math.exp(-delta * EASING)) : target;
    if (Math.abs(target - flight.position) < 0.0005) flight.position = target;
    flight.speed = delta ? mix(flight.speed, (flight.position - previous) / delta, 0.25) : 0;

    for (const station of stations) placeStation(station, station.index - flight.position);
    room?.setJourney(flight.position);
    field?.draw(flight.position, flight.speed, time / 1000);
    showWhereWeAre(flight.position, flight.speed);
    if (!document.hidden) flight.frameRequest = requestAnimationFrame(frame);
  }

  function start() {
    if (flight.frameRequest) return;
    flight.lastTime = 0;
    flight.frameRequest = requestAnimationFrame(frame);
  }

  function chooseMode() {
    const shouldBeOn = window.innerWidth >= MIN_WIDTH && window.innerHeight >= MIN_HEIGHT;
    if (shouldBeOn !== depthMode) {
      depthMode = shouldBeOn;
      document.documentElement.classList.toggle('depth', depthMode);
      if (depthMode) flight.position = scrollTarget();
      else {
        clearStations(stations);
        room?.setJourney(null);
      }
    }
    if (!depthMode) return;
    fitStations(stations);
    start();
  }

  addEventListener('resize', chooseMode);
  document.addEventListener('visibilitychange', () => depthMode && !document.hidden && start());
  chooseMode();
}

/** The same number between 0 and 1 for the same inputs, so tiles scatter the same way on every visit. */
function random(index, salt) {
  const value = Math.sin(index * 91.7 + salt * 47.3) * 24634.6345;
  return value - Math.floor(value);
}
