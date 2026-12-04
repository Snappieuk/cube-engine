// The hero: the room view, a numbered pager that picks the visual, and two switches for unfolding the room and
// standing inside it.

import { createRoomView } from './room-view.js';
import { VISUALS } from './room-shaders.js';

const SECONDS_PER_VISUAL = 9;

export function setUpHero(reducedMotion) {
  const hero = document.querySelector('[data-hero]');
  if (!hero) return null;
  const room = createRoomView(document.querySelector('[data-room-canvas]'), { reducedMotion });
  if (!room) {
    hero.classList.add('no-webgl');
    return null;
  }

  const pagerButtons = [...hero.querySelectorAll('[data-visual]')];
  const visualName = hero.querySelector('[data-visual-name]');
  const pauseButton = hero.querySelector('[data-pause]');
  let current = 0;
  let playing = !reducedMotion;

  function show(index) {
    current = (index + VISUALS.length) % VISUALS.length;
    room.showVisual(current);
    pagerButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === current)));
    visualName.textContent = VISUALS[current];
  }

  function setPlaying(value) {
    playing = value;
    pauseButton.textContent = playing ? 'Pause' : 'Play';
  }

  pagerButtons.forEach((button, index) =>
    button.addEventListener('click', () => {
      show(index);
      setPlaying(false);
    }),
  );
  pauseButton.addEventListener('click', () => setPlaying(!playing));
  setInterval(() => {
    if (playing && !document.hidden) show(current + 1);
  }, SECONDS_PER_VISUAL * 1000);

  // unfolding only makes sense from outside, so its button goes away while standing inside
  const unfoldButton = hero.querySelector('[data-unfold]');
  wireSwitch(unfoldButton, (on) => room.setFolded(!on));
  wireSwitch(hero.querySelector('[data-inside]'), (on) => {
    room.setInside(on);
    unfoldButton.hidden = on;
  });
  show(0);
  setPlaying(playing);
  return room;
}

/** A button that stays pressed: flips aria-pressed and reports the new state. */
function wireSwitch(button, onChange) {
  button.addEventListener('click', () => {
    const on = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(on));
    onChange(on);
  });
}
