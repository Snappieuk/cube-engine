// The scroll effects of the ordinary page, used on screens too small for the cube scene: the section readout in
// the top bar, the word bands, the statement lighting up, the pinned screenshot tour, the blocks that come into
// place, and the hero's walk into the cube.

import { clamp, ease } from './math.js';
import { REDUCED_MOTION, scrollProgress, twoDigits } from './page.js';
import { heroWalk } from './hero.js';

// How the boxes of a block come into place as they scroll in (data-fx). distance runs from 1 (furthest out) to 0.
// tilt tips up out of the distance, swing swings in from alternate sides, settle comes forward a little,
// and stair rises up one step after another.
const BLOCK_MOVES = {
  tilt: (distance) => `translate3d(0, ${distance * 60}px, ${-distance * 380}px) rotateX(${distance * 58}deg)`,
  swing: (distance, i) =>
    `translate3d(${(i % 2 ? 1 : -1) * distance * 120}px, 0, ${-distance * 260}px) rotateY(${(i % 2 ? -1 : 1) * distance * 62}deg)`,
  settle: (distance) => `translate3d(0, ${distance * 26}px, ${-distance * 180}px)`,
  stair: (distance, i) => `translate3d(0, ${distance * (90 + i * 50)}px, ${-distance * (160 + i * 160)}px)`,
};

function readoutUpdater() {
  const chapters = [...document.querySelectorAll('[data-chapter]')];
  const number = document.querySelector('.chap .cn');
  const name = document.querySelector('.chap .ct');
  let shown = -1;
  return () => {
    if (!number) return;
    let current = -1;
    chapters.forEach((chapter, i) => {
      if (chapter.getBoundingClientRect().top < innerHeight * 0.45) current = i;
    });
    if (current === shown) return;
    shown = current;
    number.textContent = current < 0 ? '00' : twoDigits(current + 1);
    name.textContent = current < 0 ? 'Start' : chapters[current].dataset.chapter;
    if (REDUCED_MOTION) return;
    number.classList.remove('flip');
    void number.offsetWidth; // restart the flip animation
    number.classList.add('flip');
  };
}

function wordBandsUpdater() {
  const rows = [...document.querySelectorAll('.ticker .row')];
  return () => {
    for (const row of rows) {
      const direction = row.dataset.dir === 'r' ? -1 : 1;
      row.style.transform = `translate3d(${direction * (scrollProgress(row.parentElement) - 0.5) * 30 - 10}%,0,0)`;
    }
  };
}

function statementUpdater() {
  const statement = document.querySelector('.lit');
  const words = statement ? [...statement.querySelectorAll('span')] : [];
  return () => {
    if (!statement) return;
    const progress = clamp(
      (innerHeight * 0.85 - statement.getBoundingClientRect().top) / (statement.offsetHeight + innerHeight * 0.35),
      0,
      1,
    );
    const lit = Math.round(progress * words.length);
    words.forEach((word, i) => word.classList.toggle('on', i < lit));
  };
}

/** The screenshot tour runs sideways while its section is pinned. Returns { update, resize }. */
function tourUpdater() {
  const tour = document.querySelector('.tour');
  const track = tour && tour.querySelector('.track');
  const slides = tour ? [...tour.querySelectorAll('.slide')] : [];
  const pips = tour ? [...tour.querySelectorAll('.rail i')] : [];
  const counter = tour && tour.querySelector('.rail b');
  const pinned = () => tour && getComputedStyle(tour).getPropertyValue('--pin').trim() === '1';
  const update = () => {
    if (!tour) return;
    if (!pinned()) {
      track.style.transform = '';
      return;
    }
    const progress = clamp(-tour.getBoundingClientRect().top / Math.max(1, tour.offsetHeight - innerHeight), 0, 1);
    track.style.transform = `translate3d(${-progress * (track.scrollWidth - innerWidth)}px,0,0)`;
    const current = clamp(Math.round(progress * (slides.length - 1)), 0, slides.length - 1);
    pips.forEach((pip, i) => pip.classList.toggle('on', i <= current));
    if (counter) counter.textContent = `${twoDigits(current + 1)} / ${twoDigits(slides.length)}`;
  };
  // the section is as tall as the sideways run is wide, so scrolling down moves it across
  const resize = () => {
    if (tour) tour.style.height = pinned() ? `${track.scrollWidth - innerWidth + innerHeight}px` : '';
  };
  return { update, resize };
}

function blocksUpdater() {
  const blocks = REDUCED_MOTION
    ? []
    : [...document.querySelectorAll('[data-fx]')].map((block) => ({
        block,
        move: BLOCK_MOVES[block.dataset.fx],
        items: [...block.children],
      }));
  for (const { items } of blocks) for (const item of items) item.classList.remove('rev');
  return () => {
    for (const { block, move, items } of blocks) {
      const arrived = clamp((innerHeight - block.getBoundingClientRect().top) / (innerHeight * 0.75), 0, 1.6);
      items.forEach((item, i) => {
        const distance = 1 - ease(clamp(arrived * 1.3 - (i % 8) * 0.07, 0, 1));
        item.style.transform = distance > 0.001 ? move(distance, i) : '';
        item.style.opacity = (1 - distance * 0.9).toFixed(3);
      });
    }
  };
}

function heroTextUpdater() {
  const heroText = document.querySelector('.hero > .wrap');
  return () => {
    if (!heroText) return;
    const opacity = clamp(1 - heroWalk() * 3.5, 0, 1);
    heroText.style.opacity = opacity.toFixed(3);
    heroText.style.visibility = opacity === 0 ? 'hidden' : '';
  };
}

export function setUpScrollPage() {
  const tour = tourUpdater();
  const updaters = [readoutUpdater(), wordBandsUpdater(), statementUpdater(), tour.update, blocksUpdater(), heroTextUpdater()];
  let queued = false;
  const update = () => {
    queued = false;
    for (const run of updaters) run();
  };
  const resize = () => {
    tour.resize();
    update();
  };
  addEventListener(
    'scroll',
    () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    },
    { passive: true },
  );
  addEventListener('resize', resize);
  addEventListener('load', resize);
  resize();
}
