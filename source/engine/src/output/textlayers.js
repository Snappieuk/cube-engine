// Text and colour layers, drawn here.
import { clamp } from '../maths.js';
import * as THREE from 'three';
import { canvasDims } from '../shared.js';
import { settings } from './state.js';
import { roomText } from './scene.js';
import { setDirty } from './layerbasics.js';

// drawn into a picture that is sized to the layer's box on the canvas, so the text keeps its shape
export const generatedKey = (layer) => JSON.stringify([layer.type, layer.text, layer.colour, layer.place, layer.rect && layer.type === 'text' && !roomText(layer) ? layer.rect.map((x) => +x.toFixed(3)) : null]);
export function drawGenerated(layer, parts) {
  parts.genKey = generatedKey(layer);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (layer.type === 'colour') {
    const o = layer.colour || {};
    canvas.width = 512; canvas.height = 512;
    if (o.mode === 'gradient') {
      const a = ((o.angle ?? 90) - 90) * Math.PI / 180, R = 362;
      const gr = context.createLinearGradient(256 - Math.cos(a) * R, 256 - Math.sin(a) * R, 256 + Math.cos(a) * R, 256 + Math.sin(a) * R);
      gr.addColorStop(0, o.c1 || '#1a2a44'); gr.addColorStop(1, o.c2 || '#000000');
      context.fillStyle = gr;
    } else context.fillStyle = o.c1 || '#1a2a44';
    context.fillRect(0, 0, 512, 512);
    parts.aspect = 1;
  } else {
    const o = layer.text || {};
    const lines = String(o.value ?? 'Text').split('\n');
    const weight = o.bold === false ? 400 : 600;
    const font = (px) => `${weight} ${px}px "Segoe UI", system-ui, sans-serif`;
    const room = roomText(layer);
    let aspect;
    if (room) {
      // in the room the picture takes the shape of the words, and its size is set by the angle it covers
      context.font = font(100);
      const wide = Math.max(1, ...lines.map((ln) => context.measureText(ln).width));
      aspect = clamp((wide + 40 + (o.panel ? 60 : 0)) / (lines.length * 120 + 40), 0.1, 20);
    } else {
      const { W, T } = canvasDims(settings);
      const rect = layer.rect || [0, 0.4, 1, 0.2];
      aspect = clamp((rect[2] * W) / Math.max(1e-3, rect[3] * T), 0.1, 20);
    }
    canvas.width = Math.round(aspect >= 1 ? 2560 : 2560 * aspect); canvas.height = Math.round(aspect >= 1 ? 2560 / aspect : 2560);
    if (o.panel) { context.fillStyle = 'rgba(16,16,16,0.82)'; context.fillRect(0, 0, canvas.width, canvas.height); context.fillStyle = o.accent || '#4d7fa8'; context.fillRect(0, 0, Math.max(6, canvas.width * 0.004), canvas.height); }
    const pad = (room ? canvas.height * 0.15 / lines.length : canvas.height * 0.12) + (o.panel ? canvas.width * 0.02 : 0);
    // the biggest size that fits, unless a size was chosen (in the room the angle across sets the size)
    let px = (o.size || 0) > 0 && !room ? o.size / 100 * canvas.height : canvas.height;
    const fits = (p0) => { context.font = font(p0); return lines.every((ln) => context.measureText(ln).width <= canvas.width - 2 * pad) && p0 * 1.2 * lines.length <= canvas.height - 2 * pad * 0.6; };
    if (!(o.size > 0) || room) while (px > 8 && !fits(px)) px *= 0.94;
    context.font = font(px); context.fillStyle = o.color || '#e6e6e6'; context.textBaseline = 'middle';
    const align = o.align || 'center';
    context.textAlign = align;
    const x = align === 'left' ? pad : align === 'right' ? canvas.width - pad : canvas.width / 2;
    const lh = px * 1.2, y0 = canvas.height / 2 - (lines.length - 1) * lh / 2;
    lines.forEach((ln, i) => context.fillText(ln, x, y0 + i * lh));
    parts.aspect = canvas.width / canvas.height;
  }
  if (parts.tex) parts.tex.dispose();
  parts.tex = new THREE.CanvasTexture(canvas); parts.tex.colorSpace = THREE.SRGBColorSpace;
  setDirty(true);
}
