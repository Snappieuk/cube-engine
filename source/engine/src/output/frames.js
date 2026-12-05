// Pages in frames: web pages and volume pages.
import { buildParams, contentUrl, rigOf } from '../shared.js';
import { $, MASTER, ROLE, settings } from './state.js';
import { BL } from './surfaces.js';
import { layerList, layerParts, testOn } from './layerbasics.js';
import { directBox } from './directpages.js';
import { arranging } from './pointer.js';

let buildStream = null, feedId = 1, lastSource = null;
export function volumeSrc(layer) { const base = layer.url || contentUrl(layer.src); return base + (base.includes('?') ? '&' : '?') + buildParams(settings, BL, ROLE === 'span' ? devicePixelRatio : 1); }
export function makeFrame(src, kind) {
  const element = document.createElement('iframe');
  element.src = src;
  element.allow = 'autoplay; fullscreen; clipboard-read; clipboard-write; gamepad';
  element.className = kind === 'volume' ? 'frame volume' : 'frame web';
  element.style.opacity = '0';
  (kind === 'volume' ? $('world') : $('frames')).appendChild(element);
  element.addEventListener('load', () => { element.style.opacity = '1'; if (kind === 'volume') buildStream = null; });
  return element;
}
export function activeVolume() { for (let i = layerList.length - 1; i >= 0; i--) if (layerList[i].type === 'volume' && layerList[i].visible !== false) return layerList[i]; return null; }
export function placeFrames() {
  const vol = activeVolume();
  layerList.forEach((layer, i) => {
    const parts = layerParts.get(layer.id);
    if (!parts || !parts.iframe) return;
    if (parts.direct) { placeDirect(layer, parts, i); return; }
    // a volume page: one frame covering every surface, shown in the canvas window (the preview shows a feed of it)
    if (layer.type === 'volume' && MASTER) {
      parts.iframe.style.zIndex = String(2 + i);
      Object.assign(parts.iframe.style, { left: '0px', top: '0px', width: BL.Wc + 'px', height: BL.Hc + 'px', display: vol && vol.id === layer.id && !testOn ? 'block' : 'none' });
    }
  });
}
function placeDirect(layer, parts, i) {
  const b = directBox(layer);
  Object.assign(parts.iframe.style, b ? { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px', transform: 'none' } : {});
  parts.iframe.style.zIndex = String(4 + i);   // above the canvas picture and its overlay
  parts.iframe.style.pointerEvents = arranging() ? 'none' : 'auto';
  parts.iframe.style.display = !b || layer.visible === false || testOn ? 'none' : 'block';
}
function buildCanvas() {
  const vol = activeVolume();
  const parts = vol && layerParts.get(vol.id);
  if (!parts || !parts.iframe) return null;
  let doc; try { doc = parts.iframe.contentDocument; } catch (error) { return null; }
  if (!doc) return null;
  const marked = doc.querySelector('canvas[data-volume-output], canvas[data-cube-output]');
  if (marked) return marked;
  let best = null, area = 0;
  for (const pageCanvas of doc.querySelectorAll('canvas')) {
    let gl = null; try { gl = pageCanvas.getContext('webgl2') || pageCanvas.getContext('webgl'); } catch (error) { gl = null; }
    if (gl && pageCanvas.width * pageCanvas.height > area) { area = pageCanvas.width * pageCanvas.height; best = pageCanvas; }
  }
  return best;
}
// the preview's view of a volume page it runs itself: a live feed of the build's canvas, cut into its surfaces
function getFeed() {
  const bc = testOn ? null : buildCanvas();
  if (!bc) return { id: 'none', stream: null };
  if (!buildStream || buildStream._canvas !== bc) { buildStream = bc.captureStream(); buildStream._canvas = bc; }
  if (buildStream !== lastSource) { lastSource = buildStream; feedId++; }
  return { id: feedId + ':' + JSON.stringify([BL.Wc, BL.Hc, BL.regions]), stream: buildStream, Wc: BL.Wc, Hc: BL.Hc, regions: BL.regions };
}
// a click or drag into an embedded page, at a point in its own coordinates
export function framePointer(frame, event) {
  let doc; try { doc = frame.contentDocument; } catch (error) { return; }
  if (!doc) return;
  const target = doc.elementFromPoint(event.x, event.y) || doc.body;
  const win = frame.contentWindow;
  const base = { bubbles: true, cancelable: true, composed: true, clientX: event.x, clientY: event.y, screenX: event.x, screenY: event.y, button: 0, buttons: event.buttons || 0, view: win };
  const PointerEventOf = win.PointerEvent || PointerEvent, MouseEventOf = win.MouseEvent || MouseEvent;
  const pe = (type) => new PointerEventOf(type, { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true });
  if (event.type === 'down') { target.dispatchEvent(pe('pointerdown')); target.dispatchEvent(new MouseEventOf('mousedown', base)); }
  else if (event.type === 'move') { target.dispatchEvent(pe('pointermove')); target.dispatchEvent(new MouseEventOf('mousemove', base)); }
  else if (event.type === 'up') { target.dispatchEvent(pe('pointerup')); target.dispatchEvent(new MouseEventOf('mouseup', base)); target.dispatchEvent(new MouseEventOf('click', base)); }
  else if (event.type === 'wheel') target.dispatchEvent(new (win.WheelEvent || WheelEvent)('wheel', { ...base, deltaY: event.deltaY || 0 }));
}

export const feedVideos = [];
export function volumeFeedFor(names) {
  const feed = getFeed();
  if (!feed.stream) { feedVideos.forEach((v) => { v.style.display = 'none'; }); return false; }
  names.forEach((screenName, i) => {
    let v = feedVideos[i];
    if (!v) { v = document.createElement('video'); v.muted = true; v.autoplay = true; v.playsInline = true; v.className = 'feed'; $('feeds').appendChild(v); feedVideos[i] = v; }
    if (v.srcObject !== feed.stream) { v.srcObject = feed.stream; v.play().catch(() => {}); }
    const src = feed.regions[screenName];
    const geometry = rigOf(settings).geo[screenName].canvas, dst = { x: geometry[0] * innerWidth, y: geometry[1] * innerHeight, w: geometry[2] * innerWidth, h: geometry[3] * innerHeight };
    const sx = dst.w / src.w, sy = dst.h / src.h;
    Object.assign(v.style, { display: 'block', width: feed.Wc * sx + 'px', height: feed.Hc * sy + 'px', left: dst.x - src.x * sx + 'px', top: dst.y - src.y * sy + 'px',
      clipPath: `inset(${src.y * sy}px ${(feed.Wc - src.x - src.w) * sx}px ${(feed.Hc - src.y - src.h) * sy}px ${src.x * sx}px)` });
  });
  return true;
}
