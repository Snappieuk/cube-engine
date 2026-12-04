// The example cue list steps through on its own, with a bar filling under the current step.

import { REDUCED_MOTION } from './page.js';

const STEP_MS = 3000;

export function runCueList() {
  const list = document.querySelector('.cues');
  if (!list) return;
  const steps = [...list.children];
  let current = 0;
  const show = () => {
    steps.forEach((step, i) => {
      step.classList.toggle('on', i === current);
      const bar = step.querySelector('.bar');
      if (bar) {
        bar.style.transition = 'none';
        bar.style.width = '0';
      }
    });
    const bar = steps[current].querySelector('.bar');
    if (bar && !REDUCED_MOTION) {
      // two frames, so the bar is drawn empty before it starts filling
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          bar.style.transition = `width ${STEP_MS / 1000 - 0.2}s linear`;
          bar.style.width = '100%';
        }),
      );
    }
  };
  show();
  if (REDUCED_MOTION) return;
  setInterval(() => {
    if (document.hidden) return;
    current = (current + 1) % steps.length;
    show();
  }, STEP_MS);
}
