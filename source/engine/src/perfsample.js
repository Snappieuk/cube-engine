// Measures how the canvas window is keeping up, for the Performance tab of the control panel.
// Once a second it gives one sample: how often the screen offered a new frame, how many of those the canvas drew,
// and how long the drawing took on the processor and on the graphics card.

const SAMPLE_EVERY_MS = 1000;
const MAX_WAITING_QUERIES = 8;   // graphics card timings still being measured: more than this and new ones are skipped

const average = (list) => (list.length ? list.reduce((sum, x) => sum + x, 0) / list.length : 0);
const round1 = (x) => Math.round(x * 10) / 10;
const rate = (perSecond) => (perSecond < 10 ? round1(perSecond) : Math.round(perSecond));   // slow rates keep one decimal: 0.5 a second is not 0

// Times the drawing on the graphics card itself, where the driver allows it. Returns null where it does not.
function createCardTimer(gl) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) return null;
  const waiting = [];
  let open = null;
  return {
    start() {
      if (open || waiting.length >= MAX_WAITING_QUERIES) return;
      open = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, open);
    },
    stop() {
      if (!open) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      waiting.push(open);
      open = null;
    },
    // the timings that have come back since last asked, in milliseconds
    collect() {
      const done = [];
      const interrupted = gl.getParameter(ext.GPU_DISJOINT_EXT);   // the card was interrupted: these timings are wrong
      while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
        const query = waiting.shift();
        if (!interrupted) done.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(query);
      }
      return done;
    },
  };
}

export function createPerfSampler(gl) {
  const cardTimer = createCardTimer(gl);
  let waits = [], processorTimes = [], cardTimes = [];
  let lastTick = 0, drawStartedAt = 0, sampleStartedAt = 0, count = 0;

  return {
    // every time the screen offers a new frame, whether or not anything is drawn
    tick(now) {
      if (lastTick) waits.push(now - lastTick);
      lastTick = now;
      if (!sampleStartedAt) sampleStartedAt = now;
    },
    drawStart() {
      drawStartedAt = performance.now();
      if (cardTimer) cardTimer.start();
    },
    drawEnd() {
      if (cardTimer) cardTimer.stop();
      processorTimes.push(performance.now() - drawStartedAt);
    },
    // one sample when a second has passed, otherwise null
    take(now) {
      if (cardTimer) cardTimes.push(...cardTimer.collect());
      const elapsed = now - sampleStartedAt;
      if (elapsed < SAMPLE_EVERY_MS) return null;
      const perSecond = 1000 / elapsed;
      const sample = {
        n: ++count,
        at: Date.now(),
        offered: rate(waits.length * perSecond),          // frames the screen offered each second
        drawn: rate(processorTimes.length * perSecond),   // frames the canvas drew each second
        longestWait: Math.round(Math.max(0, ...waits)),         // the longest gap between two offered frames, ms
        processor: round1(average(processorTimes)),             // ms of processor time for a drawn frame
        processorWorst: round1(Math.max(0, ...processorTimes)),
        card: cardTimer && cardTimes.length ? round1(average(cardTimes)) : null,   // ms on the graphics card
        cardWorst: cardTimer && cardTimes.length ? round1(Math.max(...cardTimes)) : null,
        cardTimed: !!cardTimer,
      };
      waits = []; processorTimes = []; cardTimes = [];
      sampleStartedAt = now;
      return sample;
    },
  };
}
