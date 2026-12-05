// A small copy of the finished canvas picture, for the preview and the Live view on the control panel.
// The graphics card shrinks the picture it has just drawn, and only the small result is read back. Nothing is
// drawn a second time and the window is not screen-captured, so it costs almost nothing however big the canvas is.
//
// Use: after a frame is drawn, call capture(width, height) with the canvas size. Call collect() every frame: it
// returns { width, height, pixels } (rows from the top, RGBA) once the card has the copy ready, otherwise null.

const COPY_PIXELS = 450000;        // about the size of the preview: 1600 x 280 for a long row of screens
const COPY_EVERY_MS = 50;          // at most twenty copies a second

// The steps down from the canvas size to the copy size. Each step is at most a halving, so every pixel of the
// big picture counts towards the small one and fine detail does not flicker.
function shrinkSteps(width, height) {
  const scale = Math.min(1, Math.sqrt(COPY_PIXELS / (width * height)));
  const last = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
  const steps = [];
  let copyWidth = width, copyHeight = height;
  while (copyWidth > last[0] * 2 || copyHeight > last[1] * 2) {
    copyWidth = Math.max(last[0], Math.ceil(copyWidth / 2)); copyHeight = Math.max(last[1], Math.ceil(copyHeight / 2));
    steps.push([copyWidth, copyHeight]);
  }
  steps.push(last);
  return steps;
}

export function createCanvasCopier(gl) {
  let stages = [], stagesFor = '';   // one small picture per shrink step, kept between copies
  let packBuffer = null, waiting = null, lastAt = 0;

  function freeStages() {
    for (const stage of stages) { gl.deleteFramebuffer(stage.frame); gl.deleteRenderbuffer(stage.store); }
    stages = [];
  }
  function stagesOf(width, height) {
    const key = `${width}x${height}`;
    if (key === stagesFor) return stages;
    freeStages();
    stagesFor = key;
    for (const [stepWidth, stepHeight] of shrinkSteps(width, height)) {
      const store = gl.createRenderbuffer(), frame = gl.createFramebuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, store);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, stepWidth, stepHeight);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, store);
      stages.push({ frame, store, w: stepWidth, h: stepHeight });
    }
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    return stages;
  }

  return {
    due: (now) => !waiting && now - lastAt >= COPY_EVERY_MS,
    // Shrinks the picture now on the canvas and asks for the small result. The canvas must have just been drawn,
    // with no scissor area set. The canvas itself is left as it was.
    capture(width, height, now) {
      const list = stagesOf(width, height), end = list[list.length - 1];
      let from = null, fw = width, fh = height;
      list.forEach((stage, i) => {
        const lastStep = i === list.length - 1;
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, stage.frame);
        // the last step also turns the picture the right way up: the card keeps pictures with the bottom row first
        gl.blitFramebuffer(0, 0, fw, fh, 0, lastStep ? stage.h : 0, stage.w, lastStep ? 0 : stage.h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        from = stage.frame; fw = stage.w; fh = stage.h;
      });
      // read the small picture into a buffer on the card, and collect it later so the canvas never waits for it
      if (!packBuffer) packBuffer = gl.createBuffer();
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, end.frame);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, packBuffer);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, end.w * end.h * 4, gl.STREAM_READ);
      gl.readPixels(0, 0, end.w, end.h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);   // back to the canvas, for reading and for drawing
      waiting = { sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), width: end.w, height: end.h };
      gl.flush();
      lastAt = now;
    },
    collect() {
      if (!waiting) return null;
      const state = gl.clientWaitSync(waiting.sync, 0, 0);
      if (state === gl.TIMEOUT_EXPIRED) return null;
      const { sync, width, height } = waiting;
      waiting = null;
      gl.deleteSync(sync);
      if (state === gl.WAIT_FAILED) return null;
      const pixels = new Uint8Array(width * height * 4);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, packBuffer);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixels);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      return { width, height, pixels };
    },
  };
}
