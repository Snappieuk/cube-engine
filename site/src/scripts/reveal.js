// Things that happen once as they come into view: blocks rise in, headings wipe in, counters run up.

import { clamp, ease } from './math.js';
import { REDUCED_MOTION, twoDigits } from './page.js';

/** Blocks marked .rev rise in, and headings wipe in, the first time they come into view. */
export function revealOnScroll() {
  // a clipped heading counts as hidden to the observer, so its parent is watched and the heading revealed with it
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('in');
        for (const heading of entry.target.querySelectorAll(':scope > h2')) heading.classList.add('in');
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.2 },
  );
  const headingParents = [...document.querySelectorAll('h2')].map((heading) => heading.parentElement);
  for (const element of new Set([...document.querySelectorAll('.rev'), ...headingParents])) observer.observe(element);
}

/** Numbers marked data-count run up from 0 when they come into view. */
export function runCounters() {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        countUp(entry.target);
      }
    },
    { threshold: 0.6 },
  );
  for (const element of document.querySelectorAll('[data-count]')) observer.observe(element);
}

function countUp(element) {
  const end = Number(element.dataset.count);
  const started = performance.now();
  const duration = REDUCED_MOTION ? 0 : 1100;
  const step = (now) => {
    const progress = duration ? clamp((now - started) / duration, 0, 1) : 1;
    element.textContent = twoDigits(Math.round(end * ease(progress)));
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
