// YouTube layers (desktop app only).
import * as THREE from 'three';
import { QUERY, settings } from './state.js';
import { prepareTexture } from './loaders.js';
import { layerList, muted, layerParts, setDirty } from './layerbasics.js';
import { postStatus } from './commands.js';

// Like Igloo's YouTube player: the normal YouTube embed plays in a hidden frame behind the canvas, adverts included,
// and the engine draws the frames of its video onto the screens with the right 360 projection.
// The desktop app turns off the cross-origin wall for the canvas window so the engine can reach that video.
export async function createYouTube(d, r) {
  r.ytId = d.yt;
  const id = encodeURIComponent(d.yt);
  const f = document.createElement('iframe');
  f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  // big enough that YouTube picks a sharp stream, and behind the canvas so it is never seen
  Object.assign(f.style, { position: 'fixed', left: '0px', top: '0px', width: '2560px', height: '1440px', border: '0', zIndex: '-1', pointerEvents: 'none' });
  const base = QUERY.get('ytbase') || 'https://www.youtube.com/embed/';   // ytbase is only for testing
  f.src = `${base}${id}?autoplay=1&controls=0&loop=1&playlist=${id}&playsinline=1&enablejsapi=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&vq=hd2160&origin=${encodeURIComponent(location.origin)}`;
  document.body.append(f);
  r.yt = { frame: f, ad: false, title: '', poll: 0 };
  const t0 = performance.now();
  let v = null;
  while (!r.dead) {
    let doc = null;
    try { doc = f.contentDocument; } catch (e) { doc = null; }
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
  if (r.dead) return;
  ytStyle(f);
  ytUse(r, v);
  ytQuality(r, d);
  r.yt.poll = setInterval(() => ytPoll(d.id), 500);
  r.loaded = true;
}
function ytDoc(r) { try { return r.yt.frame.contentDocument; } catch (e) { return null; } }
export function ytPlayer(r) { const doc = ytDoc(r); return doc && doc.getElementById('movie_player'); }
function ytStyle(f) {
  // YouTube also draws its own 360 view, which nobody sees here. Hiding it saves graphics work.
  try {
    const doc = f.contentDocument;
    if (doc.getElementById('e3-yt')) return;
    const st = doc.createElement('style'); st.id = 'e3-yt';
    st.textContent = 'canvas{display:none !important}';
    doc.head.append(st);
  } catch (e) { /* ignore */ }
}
function ytUse(r, v) {
  if (r.video === v) return;
  if (r.tex) r.tex.dispose();
  const d = layerList.find((x) => layerParts.get(x.id) === r);
  r.video = v; v.volume = settings.volume; if (muted || r.userMuted || (d && d.muted)) v.muted = true;
  r.aspect = v.videoWidth / Math.max(1, v.videoHeight);
  r.tex = prepareTexture(new THREE.VideoTexture(v));
  r.tex.generateMipmaps = false; r.tex.minFilter = THREE.LinearFilter;
}
// YouTube streams most 360 videos as a cubemap in a 16:9 frame, but some as a stretched equirectangular picture.
// The frame shape cannot tell them apart, so look at the picture: a cubemap has hard seams between its two rows of faces.
const detCanvas = document.createElement('canvas'); detCanvas.width = 192; detCanvas.height = 108;
function ytDetect(r) {
  const v = r.video;
  if (!v || v.readyState < 2 || !v.videoWidth) return null;
  const a = v.videoWidth / v.videoHeight;
  if (Math.abs(a - 2) < 0.06) return { proj: 'equirect' };
  if (a < 1) return { proj: 'eac', rot: 1 };                 // a tall frame: a cubemap turned a quarter turn
  if (a < 1.6 || a > 1.9) return null;
  r.yt.det = r.yt.det || { eac: 0, equi: 0, last: 0 };
  const D = r.yt.det, now = performance.now();
  const verdict = () => (D.sbs >= 2 ? { proj: 'eac', stereo: 'sbs', rot: 1 } : D.eac + D.equi >= 3 ? { proj: D.eac > D.equi ? 'eac' : 'equirect' } : null);
  D.sbs = D.sbs || 0;
  if (now - D.last < 1500 || D.eac + D.equi + D.sbs >= 6) return verdict();
  D.last = now;
  let px;
  try { const g = detCanvas.getContext('2d', { willReadFrequently: true }); g.drawImage(v, 0, 0, 192, 108); px = g.getImageData(0, 0, 192, 108).data; } catch (e) { return null; }
  const lum = (x, y) => { const i = (y * 192 + x) * 4; return px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11; };
  const colDiff = (x, x2 = x + 1) => { let t = 0; for (let y = 4; y < 104; y++) t += Math.abs(lum(x, y) - lum(x2, y)); return t / 100; };
  let spread = 0; for (let i = 0; i < px.length; i += 16) spread += px[i]; spread /= px.length / 16;
  if (spread < 6) return null;                               // a black frame says nothing
  // 1. a 360 equirectangular picture wraps round: its left and right edges join up. A cubemap's do not.
  const cols = []; for (let x = 4; x < 187; x += 3) cols.push(colDiff(x));
  cols.sort((p, q) => p - q);
  const cbase = cols[cols.length >> 1] + 0.5;
  const wrapJoins = colDiff(0, 191) < cbase * 2.5 + 3;
  // 2. its top and bottom rows are the poles, smeared to nearly one colour. A cubemap's are full of detail.
  const rowSpread = (y) => { let m = 0, q = 0; for (let x = 0; x < 192; x++) { const l = lum(x, y); m += l; q += l * l; } m /= 192; return Math.sqrt(Math.max(0, q / 192 - m * m)); };
  const polesFlat = (rowSpread(1) + rowSpread(106)) / 2 < 10;
  // 3. a 3D video holds two nearly identical pictures side by side, one for each eye
  let same = 0, shifted = 0;
  for (let y = 4; y < 104; y += 2) for (let x = 2; x < 94; x += 2) { same += Math.abs(lum(x, y) - lum(x + 96, y)); shifted += Math.abs(lum(x, y) - lum(x + 48, y)); }
  if (same < shifted * 0.45 && shifted > 600) { D.sbs++; return verdict(); }
  if (wrapJoins && polesFlat) D.equi++;
  else if (!wrapJoins && !polesFlat) D.eac++;
  else D.unsure = (D.unsure || 0) + 1;
  if (D.unsure >= 8 && D.eac + D.equi < 3) return { proj: 'eac' };   // no clear answer: most YouTube 360 streams are cubemaps
  return verdict();
}
function ytQuality(r, d) {
  const p = ytPlayer(r);
  try {
    // YouTube picks a stream for the player's size and the connection. Ask for the best one up to the limit, and
    // again whenever it drops. The limit is the layer's own Resolution if it has one, otherwise YouTube quality in
    // Settings. 8K is too heavy for most PCs to play smoothly.
    const ORDER = ['highres', 'hd2880', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
    const cap = ORDER.indexOf(d.ytQuality || settings.ytQuality || 'hd2160');
    const lv = p && p.getAvailableQualityLevels && p.getAvailableQualityLevels().filter((q) => ORDER.indexOf(q) >= cap);
    if (!lv || !lv.length) return;
    const want = lv.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))[0];
    const now = p.getPlaybackQuality && p.getPlaybackQuality();
    if (now === want) return;
    if (p.setPlaybackQualityRange) p.setPlaybackQualityRange(want, want);
    if (p.setPlaybackQuality) p.setPlaybackQuality(want);
  } catch (e) { /* ignore */ }
}
function ytPoll(id) {
  const r = layerParts.get(id), d = layerList.find((x) => x.id === id);
  if (!r || r.dead || !d) return;
  const doc = ytDoc(r);
  if (!doc) return;
  ytStyle(r.yt.frame);
  const v = doc.querySelector('video');
  if (v && v !== r.video && v.videoWidth > 0) ytUse(r, v);
  const p = doc.getElementById('movie_player');
  const ad = !!(p && p.classList.contains('ad-showing'));
  const asp = r.video && r.video.videoWidth ? r.video.videoWidth / r.video.videoHeight : r.aspect;
  const title = ((p && p.getVideoData && p.getVideoData() || {}).title) || '';
  const changed = ad !== r.yt.ad || Math.abs(asp - r.aspect) > 0.01 || title !== r.yt.title;
  if ((ad !== r.yt.ad && !ad) || (!ad && (r.yt.qn = (r.yt.qn || 0) + 1) % 6 === 0)) ytQuality(r, d);
  r.yt.ad = ad; r.aspect = asp; r.yt.title = title;
  if (!ad && r.video && !r.video.paused) {
    const pj = ytDetect(r);
    if (pj && JSON.stringify(pj) !== JSON.stringify(r.yt.proj)) { r.yt.proj = pj; setDirty(true); postStatus(); }
  }
  r.kind = ad || d.as === 'flat' ? 'flat' : 'pano';
  if (changed) { setDirty(true); postStatus(); }
}
