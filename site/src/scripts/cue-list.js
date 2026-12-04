// The example cue list steps through its cues on its own, with a bar that fills while each one is live.

const SECONDS_PER_CUE = 3;

export function setUpCueList(reducedMotion) {
  const list = document.querySelector('[data-cue-list]');
  if (!list) return;
  const cues = [...list.children];
  let current = 0;

  function show(index) {
    current = index % cues.length;
    cues.forEach((cue, i) => cue.classList.toggle('live', i === current));
  }

  list.style.setProperty('--cue-seconds', `${SECONDS_PER_CUE}s`);
  show(0);
  if (reducedMotion) return;
  setInterval(() => {
    if (!document.hidden) show(current + 1);
  }, SECONDS_PER_CUE * 1000);
}
