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
  // what the functions below share
  const copier = { gl };
  copier.stages = []; copier.stagesFor = '';   // one small picture per shrink step, kept between copies
  let packBuffer = null, waiting = null, lastAt = 0;

  return {
    due: (now) => !waiting && now - lastAt >= COPY_EVERY_MS,
    // Shrinks the picture now on the canvas and asks for the small result. The canvas must have just been drawn,
    // with no scissor area set. The canvas itself is left as it was.
    capture(width, height, now) {
      const list = stagesOf(copier, width, height), end = list[list.length - 1];
      let from = null, fw = width, fh = height;
      list.forEach((stage, i) => {
        const lastStep = i === list.length - 1;
        copier.gl.bindFramebuffer(copier.gl.READ_FRAMEBUFFER, from);
        copier.gl.bindFramebuffer(copier.gl.DRAW_FRAMEBUFFER, stage.frame);
        // the last step also turns the picture the right way up: the card keeps pictures with the bottom row first
        copier.gl.blitFramebuffer(0, 0, fw, fh, 0, lastStep ? stage.h : 0, stage.w, lastStep ? 0 : stage.h, copier.gl.COLOR_BUFFER_BIT, copier.gl.LINEAR);
        from = stage.frame; fw = stage.w; fh = stage.h;
      });
      // read the small picture into a buffer on the card, and collect it later so the canvas never waits for it
      if (!packBuffer) packBuffer = copier.gl.createBuffer();
      copier.gl.bindFramebuffer(copier.gl.READ_FRAMEBUFFER, end.frame);
      copier.gl.bindBuffer(copier.gl.PIXEL_PACK_BUFFER, packBuffer);
      copier.gl.bufferData(copier.gl.PIXEL_PACK_BUFFER, end.w * end.h * 4, copier.gl.STREAM_READ);
      copier.gl.readPixels(0, 0, end.w, end.h, copier.gl.RGBA, copier.gl.UNSIGNED_BYTE, 0);
      copier.gl.bindBuffer(copier.gl.PIXEL_PACK_BUFFER, null);
      copier.gl.bindFramebuffer(copier.gl.FRAMEBUFFER, null);   // back to the canvas, for reading and for drawing
      waiting = { sync: copier.gl.fenceSync(copier.gl.SYNC_GPU_COMMANDS_COMPLETE, 0), width: end.w, height: end.h };
      copier.gl.flush();
      lastAt = now;
    },
    collect() {
      if (!waiting) return null;
      const state = copier.gl.clientWaitSync(waiting.sync, 0, 0);
      if (state === copier.gl.TIMEOUT_EXPIRED) return null;
      const { sync, width, height } = waiting;
      waiting = null;
      copier.gl.deleteSync(sync);
      if (state === copier.gl.WAIT_FAILED) return null;
      const pixels = new Uint8Array(width * height * 4);
      copier.gl.bindBuffer(copier.gl.PIXEL_PACK_BUFFER, packBuffer);
      copier.gl.getBufferSubData(copier.gl.PIXEL_PACK_BUFFER, 0, pixels);
      copier.gl.bindBuffer(copier.gl.PIXEL_PACK_BUFFER, null);
      return { width, height, pixels };
    },
  };
}

function freeStages(copier) {
  for (const stage of copier.stages) { copier.gl.deleteFramebuffer(stage.frame); copier.gl.deleteRenderbuffer(stage.store); }
  copier.stages = [];
}

function stagesOf(copier, width, height) {
  const key = `${width}x${height}`;
  if (key === copier.stagesFor) return copier.stages;
  freeStages(copier);
  copier.stagesFor = key;
  for (const [stepWidth, stepHeight] of shrinkSteps(width, height)) {
    const store = copier.gl.createRenderbuffer(), frame = copier.gl.createFramebuffer();
    copier.gl.bindRenderbuffer(copier.gl.RENDERBUFFER, store);
    copier.gl.renderbufferStorage(copier.gl.RENDERBUFFER, copier.gl.RGBA8, stepWidth, stepHeight);
    copier.gl.bindFramebuffer(copier.gl.FRAMEBUFFER, frame);
    copier.gl.framebufferRenderbuffer(copier.gl.FRAMEBUFFER, copier.gl.COLOR_ATTACHMENT0, copier.gl.RENDERBUFFER, store);
    copier.stages.push({ frame, store, w: stepWidth, h: stepHeight });
  }
  copier.gl.bindRenderbuffer(copier.gl.RENDERBUFFER, null);
  return copier.stages;
}
