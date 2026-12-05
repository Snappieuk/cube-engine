// YouTube layers (desktop app only).
import * as THREE from 'three';
import { QUERY, settings } from './state.js';
import { prepareTexture } from './loaders.js';
import { layerList, muted, layerParts, setDirty } from './layerbasics.js';
import { postStatus } from './commands.js';

// Like Igloo's YouTube player: the normal YouTube embed plays in a hidden frame behind the canvas, adverts included,
// and the engine draws the frames of its video onto the screens with the right 360 projection.
// The desktop app turns off the cross-origin wall for the canvas window so the engine can reach that video.
export async function createYouTube(layer, parts) {
  parts.ytId = layer.yt;
  const id = encodeURIComponent(layer.yt);
  const element = document.createElement('iframe');
  element.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
  element.referrerPolicy = 'strict-origin-when-cross-origin';
  // big enough that YouTube picks a sharp stream, and behind the canvas so it is never seen
  Object.assign(element.style, { position: 'fixed', left: '0px', top: '0px', width: '2560px', height: '1440px', border: '0', zIndex: '-1', pointerEvents: 'none' });
  const base = QUERY.get('ytbase') || 'https://www.youtube.com/embed/';   // ytbase is only for testing
  element.src = `${base}${id}?autoplay=1&controls=0&loop=1&playlist=${id}&playsinline=1&enablejsapi=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&vq=hd2160&origin=${encodeURIComponent(location.origin)}`;
  document.body.append(element);
  parts.yt = { frame: element, ad: false, title: '', poll: 0 };
  const t0 = performance.now();
  let v = null;
  while (!parts.dead) {
    let doc = null;
    try { doc = element.contentDocument; } catch (error) { doc = null; }
    if (doc) {
      const err = doc.querySelector('.ytp-error, .ytp-error-content');
      if (err && err.offsetParent !== null && err.textContent.trim()) throw new Error('YouTube says: ' + err.textContent.trim().replace(/\s+/g, ' ').slice(0, 160));
      v = doc.querySelector('video');
      if (v && v.videoWidth > 0 && v.readyState >= 2) break;
    }
    if (performance.now() - t0 > 30000) {
      throw new Error(doc ? 'The YouTube video did not start. Check the link and the internet connection.'
        : 'The engine could not reach the YouTube player. Restart the Engine³ app.');
    }
    await new Promise((res) => setTimeout(res, 300));
  }
  if (parts.dead) return;
  ytStyle(element);
  ytUse(parts, v);
  ytQuality(parts, layer);
  parts.yt.poll = setInterval(() => ytPoll(layer.id), 500);
  parts.loaded = true;
}
function ytDoc(parts) { try { return parts.yt.frame.contentDocument; } catch (error) { return null; } }
export function ytPlayer(parts) { const doc = ytDoc(parts); return doc && doc.getElementById('movie_player'); }
function ytStyle(frameElement) {
  // YouTube also draws its own 360 view, which nobody sees here. Hiding it saves graphics work.
  try {
    const doc = frameElement.contentDocument;
    if (doc.getElementById('e3-yt')) return;
    const st = doc.createElement('style'); st.id = 'e3-yt';
    st.textContent = 'canvas{display:none !important}';
    doc.head.append(st);
  } catch (error) { /* ignore */ }
}
function ytUse(parts, v) {
  if (parts.video === v) return;
  if (parts.tex) parts.tex.dispose();
  const layer = layerList.find((x) => layerParts.get(x.id) === parts);
  parts.video = v; v.volume = settings.volume; if (muted || parts.userMuted || (layer && layer.muted)) v.muted = true;
  parts.aspect = v.videoWidth / Math.max(1, v.videoHeight);
  parts.tex = prepareTexture(new THREE.VideoTexture(v));
  parts.tex.generateMipmaps = false; parts.tex.minFilter = THREE.LinearFilter;
}
// YouTube streams most 360 videos as a cubemap in a 16:9 frame, but some as a stretched equirectangular picture.
// The frame shape cannot tell them apart, so look at the picture: a cubemap has hard seams between its two rows of faces.
const detCanvas = document.createElement('canvas'); detCanvas.width = 192; detCanvas.height = 108;
function ytDetect(parts) {
  const v = parts.video;
  if (!v || v.readyState < 2 || !v.videoWidth) return null;
  const a = v.videoWidth / v.videoHeight;
  if (Math.abs(a - 2) < 0.06) return { proj: 'equirect' };
  if (a < 1) return { proj: 'eac', rot: 1 };                 // a tall frame: a cubemap turned a quarter turn
  if (a < 1.6 || a > 1.9) return null;
  parts.yt.det = parts.yt.det || { eac: 0, equi: 0, last: 0 };
  const det = parts.yt.det, now = performance.now();
  const verdict = () => {
    if (det.sbs >= 2) return { proj: 'eac', stereo: 'sbs', rot: 1 };
    if (det.eac + det.equi >= 3) return { proj: det.eac > det.equi ? 'eac' : 'equirect' };
    return null;
  };
  det.sbs = det.sbs || 0;
  if (now - det.last < 1500 || det.eac + det.equi + det.sbs >= 6) return verdict();
  det.last = now;
  let px;
  try { const context = detCanvas.getContext('2d', { willReadFrequently: true }); context.drawImage(v, 0, 0, 192, 108); px = context.getImageData(0, 0, 192, 108).data; } catch (error) { return null; }
  const lum = (x, y) => { const i = (y * 192 + x) * 4; return px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11; };
  const colDiff = (x, x2 = x + 1) => { let total = 0; for (let y = 4; y < 104; y++) total += Math.abs(lum(x, y) - lum(x2, y)); return total / 100; };
  let spread = 0; for (let i = 0; i < px.length; i += 16) spread += px[i]; spread /= px.length / 16;
  if (spread < 6) return null;                               // a black frame says nothing
  // 1. a 360 equirectangular picture wraps round: its left and right edges join up. A cubemap's do not.
  const cols = []; for (let x = 4; x < 187; x += 3) cols.push(colDiff(x));
  cols.sort((first, second) => first - second);
  const cbase = cols[cols.length >> 1] + 0.5;
  const wrapJoins = colDiff(0, 191) < cbase * 2.5 + 3;
  // 2. its top and bottom rows are the poles, smeared to nearly one colour. A cubemap's are full of detail.
  const rowSpread = (y) => { let mean = 0, squares = 0; for (let x = 0; x < 192; x++) { const brightness = lum(x, y); mean += brightness; squares += brightness * brightness; } mean /= 192; return Math.sqrt(Math.max(0, squares / 192 - mean * mean)); };
  const polesFlat = (rowSpread(1) + rowSpread(106)) / 2 < 10;
  // 3. a 3D video holds two nearly identical pictures side by side, one for each eye
  let same = 0, shifted = 0;
  for (let y = 4; y < 104; y += 2) for (let x = 2; x < 94; x += 2) { same += Math.abs(lum(x, y) - lum(x + 96, y)); shifted += Math.abs(lum(x, y) - lum(x + 48, y)); }
  if (same < shifted * 0.45 && shifted > 600) { det.sbs++; return verdict(); }
  if (wrapJoins && polesFlat) det.equi++;
  else if (!wrapJoins && !polesFlat) det.eac++;
  else det.unsure = (det.unsure || 0) + 1;
  if (det.unsure >= 8 && det.eac + det.equi < 3) return { proj: 'eac' };   // no clear answer: most YouTube 360 streams are cubemaps
  return verdict();
}
function ytQuality(parts, layer) {
  const player = ytPlayer(parts);
  try {
    // YouTube picks a stream for the player's size and the connection. Ask for the best one up to the limit, and
    // again whenever it drops. The limit is the layer's own Resolution if it has one, otherwise YouTube quality in
    // Settings. 8K is too heavy for most PCs to play smoothly.
    const ORDER = ['highres', 'hd2880', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
    const cap = ORDER.indexOf(layer.ytQuality || settings.ytQuality || 'hd2160');
    const lv = player && player.getAvailableQualityLevels && player.getAvailableQualityLevels().filter((choice) => ORDER.indexOf(choice) >= cap);
    if (!lv || !lv.length) return;
    const want = lv.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))[0];
    const now = player.getPlaybackQuality && player.getPlaybackQuality();
    if (now === want) return;
    if (player.setPlaybackQualityRange) player.setPlaybackQualityRange(want, want);
    if (player.setPlaybackQuality) player.setPlaybackQuality(want);
  } catch (error) { /* ignore */ }
}
function ytPoll(id) {
  const parts = layerParts.get(id), layer = layerList.find((x) => x.id === id);
  if (!parts || parts.dead || !layer) return;
  const doc = ytDoc(parts);
  if (!doc) return;
  ytStyle(parts.yt.frame);
  const v = doc.querySelector('video');
  if (v && v !== parts.video && v.videoWidth > 0) ytUse(parts, v);
  const element = doc.getElementById('movie_player');
  const ad = !!(element && element.classList.contains('ad-showing'));
  const asp = parts.video && parts.video.videoWidth ? parts.video.videoWidth / parts.video.videoHeight : parts.aspect;
  const title = ((element && element.getVideoData && element.getVideoData() || {}).title) || '';
  const changed = ad !== parts.yt.ad || Math.abs(asp - parts.aspect) > 0.01 || title !== parts.yt.title;
  if ((ad !== parts.yt.ad && !ad) || (!ad && (parts.yt.qn = (parts.yt.qn || 0) + 1) % 6 === 0)) ytQuality(parts, layer);
  parts.yt.ad = ad; parts.aspect = asp; parts.yt.title = title;
  if (!ad && parts.video && !parts.video.paused) {
    const pj = ytDetect(parts);
    if (pj && JSON.stringify(pj) !== JSON.stringify(parts.yt.proj)) { parts.yt.proj = pj; setDirty(true); postStatus(); }
  }
  parts.kind = ad || layer.as === 'flat' ? 'flat' : 'pano';
  if (changed) { setDirty(true); postStatus(); }
}
