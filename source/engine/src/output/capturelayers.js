// Camera and screen capture layers.
import * as THREE from 'three';
import { prepareTexture } from './loaders.js';
import { setDirty } from './layerbasics.js';
import { postStatus } from './commands.js';

// A camera, capture card or captured window is opened by whichever window is playing the content, so never twice.
export async function createLive(layer, parts) {
  let stream;
  try {
    if (layer.type === 'screen') {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: layer.source, maxWidth: 3840, maxHeight: 2160, maxFrameRate: 60 } } });
    } else {
      const v = { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } };
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: layer.device ? { ...v, deviceId: { exact: layer.device } } : v });
    }
  } catch (error) {
    throw new Error(layer.type === 'screen' ? 'That window or screen could not be captured. It may have been closed. Pick it again.'
      : 'The camera could not be opened. It may be unplugged or in use by another program.');
  }
  if (parts.dead) { stream.getTracks().forEach((track) => track.stop()); return; }
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.srcObject = stream;
  await new Promise((res) => { v.onloadeddata = res; setTimeout(res, 5000); });
  v.play().catch(() => {});
  parts.video = v; parts.live = stream;
  const upd = () => { if (v.videoWidth) { parts.aspect = v.videoWidth / v.videoHeight; setDirty(true); } };
  upd(); v.addEventListener('resize', upd);
  parts.tex = prepareTexture(new THREE.VideoTexture(v)); parts.tex.generateMipmaps = false; parts.tex.minFilter = THREE.LinearFilter;
  stream.getVideoTracks()[0].addEventListener('ended', () => { parts.error = layer.type === 'screen' ? 'The captured window was closed.' : 'The camera was disconnected.'; postStatus(); });
  parts.loaded = true;
}
