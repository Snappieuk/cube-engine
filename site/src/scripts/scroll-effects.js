// Transitions tied to the scroll position. Each element marked data-scroll-effect="name" gets a number from 0
// (just coming into view at the bottom of the window) to 1 (settled in place), and its effect turns that number
// into a transform. These are for the ordinary vertical page on small screens: on large ones depth-scroll.js
// takes over. With motion turned off nothing here runs and everything sits in its settled place.

import { clamp, easeInOut, mix } from './matrix.js';
import { isDepthMode } from './depth-scroll.js';

// where an element's top edge is, as a fraction of the window height, when its effect starts and finishes
const STARTS_AT = 1;
const SETTLES_AT = 0.3;

const EFFECTS = {
  // tips up from lying back, growing to full size: used for the app's screenshot
  'tilt-up': (element, progress) => {
    const tilt = mix(38, 0, progress);
    const scale = mix(0.78, 1, progress);
    element.style.transform = `perspective(1400px) rotateX(${tilt}deg) scale(${scale})`;
    element.style.opacity = String(mix(0.25, 1, progress));
  },
  // starts zoomed far in on its middle and pulls back to show everything: used for the wall of visuals
  'zoom-out': (element, progress) => {
    element.style.transform = `scale(${mix(2.6, 1, progress)})`;
  },
  // grows from small: used for the room drawings and the download box
  'zoom-in': (element, progress) => {
    element.style.transform = `scale(${mix(0.82, 1, progress)})`;
    element.style.opacity = String(mix(0, 1, progress));
  },
};

function settleProgress(element) {
  // measured on the parent, because the element itself is moved and scaled by its effect
  const top = element.parentElement.getBoundingClientRect().top / window.innerHeight;
  return easeInOut(clamp((STARTS_AT - top) / (STARTS_AT - SETTLES_AT), 0, 1));
}

/**
 * The hero is pinned while its tall wrapper scrolls past. That scroll walks the camera into the room and fades
 * the heading out, so the visual fills the window before the next section arrives.
 */
function heroWalkIn(room) {
  const wrapper = document.querySelector('[data-hero-scroll]');
  if (!wrapper || !room) return () => {};
  const fading = wrapper.querySelectorAll('[data-fades-on-scroll]');
  return () => {
    const scrollable = wrapper.offsetHeight - window.innerHeight;
    const progress = clamp(-wrapper.getBoundingClientRect().top / Math.max(1, scrollable), 0, 1);
    room.setScrollWalkIn(clamp((progress - 0.08) / 0.7, 0, 1));
    const visibility = clamp(1 - progress * 4, 0, 1);
    for (const element of fading) {
      element.style.opacity = String(visibility);
      element.style.visibility = visibility === 0 ? 'hidden' : '';
    }
  };
}

export function setUpScrollEffects(room, reducedMotion) {
  if (reducedMotion) return;
  document.documentElement.classList.add('scroll-effects');
  const updateHero = heroWalkIn(room);
  const elements = [...document.querySelectorAll('[data-scroll-effect]')];
  let updateQueued = false;
  let stoodDown = false;

  function update() {
    updateQueued = false;
    // in depth mode the stations do the moving, so these effects stand down and leave everything to depth-scroll.js
    if (isDepthMode()) {
      if (!stoodDown) for (const element of elements) element.removeAttribute('style');
      stoodDown = true;
      return;
    }
    stoodDown = false;
    updateHero();
    for (const element of elements) EFFECTS[element.dataset.scrollEffect]?.(element, settleProgress(element));
  }
  function queueUpdate() {
    if (updateQueued) return;
    updateQueued = true;
    requestAnimationFrame(update);
  }
  addEventListener('scroll', queueUpdate, { passive: true });
  addEventListener('resize', queueUpdate);
  update();
}
