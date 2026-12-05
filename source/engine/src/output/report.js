// What the Performance tab is told about each frame.
import { GROUP } from './state.js';
import { canvasCopier, contextLosses, copyChannel, perfSampler, setPerfSample, setVideoDropsSeen,
  setVideoFramesSeen, videoDropsSeen, videoFramesSeen } from './renderer.js';
import { layerList, layerParts, testOn } from './layerbasics.js';
import { visualSize } from './layerruntime.js';
import { activeVolume } from './frames.js';

// What is on the canvas, in a few words, for the performance log: "video 3840×2160, 2 × visual 2048×1024".
function showingSummary() {
  const counts = new Map();
  for (const d of layerList) {
    const r = layerParts.get(d.id);
    if (!r || !r.loaded || d.visible === false) continue;
    let what = d.type;
    if (r.video) what = `${r.kind === 'pano' ? '360 video' : 'video'} ${r.video.videoWidth}×${r.video.videoHeight}`;
    else if (r.vis) what = `visual ${visualSize(d).map(Math.round).join('×')}`;
    else if (r.web) what = r.web.stream ? 'web page as a stream' : 'web page as raw frames';
    else if (r.kind === 'model') what = '3D model';
    else if (r.kind === 'pano') what = '360 picture';
    counts.set(what, (counts.get(what) || 0) + 1);
  }
  return [...counts].map(([what, n]) => (n > 1 ? `${n} × ${what}` : what)).join(', ') || 'nothing';
}
// Video frames the player had to skip since the last sample, across every playing video.
function videoDropsSinceLast() {
  let frames = 0, drops = 0;
  for (const r of layerParts.values()) {
    const q = r.video && r.video.getVideoPlaybackQuality ? r.video.getVideoPlaybackQuality() : null;
    if (q) { frames += q.totalVideoFrames; drops += q.droppedVideoFrames; }
  }
  const since = { frames: Math.max(0, frames - videoFramesSeen), drops: Math.max(0, drops - videoDropsSeen) };
  setVideoFramesSeen(frames); setVideoDropsSeen(drops);
  return since;
}
export function takePerfSample() {
  const sample = perfSampler && perfSampler.take(performance.now());
  if (!sample) return;
  const video = videoDropsSinceLast();
  setPerfSample({ ...sample, showing: showingSummary(), lost: contextLosses,
    videoFrames: video.frames, videoDrops: video.drops, memory: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null });
}
// True while a web page or a game is shown as its own page on top of the canvas. That part is not in the canvas
// picture, so the small copy does not have it and the control panel captures the window to show it.
export function pageOnTop() {
  if (activeVolume() && !testOn) return true;
  return layerList.some((d) => { const r = layerParts.get(d.id); return !!(r && r.direct && r.loaded && d.visible !== false); });
}
export function sendCanvasCopy() {
  const copy = canvasCopier && canvasCopier.collect();
  if (copy) copyChannel.postMessage({ group: GROUP, width: copy.width, height: copy.height, pixels: copy.pixels.buffer });
}
