// Slide decks: moving between slides.
import { clamp } from '../maths.js';
import * as THREE from 'three';
import { MASTER } from './state.js';
import { loadImage } from './loaders.js';
import { setDirty } from './layerbasics.js';
import { toast } from './layerruntime.js';
import { postStatus } from './commands.js';

export async function preloadSlide(r, i) {
  if (!r.slides || i < 0 || i >= r.slides.files.length || r.slides.texs[i]) return;
  r.slides.texs[i] = 'loading';
  try { r.slides.texs[i] = await loadImage(r.slides.files[i]); } catch (e) { r.slides.texs[i] = null; }
}
export async function gotoSlide(r, i) {
  if (!r.slides) return;
  const s = r.slides;
  i = clamp(i, 0, s.files.length - 1);
  if (i === s.index) return;
  if (!(s.texs[i] instanceof THREE.Texture)) { try { s.texs[i] = await loadImage(s.files[i]); } catch (e) { toast('Could not load that slide'); return; } }
  s.index = i;
  r.aspect = s.texs[i].image.width / s.texs[i].image.height;
  preloadSlide(r, i + 1); preloadSlide(r, i - 1);
  setDirty(true);
  if (MASTER) postStatus();
}
