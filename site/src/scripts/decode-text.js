// Writes a line of text out as if it were being decoded: every character starts as a random symbol and settles
// on the real one, left to right. Used on each station's heading as the station arrives.

const SYMBOLS = '/\\|<>_-=+*#01';
const SECONDS = 0.55;
const running = new WeakMap();

export function decodeText(element) {
  const finished = element.dataset.text ?? element.textContent;
  element.dataset.text = finished;
  cancelAnimationFrame(running.get(element));
  const started = performance.now();

  function step(now) {
    const progress = (now - started) / 1000 / SECONDS;
    if (progress >= 1) {
      element.textContent = finished;
      running.delete(element);
      return;
    }
    // characters before the settled point are final and the few after it flicker. The rest are there but
    // invisible, so the line keeps its finished size and nothing around it moves.
    const settled = Math.floor(progress * finished.length);
    const flickerEnd = Math.min(finished.length, settled + 6);
    let text = finished.slice(0, settled);
    for (let i = settled; i < flickerEnd; i++) {
      text += finished[i] === ' ' ? ' ' : SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
    }
    const rest = document.createElement('span');
    rest.className = 'not-decoded';
    rest.textContent = finished.slice(flickerEnd);
    element.replaceChildren(text, rest);
    running.set(element, requestAnimationFrame(step));
  }
  running.set(element, requestAnimationFrame(step));
}
