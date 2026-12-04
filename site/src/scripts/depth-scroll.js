// Depth scroll: on a large enough screen the home page does not move down. Its sections ("stations") sit one
// behind another in 3D, and scrolling flies the camera forward through them. A station comes out of the distance,
// rests in front of you, then passes the camera as the next one arrives. The page still scrolls underneath, so
// the wheel, keyboard, touch and scrollbar all work as usual: an invisible track gives it its length.
//
// On small screens, or with motion turned off, none of this runs and the page is an ordinary vertical one.

import { clamp, mix } from './matrix.js';

const MIN_WIDTH = 1100;
const MIN_HEIGHT = 680;
const AHEAD_SPACING = 1500; // how far apart stations sit in front of the camera, in pixels of depth
const PASSING_SPACING = 900; // how fast a station comes at the camera once you scroll past it
const SIDE_DRIFT = 560; // stations approach from alternate sides by this many pixels per station of distance
const SIDE_TURN = 14; // and turned by this many degrees
const BACKDROP_OPACITY = 0.22; // how strongly the room shows behind the stations once you are inside it

let depthMode = false;
export const isDepthMode = () => depthMode;

/** Where one station sits, given how many stations ahead of the camera it is (negative once passed). */
function placeStation(station, index, distance) {
  const side = index % 2 === 0 ? -1 : 1;
  const ahead = distance > 0;
  const depth = ahead ? -distance * AHEAD_SPACING : -distance * PASSING_SPACING;
  const opacity = ahead ? clamp(1 - distance * 0.88, 0, 1) : clamp(1 + distance * 2.2, 0, 1);
  const drift = ahead ? side * distance * SIDE_DRIFT : 0;
  const turn = ahead ? -side * distance * SIDE_TURN : 0;
  station.style.transform = `translate3d(${drift}px, 0, ${depth}px) rotateY(${turn}deg)`;
  station.style.opacity = String(opacity);
  station.style.visibility = opacity === 0 ? 'hidden' : 'visible';
  // only the station in front of you can be clicked
  station.style.pointerEvents = Math.abs(distance) < 0.5 ? 'auto' : 'none';
}

/** The list of stations down the side of the window. Clicking one flies to it. */
function buildRail(rail, stations) {
  const links = stations.map((station, index) => {
    const link = document.createElement('button');
    link.type = 'button';
    link.innerHTML = `<span>${String(index + 1).padStart(2, '0')}</span><b></b>`;
    link.querySelector('b').textContent = station.dataset.station;
    link.addEventListener('click', () => window.scrollTo({ top: index * window.innerHeight, behavior: 'smooth' }));
    return link;
  });
  rail.replaceChildren(...links);
  return links;
}

export function setUpDepthScroll(room, reducedMotion) {
  const stage = document.querySelector('[data-stage]');
  const track = document.querySelector('[data-depth-track]');
  const rail = document.querySelector('[data-depth-rail]');
  const backdrop = document.querySelector('[data-room-canvas]');
  if (!stage || !track || !rail || reducedMotion) return;
  const stations = [...stage.querySelectorAll('[data-station]')];
  const railLinks = buildRail(rail, stations);
  // one screen of scrolling for each station, each with a point the scroll settles on
  track.replaceChildren(...stations.map(() => document.createElement('div')));
  let updateQueued = false;

  function update() {
    updateQueued = false;
    if (!depthMode) return;
    const position = window.scrollY / window.innerHeight; // which station is in front, with fractions between
    stations.forEach((station, index) => placeStation(station, index, index - position));
    const nearest = clamp(Math.round(position), 0, stations.length - 1);
    railLinks.forEach((link, index) => link.setAttribute('aria-current', String(index === nearest)));
    // the first screen of scrolling walks the camera into the room, which then stays behind everything, dimmed
    room?.setScrollWalkIn(clamp(position, 0, 1));
    if (backdrop) backdrop.style.opacity = String(mix(1, BACKDROP_OPACITY, clamp((position - 0.55) / 0.45, 0, 1)));
  }

  function chooseMode() {
    const shouldBeOn = window.innerWidth >= MIN_WIDTH && window.innerHeight >= MIN_HEIGHT;
    if (shouldBeOn !== depthMode) {
      depthMode = shouldBeOn;
      document.documentElement.classList.toggle('depth', depthMode);
      if (!depthMode) {
        for (const station of stations) station.removeAttribute('style');
        if (backdrop) backdrop.style.opacity = '';
      }
    }
    update();
  }

  addEventListener('scroll', () => {
    if (updateQueued) return;
    updateQueued = true;
    requestAnimationFrame(update);
  });
  addEventListener('resize', chooseMode);
  chooseMode();
}
