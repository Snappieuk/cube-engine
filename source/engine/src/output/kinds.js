// The kinds of layer. For each kind: how its working parts are made, and how it is shown (flat or as a surround).
// Adding a kind of layer starts here.
import { clamp } from '../maths.js';
import * as THREE from 'three';
import { createVisual } from '../visual.js';
import { contentUrl, buildsFit } from '../shared.js';
import { LEAD, SPLIT, WEB, settings } from './state.js';
import { renderer } from './renderer.js';
import { roomText } from './scene.js';
import { loadImage, loadModel, prepareTexture } from './loaders.js';
import { muted } from './layerbasics.js';
import { directMode, hookDirectFrame, ownsDirect, pageMode, pageUrl } from './directpages.js';
import { visualSize } from './layerruntime.js';
import { drawGenerated } from './textlayers.js';
import { createPanoPage } from './pages360.js';
import { createLive } from './capturelayers.js';
import { createYouTube } from './youtube.js';
import { preloadSlide } from './slides.js';
import { webPageSize } from './webpages.js';
import { WEB_STREAM, makeWebTexture, startWebStream } from './webstream.js';
import { volumeSrc, makeFrame, placeFrames } from './frames.js';

// Each maker fills in r, the layer's working parts, from d, the layer as the control panel describes it.
// A maker that waits for something checks r.dead afterwards: the layer may have been removed while it waited.

function makeVisual(d, r) {
  r.vis = createVisual();
  r.kind = (d.visual || {}).fill !== 'box' ? 'pano' : 'flat';
  const [w, h] = visualSize(d);
  r.vis.update(renderer, d.visual || {}, w, h, performance.now(), 1000, null, 0);
  r.tex = r.vis.tex(); r.aspect = w / h; r.loaded = true;
}

function makeGenerated(d, r) {
  drawGenerated(d, r);
  r.kind = roomText(d) ? 'pano' : 'flat'; r.loaded = true;
}

async function makeWebPage(d, r) {
  if (directMode(d) && !ownsDirect(d)) { r.kind = 'none'; r.loaded = true; return; }   // another canvas window shows this page
  if (directMode(d)) {
    r.direct = true; r.kind = 'flat';
    r.iframe = makeFrame(pageUrl(d), 'web'); r.iframe.classList.add('direct'); hookDirectFrame(r.iframe);
    r.loaded = true; placeFrames();
    return;
  }
  if (pageMode(d) === '360') { await createPanoPage(d, r); return; }
  // the page runs in a hidden window of the app and arrives here as a picture, so it can go anywhere on the canvas
  if (!WEB) throw new Error('Web pages need the Engine³ desktop app.');
  const [pw, ph] = webPageSize(d);
  r.web = { w: pw, h: ph, url: pageUrl(d), zoom: d.zoom || 100, stream: null };
  r.tex = makeWebTexture(pw, ph);
  r.aspect = pw / ph; r.kind = 'flat'; r.swap = 1;
  // with several canvas windows the lead makes the page, and every window shows its picture
  const page = { id: d.id, url: r.web.url, width: pw, height: ph, zoom: r.web.zoom / 100 };
  if (!SPLIT || LEAD) await window.engineShell.webCreate({ ...page, stream: WEB_STREAM });
  if (WEB_STREAM && !(await startWebStream(d.id, r)) && !r.dead && (!SPLIT || LEAD)) {
    await window.engineShell.webCreate({ ...page, stream: false });   // no stream: have the app send raw frames
  }
  if (r.dead) return;
  r.loaded = true;
}

function makeVolumePage(d, r) {
  if (!buildsFit(settings)) throw new Error('Volume pages were made for the older one-wall layout and do not run on this setup yet.');
  r.iframe = makeFrame(volumeSrc(d), 'volume');   // a volume page is one hidden frame covering every surface
  r.loaded = true; placeFrames();
}

async function makeModel(d, r) {
  const { obj, animations } = await loadModel(d.src);
  if (r.dead) return;
  const box = new THREE.Box3().setFromObject(obj);
  r.box = box; r.size0 = box.getSize(new THREE.Vector3()); r.center0 = box.getCenter(new THREE.Vector3());
  r.obj = obj; r.pivot = new THREE.Group(); r.inner = new THREE.Group();
  r.inner.add(obj); r.pivot.add(r.inner);
  if (animations.length) { r.mixer = new THREE.AnimationMixer(obj); animations.forEach((a) => r.mixer.clipAction(a).play()); }
  r.loaded = true;
}

async function makeSlides(d, r) {
  const first = clamp(d.slide | 0, 0, d.files.length - 1);   // a cue can start the deck part-way through
  r.slides = { files: d.files, index: first, texs: [] };
  r.slides.texs[first] = await loadImage(d.files[first]);
  r.aspect = r.slides.texs[first].image.width / r.slides.texs[first].image.height;
  r.kind = 'flat'; r.loaded = true;
  preloadSlide(r, first + 1); preloadSlide(r, first - 1);
}

async function makeVideo(d, r) {
  const v = document.createElement('video');
  v.src = contentUrl(d.src); v.loop = d.loop !== false; v.playsInline = true; v.preload = 'auto'; v.volume = settings.volume; v.muted = muted || !!d.muted;
  await new Promise((res, rej) => {
    v.addEventListener('loadeddata', res, { once: true });
    v.addEventListener('error', () => rej(new Error('This video format could not be played. Try H.264 MP4.')), { once: true });
  });
  if (r.dead) { v.removeAttribute('src'); return; }
  try { await v.play(); } catch (e) { v.muted = true; try { await v.play(); } catch (e2) { /* ignore */ } }
  r.video = v; r.aspect = v.videoWidth / v.videoHeight;
  r.tex = prepareTexture(new THREE.VideoTexture(v));
  r.tex.generateMipmaps = false; r.tex.minFilter = THREE.LinearFilter;   // mipmapping a 4K video every frame is expensive
  r.loaded = true;
}

async function makePicture(d, r) {
  r.tex = await loadImage(d.src);
  if (r.dead) return;
  r.aspect = r.tex.image.width / r.tex.image.height; r.loaded = true;
}

// Pictures, videos and slide decks share the kinds 'auto', 'flat' and 'pano'. What the file is decides how it is made.
const makeMedia = (d, r) => (d.media === 'slides' ? makeSlides(d, r) : d.media === 'video' ? makeVideo(d, r) : makePicture(d, r));

const surroundIf = (yes) => (yes ? 'pano' : 'flat');

// make: fills in the layer's working parts.
// shownAs: 'flat' or 'pano' (a surround), where the layer's own settings decide it. Left out where make decides.
export const KINDS = {
  auto: { make: makeMedia, shownAs: (d, r) => surroundIf(Math.abs(r.aspect - 2) < 0.04) },   // a 2:1 picture is taken as a 360
  flat: { make: makeMedia, shownAs: () => 'flat' },
  pano: { make: makeMedia, shownAs: () => 'pano' },
  youtube: { make: createYouTube, shownAs: (d) => surroundIf(d.as !== 'flat') },
  camera: { make: createLive, shownAs: (d) => surroundIf(d.as === 'pano' || d.as === 'game') },
  screen: { make: createLive, shownAs: (d) => surroundIf(d.as === 'pano' || d.as === 'game') },
  visual: { make: makeVisual },
  text: { make: makeGenerated },
  colour: { make: makeGenerated },
  web: { make: makeWebPage },
  volume: { make: makeVolumePage },
  model: { make: makeModel },
};

// A layer of a kind this version does not know is treated as a picture, as before.
export const kindOf = (d) => KINDS[d.type] || KINDS.auto;
