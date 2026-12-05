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
  for (const layer of layerList) {
    const parts = layerParts.get(layer.id);
    if (!parts || !parts.loaded || layer.visible === false) continue;
    let what = layer.type;
    if (parts.video) what = `${parts.kind === 'pano' ? '360 video' : 'video'} ${parts.video.videoWidth}×${parts.video.videoHeight}`;
    else if (parts.vis) what = `visual ${visualSize(layer).map(Math.round).join('×')}`;
    else if (parts.web) what = parts.web.stream ? 'web page as a stream' : 'web page as raw frames';
    else if (parts.kind === 'model') what = '3D model';
    else if (parts.kind === 'pano') what = '360 picture';
    counts.set(what, (counts.get(what) || 0) + 1);
  }
  return [...counts].map(([what, count]) => (count > 1 ? `${count} × ${what}` : what)).join(', ') || 'nothing';
}
// Video frames the player had to skip since the last sample, across every playing video.
function videoDropsSinceLast() {
  let frames = 0, drops = 0;
  for (const parts of layerParts.values()) {
    const playback = parts.video && parts.video.getVideoPlaybackQuality ? parts.video.getVideoPlaybackQuality() : null;
    if (playback) { frames += playback.totalVideoFrames; drops += playback.droppedVideoFrames; }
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
  return layerList.some((layer) => { const parts = layerParts.get(layer.id); return !!(parts && parts.direct && parts.loaded && layer.visible !== false); });
}
export function sendCanvasCopy() {
  const copy = canvasCopier && canvasCopier.collect();
  if (copy) copyChannel.postMessage({ group: GROUP, width: copy.width, height: copy.height, pixels: copy.pixels.buffer });
}
