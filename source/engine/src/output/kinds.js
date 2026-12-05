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

function makeVisual(layer, parts) {
  parts.vis = createVisual();
  parts.kind = (layer.visual || {}).fill !== 'box' ? 'pano' : 'flat';
  const [width, height] = visualSize(layer);
  parts.vis.update(renderer, layer.visual || {}, width, height, performance.now(), 1000, null, 0);
  parts.tex = parts.vis.tex(); parts.aspect = width / height; parts.loaded = true;
}

function makeGenerated(layer, parts) {
  drawGenerated(layer, parts);
  parts.kind = roomText(layer) ? 'pano' : 'flat'; parts.loaded = true;
}

async function makeWebPage(layer, parts) {
  if (directMode(layer) && !ownsDirect(layer)) { parts.kind = 'none'; parts.loaded = true; return; }   // another canvas window shows this page
  if (directMode(layer)) {
    parts.direct = true; parts.kind = 'flat';
    parts.iframe = makeFrame(pageUrl(layer), 'web'); parts.iframe.classList.add('direct'); hookDirectFrame(parts.iframe);
    parts.loaded = true; placeFrames();
    return;
  }
  if (pageMode(layer) === '360') { await createPanoPage(layer, parts); return; }
  // the page runs in a hidden window of the app and arrives here as a picture, so it can go anywhere on the canvas
  if (!WEB) throw new Error('Web pages need the Engine³ desktop app.');
  const [pw, ph] = webPageSize(layer);
  parts.web = { w: pw, h: ph, url: pageUrl(layer), zoom: layer.zoom || 100, stream: null };
  parts.tex = makeWebTexture(pw, ph);
  parts.aspect = pw / ph; parts.kind = 'flat'; parts.swap = 1;
  // with several canvas windows the lead makes the page, and every window shows its picture
  const page = { id: layer.id, url: parts.web.url, width: pw, height: ph, zoom: parts.web.zoom / 100 };
  if (!SPLIT || LEAD) await window.engineShell.webCreate({ ...page, stream: WEB_STREAM });
  if (WEB_STREAM && !(await startWebStream(layer.id, parts)) && !parts.dead && (!SPLIT || LEAD)) {
    await window.engineShell.webCreate({ ...page, stream: false });   // no stream: have the app send raw frames
  }
  if (parts.dead) return;
  parts.loaded = true;
}

function makeVolumePage(layer, parts) {
  if (!buildsFit(settings)) throw new Error('Volume pages were made for the older one-wall layout and do not run on this setup yet.');
  parts.iframe = makeFrame(volumeSrc(layer), 'volume');   // a volume page is one hidden frame covering every surface
  parts.loaded = true; placeFrames();
}

async function makeModel(layer, parts) {
  const { obj, animations } = await loadModel(layer.src);
  if (parts.dead) return;
  const box = new THREE.Box3().setFromObject(obj);
  parts.box = box; parts.size0 = box.getSize(new THREE.Vector3()); parts.center0 = box.getCenter(new THREE.Vector3());
  parts.obj = obj; parts.pivot = new THREE.Group(); parts.inner = new THREE.Group();
  parts.inner.add(obj); parts.pivot.add(parts.inner);
  if (animations.length) { parts.mixer = new THREE.AnimationMixer(obj); animations.forEach((a) => parts.mixer.clipAction(a).play()); }
  parts.loaded = true;
}

async function makeSlides(layer, parts) {
  const first = clamp(layer.slide | 0, 0, layer.files.length - 1);   // a cue can start the deck part-way through
  parts.slides = { files: layer.files, index: first, texs: [] };
  parts.slides.texs[first] = await loadImage(layer.files[first]);
  parts.aspect = parts.slides.texs[first].image.width / parts.slides.texs[first].image.height;
  parts.kind = 'flat'; parts.loaded = true;
  preloadSlide(parts, first + 1); preloadSlide(parts, first - 1);
}

async function makeVideo(layer, parts) {
  const v = document.createElement('video');
  v.src = contentUrl(layer.src); v.loop = layer.loop !== false; v.playsInline = true; v.preload = 'auto'; v.volume = settings.volume; v.muted = muted || !!layer.muted;
  await new Promise((res, rej) => {
    v.addEventListener('loadeddata', res, { once: true });
    v.addEventListener('error', () => rej(new Error('This video format could not be played. Try H.264 MP4.')), { once: true });
  });
  if (parts.dead) { v.removeAttribute('src'); return; }
  try { await v.play(); } catch (error) { v.muted = true; try { await v.play(); } catch (e2) { /* ignore */ } }
  parts.video = v; parts.aspect = v.videoWidth / v.videoHeight;
  parts.tex = prepareTexture(new THREE.VideoTexture(v));
  parts.tex.generateMipmaps = false; parts.tex.minFilter = THREE.LinearFilter;   // mipmapping a 4K video every frame is expensive
  parts.loaded = true;
}

async function makePicture(layer, parts) {
  parts.tex = await loadImage(layer.src);
  if (parts.dead) return;
  parts.aspect = parts.tex.image.width / parts.tex.image.height; parts.loaded = true;
}

// Pictures, videos and slide decks share the kinds 'auto', 'flat' and 'pano'. What the file is decides how it is made.
const makeMedia = (layer, parts) => {
  if (layer.media === 'slides') return makeSlides(layer, parts);
  if (layer.media === 'video') return makeVideo(layer, parts);
  return makePicture(layer, parts);
};

const surroundIf = (yes) => (yes ? 'pano' : 'flat');

// make: fills in the layer's working parts.
// shownAs: 'flat' or 'pano' (a surround), where the layer's own settings decide it. Left out where make decides.
export const KINDS = {
  auto: { make: makeMedia, shownAs: (layer, parts) => surroundIf(Math.abs(parts.aspect - 2) < 0.04) },   // a 2:1 picture is taken as a 360
  flat: { make: makeMedia, shownAs: () => 'flat' },
  pano: { make: makeMedia, shownAs: () => 'pano' },
  youtube: { make: createYouTube, shownAs: (layer) => surroundIf(layer.as !== 'flat') },
  camera: { make: createLive, shownAs: (layer) => surroundIf(layer.as === 'pano' || layer.as === 'game') },
  screen: { make: createLive, shownAs: (layer) => surroundIf(layer.as === 'pano' || layer.as === 'game') },
  visual: { make: makeVisual },
  text: { make: makeGenerated },
  colour: { make: makeGenerated },
  web: { make: makeWebPage },
  volume: { make: makeVolumePage },
  model: { make: makeModel },
};

// A layer of a kind this version does not know is treated as a picture, as before.
export const kindOf = (layer) => KINDS[layer.type] || KINDS.auto;
