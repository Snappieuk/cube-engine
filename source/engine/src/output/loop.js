// Drawing one frame, the frame timer and window resizing. Nothing is drawn unless something changed.
import * as THREE from 'three';
import { setVisualMouse } from '../visual.js';
import { presets, rigOf, rigNames, screenCoordAxes, pinsOf, bowsOf } from '../shared.js';
import { $, EYE, LEAD, MASTER, PREVIEW, ROLE, settings, channel, settingsVersion } from './state.js';
import { canvasCopier, perfSampler, renderer } from './renderer.js';
import { baseMat, baseQuad, flatMat, flatQuad, sceneExposure } from './shaders.js';
import { cutMat, cutQuad, dimMat, dimQuad, drawSceneCurved, drawSceneFlat, freeSceneTargets, sceneTargets } from './scenedraw.js';
import { blendOf, glassSky, grid, groundShadow, hemi, panoEnv, panoEnvSrc, pmrem, roomText, scene, seeThrough,
  setBlend, setPanoEnv, setPanoEnvSrc, setSkyUniforms, skyDirectMat, skyDirectQuad, skyOverMat, skyOverQuad,
  skyTurn, skyUniforms, stage, studioEnv, sun } from './scene.js';
import { NOROT, computeLayout, cornersOf, layoutAt, regions, visible } from './surfaces.js';
import { adjustmentsOf, cropOf, cueGen, layerList, dirty, fade, fadeTo, hexRgb, nav, layerParts, setDirty, setFade, testOn } from './layerbasics.js';
import { soundLevel, visualFps, visualSize } from './layerruntime.js';
import { panoBand, updateCull } from './pagecull.js';
import { canvasOpen, drawMirror, mirrorVideo } from './mirror.js';
import { setLayers, textureOf } from './layerlist.js';
import { clientOfCanvas, layerAreaOn } from './pointer.js';
import { hintOnce } from './look.js';
import { applyModel, applyNav, modelOpts, stepMaster } from './models.js';
import { activeVolume, volumeFeedFor, feedVideos, placeFrames } from './frames.js';
import { fpsNow, postStatus, setConfig, setFpsNow, statusAt, ytDuration } from './commands.js';
import { drawOverlay } from './overlay.js';
import { mapping } from './mapping.js';
import { curvedSurface, dirtyLater, flatPictureFor, freeFlatPicturesExcept, hookVideo, lastPvDraw,
  lastVideoDraw, setDirtyLater, setLastPvDraw, setLastVideoDraw, setVideoFresh, videoFresh, warpCamera, warpMat } from './warp.js';
import { sendSync } from './sync.js';
import { sendCanvasCopy, takePerfSample } from './report.js';

let shadowDrawnFor = '';   // what the shadow was last worked out for (see the frame loop)
export let fpsFrame = 0, fpsAcc = 0, fpsN = 0, last = performance.now(), statusAcc = 0, beat = 0, overlayKey = '';
export function setSurfaceUniforms(u, screenName, i, corners) {
  if (u.uPa) { u.uPa.value.fromArray(corners.pa); u.uPb.value.fromArray(corners.pb); u.uPc.value.fromArray(corners.pc); }
  u.uSurf.value = i;
  const rg = rigOf(settings), geometry = rg.geo[screenName];
  u.uShape.value = geometry.shape === 'cyl' ? 1 : 0;
  if (geometry.shape === 'cyl') { const k = geometry.cyl; u.uCyl.value.set(k.cx, k.cz, k.R, k.a0); u.uCyl2.value.set(k.a1, k.y0, k.h); }
  else { u.uO.value.fromArray(geometry.O); u.uU.value.fromArray(geometry.U); u.uV.value.fromArray(geometry.V); }
  u.uCR.value.fromArray(geometry.canvas); u.uCM.value.set(rg.W, rg.T); u.uTop.value = rg.top;
  u.uCut.value.set(geometry.cut ? 1 : 0, geometry.cut ? geometry.cut.cx : 0, geometry.cut ? geometry.cut.cz : 0, geometry.cut ? geometry.cut.R : 0);
  const sc = PREVIEW ? NOROT() : settings;
  const ax = screenCoordAxes(sc, screenName);
  u.uSTA.value.fromArray(ax.A); u.uSTB.value.fromArray(ax.B); u.uSTC.value.fromArray(ax.C);
}
function frame(now) {
  // the app can move the window after it opens (or after the displays change) without resizing it: place the surfaces again
  if (ROLE === 'span' && layoutAt && (window.screenX !== layoutAt[0] || window.screenY !== layoutAt[1])) resize();
  requestAnimationFrame(frame);
  if (perfSampler) perfSampler.tick(now);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;

  const { pano, model, overs, volumeShowing, animating, mirroring } = findWhatIsShowing(now, dt);

  showVolumeAndOverlay(volumeShowing, mirroring);

  if ((volumeShowing && !mirroring) || (!animating && !dirty)) { tick(dt); return; }
  setDirty(false); setVideoFresh(false); setLastVideoDraw(now); setLastPvDraw(now);
  if (perfSampler) perfSampler.drawStart();

  prepareScene(pano, model);
  if (!model && sceneTargets.size) freeSceneTargets();

  drawEveryScreen(now, pano, model, overs);
  if (perfSampler) perfSampler.drawEnd();
  fpsN++; fpsFrame++;
  tick(dt);
}

// ---- a volume page: the canvas window shows the build's frame, the preview (playing it itself) a live feed of it
function showVolumeAndOverlay(volumeShowing, mirroring) {
  const showFeed = volumeShowing && !mirroring && PREVIEW && volumeFeedFor(rigNames(settings));
  if (!showFeed) feedVideos.forEach((v) => { v.style.display = 'none'; });
  if (MASTER) { $('stage').style.visibility = volumeShowing ? 'hidden' : 'visible'; $('world').style.visibility = volumeShowing ? 'visible' : 'hidden'; }
  else $('stage').style.visibility = showFeed ? 'hidden' : 'visible';

  const okey = [testOn, layerList.some((layer) => layer.visible !== false), innerWidth, innerHeight, settingsVersion, mapping.on, mapping.tool, (mapping.focus || []).join('+'), mapping.key, mapping.wizard].join('|');
  if (okey !== overlayKey) { overlayKey = okey; drawOverlay(); }
}

// ---- what is showing
function findWhatIsShowing(now, dt) {
  const shown = gatherShownLayers(now);
  for (const layer of layerList) { const parts = layerParts.get(layer.id); if (parts && parts.page && parts.page.cull) updateCull(layer, parts, !!shown.pano && shown.pano.r === parts && !testOn); }
  const { pano, overs } = pickBackdrop(shown.pano, shown.panos);
  const volumeShowing = activeVolume() && !testOn;
  const { animating, mirroring } = decideWhetherToDraw(now, dt, shown.videoPlaying, shown.visNew);
  return { pano, model: shown.model, overs, volumeShowing, animating, mirroring };
}

// Goes through the layers that are showing: keeps visuals up to date, and notes the 360 layers, the model and any playing video.
function gatherShownLayers(now) {
  let pano = null, model = null, videoPlaying = false, visNew = false;
  const panos = [];
  for (const layer of layerList) {
    const parts = layerParts.get(layer.id);
    if (!parts || layer.visible === false || !parts.loaded) continue;
    if (parts.vis && !testOn && updateVisual(layer, parts, now)) visNew = true;
    if (parts.kind === 'pano' && textureOf(parts)) { panos.push({ d: layer, r: parts }); pano = { d: layer, r: parts }; }
    if (parts.kind === 'model') model = { d: layer, r: parts };
    if (parts.video && !parts.video.paused) { videoPlaying = true; hookVideo(parts.video); }
  }
  return { pano, model, videoPlaying, visNew, panos };
}

// Brings a visual's picture up to date. Says whether it drew a new one.
function updateVisual(layer, parts, now) {
  const [width, height] = visualSize(layer);
  const visual = layer.visual || {}, room = visual.fill !== 'box';
  if (!parts.vis.update(renderer, visual, width, height, now, visualFps(), room ? panoBand(layer) : null, (visual.graph && visual.graph.nodes && visual.graph.nodes.some((node) => node.type === 'audioin' || (node.params && node.params.sound > 0))) ? soundLevel() : 0)) return false;
  parts.tex = parts.vis.tex(); parts.aspect = width / height;
  const err = parts.vis.error ? 'Custom code: ' + parts.vis.error : '';
  if (err !== (parts.visErr || '')) { parts.visErr = err; parts.error = err; if (MASTER) postStatus(); }
  return true;
}

// see-through 360 layers on top are drawn over the first solid one below them
function pickBackdrop(pano, panos) {
  let overs = [];
  if (panos.length > 1) {
    let b = panos.length - 1;
    while (b > 0 && seeThrough(panos[b].d)) b--;
    overs = panos.slice(b + 1); pano = panos[b];
  } else if (panos.length === 1 && seeThrough(panos[0].d)) { overs = panos.slice(); pano = null; }
  if (pano && roomText(pano.d)) { overs.unshift(pano); pano = null; }   // text in the room never acts as the backdrop
  return { overs, pano };
}

// Whether anything has changed enough to draw a new picture.
function decideWhetherToDraw(now, dt, videoPlaying, visNew) {
  let animating = visNew;
  if (MASTER) {
    if (fade < 0.999) animating = true;   // keep drawing while a cue fades (the fade itself is timed in startCue)
    if (stepMaster(dt)) animating = true;
  }
  // a playing video needs a new picture only when it has a new frame (usually 30 a second), not on every refresh
  if (videoPlaying && (videoFresh || now - lastVideoDraw > 100)) animating = true;
  // the mirror of the canvas window changes every frame of the capture
  const mirroring = PREVIEW && !mapping.on && !!mirrorVideo();
  if (mirroring) animating = true;
  if (previewShouldWait(now, mirroring)) animating = false;
  return { animating, mirroring };
}
// While the canvas window is open the preview is only a guide: 15 pictures a second is plenty (30 when mirroring).
// A change that arrives while it waits is drawn on its next turn.
function previewShouldWait(now, mirroring) {
  if (PREVIEW && canvasOpen() && now - lastPvDraw < (mirroring ? 33 : 66)) { if (dirty) setDirtyLater(true); setDirty(false); return true; }
  if (dirtyLater) { setDirty(true); setDirtyLater(false); }
  return false;
}


// ---- prepare the 3D scene
function prepareScene(pano, model) {
  applyNav();
  for (const layer of layerList) { const parts = layerParts.get(layer.id); if (parts && parts.kind === 'model' && parts.loaded) applyModel(layer, parts); }
  const mo = model ? modelOpts(model.d) : null;
  if (pano) {
    setSkyUniforms(skyUniforms, pano);
  } else skyUniforms.uMode.value = mo && mo.light === 'outdoor' ? 3 : 2;
  lightTheModel(pano, model, mo);
  markShadowIfChanged(model);
}

// Sets the lights, reflections, ground and shadow area for the model showing, or hides them when there is none.
function lightTheModel(pano, model, mo) {
  if (!mo) { groundShadow.visible = false; stage.visible = false; grid.visible = false; scene.environment = null; return; }
  renderer.toneMappingExposure = mo.exposure; sceneExposure.value = mo.exposure;
  setReflections(pano, mo);
  scene.environmentIntensity = mo.light === 'outdoor' ? 0.6 : 1.0;
  hemi.intensity = mo.light === 'outdoor' ? 1.1 : 0.4;
  if (mo.light === 'outdoor') sun.intensity = 3.2;
  else if (mo.light === 'pano') sun.intensity = 1.2;
  else sun.intensity = 2.0;
  const showcase = mo.mode !== 'walk';
  const focus = showcase ? model.r.pivot.position : new THREE.Vector3(EYE.x, 0, EYE.z - 4);
  sun.position.set(focus.x + 6, 12, focus.z + 8); sun.target.position.copy(focus);
  const span = showcase ? Math.max(mo.size * 1.5, 4) : 30;
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 0.5, far: 60 });
  sun.shadow.camera.updateProjectionMatrix();
  groundShadow.visible = mo.ground && showcase && sun.castShadow; stage.visible = mo.ground && showcase && !pano;
  if (showcase) { stage.scale.setScalar(mo.size * 1.6); stage.position.set(model.r.pivot.position.x, 0.002, model.r.pivot.position.z); }
  grid.visible = mo.ground && !showcase;
}

// What a shiny model reflects: the 360 layer behind it, or a plain studio.
function setReflections(pano, mo) {
  const usePano = mo.light === 'pano' && pano && !pano.r.video;
  if (usePano && panoEnvSrc !== pano.r.tex) {
    if (panoEnv) panoEnv.dispose();
    const envTexture = pano.r.tex.clone(); envTexture.colorSpace = THREE.SRGBColorSpace; envTexture.mapping = THREE.EquirectangularReflectionMapping; envTexture.needsUpdate = true;
    setPanoEnv(pmrem.fromEquirectangular(envTexture).texture); setPanoEnvSrc(pano.r.tex);
  }
  scene.environment = usePano ? panoEnv : studioEnv;
}

// The shadow is worked out again only when something that casts or shapes it has changed: the model's position
// and turn, a moving part of an animated model, the light, or the shadow settings.
function markShadowIfChanged(model) {
  if (model) scene.updateMatrixWorld();   // so the model's place this frame can be compared with the last
  const shadowNow = model && sun.castShadow ? [model.d.id, model.r.mixer ? fpsFrame : 0, ...model.r.obj.matrixWorld.elements, ...sun.position.toArray(), sun.shadow.camera.right, sun.shadow.mapSize.x].join(',') : '';
  renderer.shadowMap.needsUpdate = shadowNow !== '' && shadowNow !== shadowDrawnFor;
  shadowDrawnFor = shadowNow;
}

// Draws each screen in layer order: flat layers below the 3D content, then the 3D scene, then flat layers above it.
// ---- draw in layer order: flat layers below the 3D content, then the 3D scene, then flat layers above it
// The scissor boxes, kept between frames so none are made while drawing.
const layerArea = new THREE.Vector4(), wholeArea = new THREE.Vector4();

function drawEveryScreen(now, pano, model, overs) {
  const plan = planFrame(pano, model, overs);
  const { size } = plan;
  glassSky.visible = !!model && plan.skyShows; glassSky.position.copy(EYE); glassSky.rotation.y = skyTurn;
  renderer.setRenderTarget(null);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, size.x, size.y);
  renderer.clear();
  renderer.setScissorTest(true);
  const mappedNames = new Set();
  rigNames(settings).forEach((screenName, index) => drawOneScreen(plan, screenName, index, mappedNames));
  freeFlatPicturesExcept(mappedNames);
  renderer.setScissorTest(false);
  if (canvasCopier && canvasCopier.due(now)) canvasCopier.capture(size.x, size.y, now);
}

// What is the same for every screen this frame: which flat layers go under the 3D content and which over it.
function planFrame(pano, model, overs) {
  const vis = layerList.filter((layer) => { const parts = layerParts.get(layer.id); return layer.visible !== false && parts && parts.loaded; });
  const i3d = vis.findIndex((layer) => { const k = layerParts.get(layer.id).kind; return (k === 'pano' && !roomText(layer)) || k === 'model'; });
  const isFlat = (layer) => { const parts = layerParts.get(layer.id); return parts.kind === 'flat' && textureOf(parts); };
  const isAd = (layer) => { const parts = layerParts.get(layer.id); return !!(parts.yt && parts.yt.ad); };   // YouTube adverts always show on top
  const flatsBelow = (i3d < 0 ? vis.filter(isFlat) : vis.slice(0, i3d).filter(isFlat)).filter((layer) => !isAd(layer));
  const flatsAbove = (i3d < 0 ? [] : vis.slice(i3d + 1).filter(isFlat)).concat(i3d < 0 ? [] : vis.filter((layer) => isFlat(layer) && isAd(layer) && vis.indexOf(layer) < i3d));
  const skyShows = !!pano || flatsBelow.length === 0;   // behind a 3D model: the 360 layer, or a plain sky when nothing else is behind it
  const empty = !layerList.some((layer) => layer.visible !== false);
  return { pano, model, overs, flatsBelow, flatsAbove, skyShows, empty, size: renderer.getSize(new THREE.Vector2()) };
}

// One screen. A mapped screen is drawn into its own flat picture, and that picture is bent onto the canvas at the end.
// Any other screen is drawn straight onto its area of the canvas. "box" is where this screen is being drawn.
function drawOneScreen(plan, screenName, index, mappedNames) {
  const region = regions[screenName];
  if (!region) return;
  const glY = plan.size.y - (region.y + region.h);
  const pins = !PREVIEW && pinsOf(settings, screenName);
  const picture = pins ? flatPictureFor(screenName, region.w, region.h, pins, bowsOf(settings, screenName)) : null;
  const box = picture ? { x: 0, y: 0, w: region.w, h: region.h } : region, boxHeight = picture ? region.h : plan.size.y;
  if (picture) { mappedNames.add(screenName); renderer.setRenderTarget(picture.target); }
  else { renderer.setViewport(region.x, glY, region.w, region.h); renderer.setScissor(region.x, glY, region.w, region.h); }
  wholeArea.set(box.x, boxHeight - (box.y + box.h), box.w, box.h);
  renderer.clear();
  drawScreenContent(plan, { screenName, index, corners: cornersOf(screenName), box, boxHeight });
  if (fade < 0.999) { dimMat.opacity = 1 - fade; dimQuad.render(renderer); }   // dip to black for cue changes
  if (!picture) return;
  renderer.setRenderTarget(null);
  renderer.setViewport(region.x, glY, region.w, region.h); renderer.setScissor(region.x, glY, region.w, region.h);
  warpMat.uniforms.uPicture.value = picture.target.texture;
  renderer.render(picture.mesh, warpCamera);
}

// Everything on one screen, back to front. "target" says which screen and where on the canvas it is being drawn.
function drawScreenContent(plan, target) {
  const { screenName, index, corners, box } = target;
  if (PREVIEW && !mapping.on && mirrorVideo() && drawMirror(screenName)) { cutToShape(target); return; }
  if (testOn || plan.empty) {
    setSurfaceUniforms(baseMat.uniforms, screenName, index, corners);
    baseMat.uniforms.uMode.value = testOn ? 4 : 0; baseMat.uniforms.uEye.value.copy(EYE);
    baseMat.uniforms.uFade.value = 1; baseMat.uniforms.uTime.value = 0;
    baseQuad.render(renderer);
    cutToShape(target);
    return;
  }
  plan.flatsBelow.forEach((layer) => drawFlatLayer(layer, target));
  if (!plan.model) {
    if (plan.pano) drawSky(target);
    plan.overs.forEach((over) => drawOver(over, target));
  } else {
    if (plan.skyShows) drawSky(target);
    if (curvedSurface(screenName)) drawSceneCurved(screenName, index, box, corners);
    else drawSceneFlat(screenName, box, corners);
    renderer.shadowMap.needsUpdate = false;
    plan.overs.filter((over) => roomText(over.d)).forEach((over) => drawOver(over, target));
  }
  plan.flatsAbove.forEach((layer) => drawFlatLayer(layer, target));
  cutToShape(target);
}

// A curved screen, or a floor cut by a curved wall, has the part outside its shape blacked out.
function cutToShape({ screenName, index, corners }) {
  if (curvedSurface(screenName) || rigOf(settings).geo[screenName].cut) { setSurfaceUniforms(cutMat.uniforms, screenName, index, corners); cutQuad.render(renderer); }
}

// A flat layer is drawn only on the screens it touches, and only the part of each screen its box covers.
// A glow spreads past the box, so a glowing layer keeps the whole screen.
function drawFlatLayer(layer, { screenName, index, corners, box, boxHeight }) {
  const parts = layerParts.get(layer.id);
  const rect = parts.yt && parts.yt.ad ? presets(settings).main.rect : layer.rect || [0, 0, 1, 1];
  const area = layer.glow ? [box.x, box.y, box.w, box.h] : layerAreaOn(screenName, box, rect);
  if (!area) return;
  const uniforms = flatMat.uniforms;
  setSurfaceUniforms(uniforms, screenName, index, corners);
  const crop = cropOf(layer);
  uniforms.uTex.value = textureOf(parts); uniforms.uAspect.value = (parts.aspect || 16 / 9) * (1 - crop[0] - crop[2]) / Math.max(0.05, 1 - crop[1] - crop[3]);
  uniforms.uCrop.value.fromArray(crop); uniforms.uAdj.value.fromArray(adjustmentsOf(layer));
  setKeyUniforms(uniforms, layer.key);
  uniforms.uRect.value.fromArray(rect);
  uniforms.uFit.value = { fit: 0, fill: 1, stretch: 2 }[layer.fit] || 0;
  uniforms.uGlow.value = layer.glow ? 1 : 0; uniforms.uOpacity.value = (layer.opacity ?? 1); uniforms.uSwap.value = parts.swap ? 1 : 0;
  const blend = blendOf(layer);
  if (blend !== 'normal') setBlend(flatMat, blend);
  renderer.state.setScissorTest(true);
  renderer.state.scissor(layerArea.set(area[0], boxHeight - (area[1] + area[3]), area[2], area[3]));
  flatQuad.render(renderer);
  renderer.state.scissor(wholeArea);
  if (blend !== 'normal') setBlend(flatMat, 'normal');
}

// The colour a layer treats as see-through, and how wide a band round that colour goes with it.
function setKeyUniforms(uniforms, layerKey) {
  const key = layerKey || {};
  uniforms.uKey.value.set(...hexRgb(key.color), key.on ? 1 : 0); uniforms.uKeyT.value.set((key.sim ?? 12) / 100, (key.smooth ?? 8) / 100);
}

function drawSky({ screenName, index, corners }) {
  const uniforms = skyDirectMat.uniforms;
  setSurfaceUniforms(uniforms, screenName, index, corners); uniforms.uEye.value.copy(EYE); uniforms.uTurn.value = skyTurn;
  skyDirectQuad.render(renderer);
}

// A 360 layer drawn over what is already there.
function drawOver(over, { screenName, index, corners }) {
  const uniforms = skyOverMat.uniforms;
  setSkyUniforms(uniforms, over); setSurfaceUniforms(uniforms, screenName, index, corners); uniforms.uEye.value.copy(EYE);
  setKeyUniforms(uniforms, over.d.key);
  uniforms.uAlpha.value = over.d.opacity ?? 1;
  setBlend(skyOverMat, blendOf(over.d));
  skyOverQuad.render(renderer);
}
function tick(dt) {
  sendSync(dt);
  takePerfSample();
  sendCanvasCopy();
  fpsAcc += dt;
  if (fpsAcc >= 1) { setFpsNow(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  statusAcc += dt;
  if (statusAcc > 0.25) {
    statusAcc = 0;
    if (MASTER) postStatus();
    if (PREVIEW && ++beat % 2 === 0) sendPreviewStatus();
  }
}
// While the canvas is closed the preview plays everything, so it also reports playback.
function sendPreviewStatus() {
  const layers = {};
  for (const layer of layerList) {
    const parts = layerParts.get(layer.id); if (!parts) continue;
    const v = parts.video;
    layers[layer.id] = { loaded: parts.loaded, error: parts.error, kind: parts.kind, aspect: parts.aspect, direct: !!parts.direct, size: parts.size0 ? parts.size0.toArray().map((x) => +x.toFixed(3)) : null, anim: !!parts.mixer,
      playing: v ? !v.paused : false, time: v ? v.currentTime : 0, duration: ytDuration(parts) || (v && isFinite(v.duration) ? v.duration : 0), muted: v ? v.muted : false,
      ad: !!(parts.yt && parts.yt.ad), title: parts.yt ? parts.yt.title : undefined, proj: parts.yt ? parts.yt.proj : undefined, vsize: v ? [v.videoWidth, v.videoHeight] : null,
      slide: parts.slides ? parts.slides.index : null, slides: parts.slides ? parts.slides.files.length : null };
  }
  channel.postMessage({ t: 'pstatus', layers });
}


export function resize() { computeLayout(); placeFrames(); overlayKey = ''; setDirty(true); }
addEventListener('resize', resize);

(async () => {
  try { const response = await fetch('/api/config', { cache: 'no-store' }); setConfig(await response.json()); } catch (error) { /* defaults */ }
  if (!MASTER) {   // start from the canvas saved by the control panel, then follow live updates
    try { const response = await fetch('/api/config', { cache: 'no-store' }); const reply = await response.json(); if (reply.canvas && Array.isArray(reply.canvas.layers)) setLayers(reply.canvas.layers); } catch (error) { /* ignore */ }
  }
  resize();
  setFade(MASTER ? 0 : 1);
  if (MASTER) fadeTo(1, 600, cueGen);   // the canvas fades in when it opens
  requestAnimationFrame(frame);
  channel.postMessage({ t: 'hello', from: MASTER ? 'output' : ROLE });
  if (MASTER) postStatus();
  // a hidden canvas window stops drawing, but keeps saying it is there, so the preview does not start a second copy
  if (MASTER) setInterval(() => { if (performance.now() - statusAt > 900) postStatus(); }, 1000);
  if (LEAD) addEventListener('pagehide', () => channel.postMessage({ t: 'canvasBye' }));
  if (MASTER) setTimeout(() => hintOnce('open', 'Esc hides the canvas. Ctrl+Alt+C shows it again'), 2500);
})();

window.__visThumbs = (id, tw = 128, th = 64, bw = 0, bh = 0, only = null) => { const parts = layerParts.get(id); if (!(parts && parts.vis && parts.vis.graph)) return null; const x = parts.vis.graph.thumbs(renderer, tw, th, bw, bh, only); return { thumbs: x.thumbs, chops: x.chops, big: x.big, errors: parts.vis.graph.errors }; };
// the mouse over the canvas, for Mouse In CHOPs
addEventListener('pointermove', (event) => setVisualMouse(event.clientX / innerWidth, 1 - event.clientY / innerHeight), { passive: true });
window.__out = {

  get state() {
    return { role: ROLE, test: testOn, fade, fps: fpsNow, cfg: settings, regions, render: renderer.getSize(new THREE.Vector2()).toArray(),
      nav: { pos: nav.pos.toArray(), yaw: nav.yaw, owner: nav.owner },
      layers: layerList.map((layer) => { const parts = layerParts.get(layer.id) || {}; return { id: layer.id, type: layer.type, kind: parts.kind, loaded: !!parts.loaded, error: parts.error, spin: parts.spin, slide: parts.slides ? parts.slides.index : null, stream: !!(parts.video && parts.video.srcObject), web: parts.web ? [parts.web.w, parts.web.h] : undefined, rect: layer.rect, yaw: layer.yaw, muted: parts.video ? parts.video.muted : null, time: parts.video ? parts.video.currentTime : null, paused: parts.video ? parts.video.paused : null }; }) };
  },
  get frames() { return fpsN; },
  probe(cu, cv) { return { master: MASTER, preview: PREVIEW, at: clientOfCanvas(cu, cv), visible: visible.map((v) => v.name) }; },
};

// other parts change these through here
export function setOverlayKey(value) { overlayKey = value; return value; }
