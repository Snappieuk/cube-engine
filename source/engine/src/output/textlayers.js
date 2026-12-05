// Text and colour layers, drawn here.
import { clamp } from '../maths.js';
import * as THREE from 'three';
import { canvasDims } from '../shared.js';
import { settings } from './state.js';
import { roomText } from './scene.js';
import { setDirty } from './layerbasics.js';

// drawn into a picture that is sized to the layer's box on the canvas, so the text keeps its shape
export const generatedKey = (d) => JSON.stringify([d.type, d.text, d.colour, d.place, d.rect && d.type === 'text' && !roomText(d) ? d.rect.map((x) => +x.toFixed(3)) : null]);
export function drawGenerated(d, r) {
  r.genKey = generatedKey(d);
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  if (d.type === 'colour') {
    const o = d.colour || {};
    c.width = 512; c.height = 512;
    if (o.mode === 'gradient') {
      const a = ((o.angle ?? 90) - 90) * Math.PI / 180, R = 362;
      const gr = g.createLinearGradient(256 - Math.cos(a) * R, 256 - Math.sin(a) * R, 256 + Math.cos(a) * R, 256 + Math.sin(a) * R);
      gr.addColorStop(0, o.c1 || '#1a2a44'); gr.addColorStop(1, o.c2 || '#000000');
      g.fillStyle = gr;
    } else g.fillStyle = o.c1 || '#1a2a44';
    g.fillRect(0, 0, 512, 512);
    r.aspect = 1;
  } else {
    const o = d.text || {};
    const lines = String(o.value ?? 'Text').split('\n');
    const weight = o.bold === false ? 400 : 600;
    const font = (px) => `${weight} ${px}px "Segoe UI", system-ui, sans-serif`;
    const room = roomText(d);
    let aspect;
    if (room) {
      // in the room the picture takes the shape of the words, and its size is set by the angle it covers
      g.font = font(100);
      const wide = Math.max(1, ...lines.map((ln) => g.measureText(ln).width));
      aspect = clamp((wide + 40 + (o.panel ? 60 : 0)) / (lines.length * 120 + 40), 0.1, 20);
    } else {
      const { W, T } = canvasDims(settings);
      const rect = d.rect || [0, 0.4, 1, 0.2];
      aspect = clamp((rect[2] * W) / Math.max(1e-3, rect[3] * T), 0.1, 20);
    }
    c.width = Math.round(aspect >= 1 ? 2560 : 2560 * aspect); c.height = Math.round(aspect >= 1 ? 2560 / aspect : 2560);
    if (o.panel) { g.fillStyle = 'rgba(16,16,16,0.82)'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = o.accent || '#4d7fa8'; g.fillRect(0, 0, Math.max(6, c.width * 0.004), c.height); }
    const pad = (room ? c.height * 0.15 / lines.length : c.height * 0.12) + (o.panel ? c.width * 0.02 : 0);
    // the biggest size that fits, unless a size was chosen (in the room the angle across sets the size)
    let px = (o.size || 0) > 0 && !room ? o.size / 100 * c.height : c.height;
    const fits = (p0) => { g.font = font(p0); return lines.every((ln) => g.measureText(ln).width <= c.width - 2 * pad) && p0 * 1.2 * lines.length <= c.height - 2 * pad * 0.6; };
    if (!(o.size > 0) || room) while (px > 8 && !fits(px)) px *= 0.94;
    g.font = font(px); g.fillStyle = o.color || '#e6e6e6'; g.textBaseline = 'middle';
    const align = o.align || 'center';
    g.textAlign = align;
    const x = align === 'left' ? pad : align === 'right' ? c.width - pad : c.width / 2;
    const lh = px * 1.2, y0 = c.height / 2 - (lines.length - 1) * lh / 2;
    lines.forEach((ln, i) => g.fillText(ln, x, y0 + i * lh));
    r.aspect = c.width / c.height;
  }
  if (r.tex) r.tex.dispose();
  r.tex = new THREE.CanvasTexture(c); r.tex.colorSpace = THREE.SRGBColorSpace;
  setDirty(true);
}
