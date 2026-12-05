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
export function setSurfaceUniforms(u, n, i, c) {
  if (u.uPa) { u.uPa.value.fromArray(c.pa); u.uPb.value.fromArray(c.pb); u.uPc.value.fromArray(c.pc); }
  u.uSurf.value = i;
  const rg = rigOf(settings), g = rg.geo[n];
  u.uShape.value = g.shape === 'cyl' ? 1 : 0;
  if (g.shape === 'cyl') { const k = g.cyl; u.uCyl.value.set(k.cx, k.cz, k.R, k.a0); u.uCyl2.value.set(k.a1, k.y0, k.h); }
  else { u.uO.value.fromArray(g.O); u.uU.value.fromArray(g.U); u.uV.value.fromArray(g.V); }
  u.uCR.value.fromArray(g.canvas); u.uCM.value.set(rg.W, rg.T); u.uTop.value = rg.top;
  u.uCut.value.set(g.cut ? 1 : 0, g.cut ? g.cut.cx : 0, g.cut ? g.cut.cz : 0, g.cut ? g.cut.R : 0);
  const sc = PREVIEW ? NOROT() : settings;
  const ax = screenCoordAxes(sc, n);
  u.uSTA.value.fromArray(ax.A); u.uSTB.value.fromArray(ax.B); u.uSTC.value.fromArray(ax.C);
}
function frame(now) {
  // the app can move the window after it opens (or after the displays change) without resizing it: place the surfaces again
  if (ROLE === 'span' && layoutAt && (window.screenX !== layoutAt[0] || window.screenY !== layoutAt[1])) resize();
  requestAnimationFrame(frame);
  if (perfSampler) perfSampler.tick(now);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;

  // ---- what is showing
  let pano = null, model = null, videoPlaying = false, visNew = false;
  const panos = [];
  for (const d of layerList) {
    const r = layerParts.get(d.id);
    if (!r || d.visible === false || !r.loaded) continue;
    if (r.vis && !testOn) {
      const [w, h] = visualSize(d);
      const o = d.visual || {}, room = o.fill !== 'box';
      if (r.vis.update(renderer, o, w, h, now, visualFps(), room ? panoBand(d) : null, (o.graph && o.graph.nodes && o.graph.nodes.some((n) => n.type === 'audioin' || (n.params && n.params.sound > 0))) ? soundLevel() : 0)) {
        r.tex = r.vis.tex(); r.aspect = w / h; visNew = true;
        const err = r.vis.error ? 'Custom code: ' + r.vis.error : '';
        if (err !== (r.visErr || '')) { r.visErr = err; r.error = err; if (MASTER) postStatus(); }
      }
    }
    if (r.kind === 'pano' && textureOf(r)) { panos.push({ d, r }); pano = { d, r }; }
    if (r.kind === 'model') model = { d, r };
    if (r.video && !r.video.paused) { videoPlaying = true; hookVideo(r.video); }
  }
  for (const d of layerList) { const r = layerParts.get(d.id); if (r && r.page && r.page.cull) updateCull(d, r, !!pano && pano.r === r && !testOn); }
  // see-through 360 layers on top are drawn over the first solid one below them
  let overs = [];
  if (panos.length > 1) {
    let b = panos.length - 1;
    while (b > 0 && seeThrough(panos[b].d)) b--;
    overs = panos.slice(b + 1); pano = panos[b];
  } else if (panos.length === 1 && seeThrough(panos[0].d)) { overs = panos.slice(); pano = null; }
  if (pano && roomText(pano.d)) { overs.unshift(pano); pano = null; }   // text in the room never acts as the backdrop
  const vol = activeVolume();
  const volumeShowing = vol && !testOn;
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
  // while the canvas window is open the preview is only a guide: 15 pictures a second is plenty (30 when mirroring)
  if (PREVIEW && canvasOpen() && now - lastPvDraw < (mirroring ? 33 : 66)) { animating = false; if (dirty) setDirtyLater(true); setDirty(false); }
  else if (dirtyLater) { setDirty(true); setDirtyLater(false); }

  // ---- a volume page: the canvas window shows the build's frame, the preview (playing it itself) a live feed of it
  const showFeed = volumeShowing && !mirroring && PREVIEW && volumeFeedFor(rigNames(settings));
  if (!showFeed) feedVideos.forEach((v) => { v.style.display = 'none'; });
  if (MASTER) { $('stage').style.visibility = volumeShowing ? 'hidden' : 'visible'; $('world').style.visibility = volumeShowing ? 'visible' : 'hidden'; }
  else $('stage').style.visibility = showFeed ? 'hidden' : 'visible';

  const okey = [testOn, layerList.some((d) => d.visible !== false), innerWidth, innerHeight, settingsVersion, mapping.on, mapping.tool, (mapping.focus || []).join('+'), mapping.key, mapping.wizard].join('|');
  if (okey !== overlayKey) { overlayKey = okey; drawOverlay(); }

  if ((volumeShowing && !mirroring) || (!animating && !dirty)) { tick(dt); return; }
  setDirty(false); setVideoFresh(false); setLastVideoDraw(now); setLastPvDraw(now);
  if (perfSampler) perfSampler.drawStart();

  // ---- prepare the 3D scene
  applyNav();
  for (const d of layerList) { const r = layerParts.get(d.id); if (r && r.kind === 'model' && r.loaded) applyModel(d, r); }
  const mo = model ? modelOpts(model.d) : null;
  if (pano) {
    setSkyUniforms(skyUniforms, pano);
  } else skyUniforms.uMode.value = mo && mo.light === 'outdoor' ? 3 : 2;
  if (mo) {
    renderer.toneMappingExposure = mo.exposure; sceneExposure.value = mo.exposure;
    const usePano = mo.light === 'pano' && pano && !pano.r.video;
    if (usePano && panoEnvSrc !== pano.r.tex) {
      if (panoEnv) panoEnv.dispose();
      const t = pano.r.tex.clone(); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; t.needsUpdate = true;
      setPanoEnv(pmrem.fromEquirectangular(t).texture); setPanoEnvSrc(pano.r.tex);
    }
    scene.environment = usePano ? panoEnv : studioEnv;
    scene.environmentIntensity = mo.light === 'outdoor' ? 0.6 : 1.0;
    hemi.intensity = mo.light === 'outdoor' ? 1.1 : 0.4;
    sun.intensity = mo.light === 'outdoor' ? 3.2 : mo.light === 'pano' ? 1.2 : 2.0;
    const showcase = mo.mode !== 'walk';
    const focus = showcase ? model.r.pivot.position : new THREE.Vector3(EYE.x, 0, EYE.z - 4);
    sun.position.set(focus.x + 6, 12, focus.z + 8); sun.target.position.copy(focus);
    const span = showcase ? Math.max(mo.size * 1.5, 4) : 30;
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 0.5, far: 60 });
    sun.shadow.camera.updateProjectionMatrix();
    groundShadow.visible = mo.ground && showcase && sun.castShadow; stage.visible = mo.ground && showcase && !pano;
    if (showcase) { stage.scale.setScalar(mo.size * 1.6); stage.position.set(model.r.pivot.position.x, 0.002, model.r.pivot.position.z); }
    grid.visible = mo.ground && !showcase;
  } else { groundShadow.visible = false; stage.visible = false; grid.visible = false; scene.environment = null; }
  // The shadow is worked out again only when something that casts or shapes it has changed: the model's position
  // and turn, a moving part of an animated model, the light, or the shadow settings.
  if (model) scene.updateMatrixWorld();   // so the model's place this frame can be compared with the last
  const shadowNow = model && sun.castShadow ? [model.d.id, model.r.mixer ? fpsFrame : 0, ...model.r.obj.matrixWorld.elements, ...sun.position.toArray(), sun.shadow.camera.right, sun.shadow.mapSize.x].join(',') : '';
  renderer.shadowMap.needsUpdate = shadowNow !== '' && shadowNow !== shadowDrawnFor;
  shadowDrawnFor = shadowNow;
  if (!model && sceneTargets.size) freeSceneTargets();

  // ---- draw in layer order: flat layers below the 3D content, then the 3D scene, then flat layers above it
  const vis = layerList.filter((d) => { const r = layerParts.get(d.id); return d.visible !== false && r && r.loaded; });
  const i3d = vis.findIndex((d) => { const k = layerParts.get(d.id).kind; return (k === 'pano' && !roomText(d)) || k === 'model'; });
  const isFlat = (d) => { const r = layerParts.get(d.id); return r.kind === 'flat' && textureOf(r); };
  const isAd = (d) => { const r = layerParts.get(d.id); return !!(r.yt && r.yt.ad); };   // YouTube adverts always show on top
  const flatsBelow = (i3d < 0 ? vis.filter(isFlat) : vis.slice(0, i3d).filter(isFlat)).filter((d) => !isAd(d));
  const flatsAbove = (i3d < 0 ? [] : vis.slice(i3d + 1).filter(isFlat)).concat(i3d < 0 ? [] : vis.filter((d) => isFlat(d) && isAd(d) && vis.indexOf(d) < i3d));
  const skyShows = !!pano || flatsBelow.length === 0;   // behind a 3D model: the 360 layer, or a plain sky when nothing else is behind it
  glassSky.visible = !!model && skyShows; glassSky.position.copy(EYE); glassSky.rotation.y = skyTurn;
  const empty = !layerList.some((d) => d.visible !== false);
  const size = renderer.getSize(new THREE.Vector2());
  renderer.setRenderTarget(null);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, size.x, size.y);
  renderer.clear();
  renderer.setScissorTest(true);
  const mappedNames = new Set(), layerArea = new THREE.Vector4(), wholeArea = new THREE.Vector4();
  rigNames(settings).forEach((n, i) => {
    const r = regions[n];
    if (!r) return;
    const c = cornersOf(n);
    const glY = size.y - (r.y + r.h);
    // A mapped screen is drawn into its own flat picture, and that picture is bent onto the canvas at the end.
    // Any other screen is drawn straight onto its area of the canvas. "box" is where this screen is being drawn.
    const pins = !PREVIEW && pinsOf(settings, n);
    const picture = pins ? flatPictureFor(n, r.w, r.h, pins, bowsOf(settings, n)) : null;
    const box = picture ? { x: 0, y: 0, w: r.w, h: r.h } : r, boxHeight = picture ? r.h : size.y;
    if (picture) { mappedNames.add(n); renderer.setRenderTarget(picture.target); }
    else { renderer.setViewport(r.x, glY, r.w, r.h); renderer.setScissor(r.x, glY, r.w, r.h); }
    wholeArea.set(box.x, boxHeight - (box.y + box.h), box.w, box.h);
    renderer.clear();
    const drawScreen = () => {
    const cutIt = () => { if (curvedSurface(n) || rigOf(settings).geo[n].cut) { setSurfaceUniforms(cutMat.uniforms, n, i, c); cutQuad.render(renderer); } };
    if (PREVIEW && !mapping.on && mirrorVideo() && drawMirror(n)) { cutIt(); return; }
    if (testOn || empty) {
      setSurfaceUniforms(baseMat.uniforms, n, i, c);
      baseMat.uniforms.uMode.value = testOn ? 4 : 0; baseMat.uniforms.uEye.value.copy(EYE);
      baseMat.uniforms.uFade.value = 1; baseMat.uniforms.uTime.value = 0;
      baseQuad.render(renderer);
      cutIt();
      return;
    }
    const drawFlat = (d) => {
      const lr = layerParts.get(d.id);
      // only on the screens it touches, and only the part of each screen its box covers. A glow spreads past the
      // box, so a glowing layer keeps the whole screen.
      const fr = lr.yt && lr.yt.ad ? presets(settings).main.rect : d.rect || [0, 0, 1, 1];
      const area = d.glow ? [box.x, box.y, box.w, box.h] : layerAreaOn(n, box, fr);
      if (!area) return;
      const u = flatMat.uniforms;
      setSurfaceUniforms(u, n, i, c);
      const cr = cropOf(d);
      u.uTex.value = textureOf(lr); u.uAspect.value = (lr.aspect || 16 / 9) * (1 - cr[0] - cr[2]) / Math.max(0.05, 1 - cr[1] - cr[3]);
      u.uCrop.value.fromArray(cr); u.uAdj.value.fromArray(adjustmentsOf(d));
      const ky = d.key || {};
      u.uKey.value.set(...hexRgb(ky.color), ky.on ? 1 : 0); u.uKeyT.value.set((ky.sim ?? 12) / 100, (ky.smooth ?? 8) / 100);
      u.uRect.value.fromArray(fr);
      u.uFit.value = { fit: 0, fill: 1, stretch: 2 }[d.fit] || 0;
      u.uGlow.value = d.glow ? 1 : 0; u.uOpacity.value = (d.opacity ?? 1); u.uSwap.value = lr.swap ? 1 : 0;
      const bl = blendOf(d);
      if (bl !== 'normal') setBlend(flatMat, bl);
      renderer.state.setScissorTest(true);
      renderer.state.scissor(layerArea.set(area[0], boxHeight - (area[1] + area[3]), area[2], area[3]));
      flatQuad.render(renderer);
      renderer.state.scissor(wholeArea);
      if (bl !== 'normal') setBlend(flatMat, 'normal');
    };
    flatsBelow.forEach(drawFlat);
    const drawSky = () => { const u = skyDirectMat.uniforms; setSurfaceUniforms(u, n, i, c); u.uEye.value.copy(EYE); u.uTurn.value = skyTurn; skyDirectQuad.render(renderer); };
    const drawOver = (o) => {
        const u = skyOverMat.uniforms;
        setSkyUniforms(u, o); setSurfaceUniforms(u, n, i, c); u.uEye.value.copy(EYE);
        const ky = o.d.key || {};
        u.uKey.value.set(...hexRgb(ky.color), ky.on ? 1 : 0); u.uKeyT.value.set((ky.sim ?? 12) / 100, (ky.smooth ?? 8) / 100);
        u.uAlpha.value = o.d.opacity ?? 1;
        setBlend(skyOverMat, blendOf(o.d));
        skyOverQuad.render(renderer);
    };
    if (!model) {
      if (pano) drawSky();
      overs.forEach(drawOver);
    } else {
      if (skyShows) drawSky();
      if (curvedSurface(n)) drawSceneCurved(n, i, box, c);
      else drawSceneFlat(n, box, c);
      renderer.shadowMap.needsUpdate = false;
      overs.filter((o) => roomText(o.d)).forEach(drawOver);
    }
    flatsAbove.forEach(drawFlat);
    cutIt();
    };
    drawScreen();
    if (fade < 0.999) { dimMat.opacity = 1 - fade; dimQuad.render(renderer); }   // dip to black for cue changes
    if (!picture) return;
    renderer.setRenderTarget(null);
    renderer.setViewport(r.x, glY, r.w, r.h); renderer.setScissor(r.x, glY, r.w, r.h);
    warpMat.uniforms.uPicture.value = picture.target.texture;
    renderer.render(picture.mesh, warpCamera);
  });
  freeFlatPicturesExcept(mappedNames);
  renderer.setScissorTest(false);
  if (canvasCopier && canvasCopier.due(now)) canvasCopier.capture(size.x, size.y, now);
  if (perfSampler) perfSampler.drawEnd();
  fpsN++; fpsFrame++;
  tick(dt);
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
    if (PREVIEW && ++beat % 2 === 0) {
      const layers = {};
      // while the canvas is closed the preview plays everything, so it also reports playback
      for (const d of layerList) {
        const r = layerParts.get(d.id); if (!r) continue;
        const v = r.video;
        layers[d.id] = { loaded: r.loaded, error: r.error, kind: r.kind, aspect: r.aspect, direct: !!r.direct, size: r.size0 ? r.size0.toArray().map((x) => +x.toFixed(3)) : null, anim: !!r.mixer,
          playing: v ? !v.paused : false, time: v ? v.currentTime : 0, duration: ytDuration(r) || (v && isFinite(v.duration) ? v.duration : 0), muted: v ? v.muted : false,
          ad: !!(r.yt && r.yt.ad), title: r.yt ? r.yt.title : undefined, proj: r.yt ? r.yt.proj : undefined, vsize: v ? [v.videoWidth, v.videoHeight] : null,
          slide: r.slides ? r.slides.index : null, slides: r.slides ? r.slides.files.length : null };
      }
      channel.postMessage({ t: 'pstatus', layers });
    }
  }
}

export function resize() { computeLayout(); placeFrames(); overlayKey = ''; setDirty(true); }
addEventListener('resize', resize);

(async () => {
  try { const r = await fetch('/api/config', { cache: 'no-store' }); setConfig(await r.json()); } catch (e) { /* defaults */ }
  if (!MASTER) {   // start from the canvas saved by the control panel, then follow live updates
    try { const r = await fetch('/api/config', { cache: 'no-store' }); const c = await r.json(); if (c.canvas && Array.isArray(c.canvas.layers)) setLayers(c.canvas.layers); } catch (e) { /* ignore */ }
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

window.__visThumbs = (id, tw = 128, th = 64, bw = 0, bh = 0, only = null) => { const r = layerParts.get(id); if (!(r && r.vis && r.vis.graph)) return null; const x = r.vis.graph.thumbs(renderer, tw, th, bw, bh, only); return { thumbs: x.thumbs, chops: x.chops, big: x.big, errors: r.vis.graph.errors }; };
// the mouse over the canvas, for Mouse In CHOPs
addEventListener('pointermove', (e) => setVisualMouse(e.clientX / innerWidth, 1 - e.clientY / innerHeight), { passive: true });
window.__out = {

  get state() {
    return { role: ROLE, test: testOn, fade, fps: fpsNow, cfg: settings, regions, render: renderer.getSize(new THREE.Vector2()).toArray(),
      nav: { pos: nav.pos.toArray(), yaw: nav.yaw, owner: nav.owner },
      layers: layerList.map((d) => { const r = layerParts.get(d.id) || {}; return { id: d.id, type: d.type, kind: r.kind, loaded: !!r.loaded, error: r.error, spin: r.spin, slide: r.slides ? r.slides.index : null, stream: !!(r.video && r.video.srcObject), web: r.web ? [r.web.w, r.web.h] : undefined, rect: d.rect, yaw: d.yaw, muted: r.video ? r.video.muted : null, time: r.video ? r.video.currentTime : null, paused: r.video ? r.video.paused : null }; }) };
  },
  get frames() { return fpsN; },
  probe(cu, cv) { return { master: MASTER, preview: PREVIEW, at: clientOfCanvas(cu, cv), visible: visible.map((v) => v.name) }; },
};

// other parts change these through here
export function setOverlayKey(value) { overlayKey = value; return value; }
