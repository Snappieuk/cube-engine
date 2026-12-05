// Slide decks: moving between slides.
import { clamp } from '../maths.js';
import * as THREE from 'three';
import { MASTER } from './state.js';
import { loadImage } from './loaders.js';
import { setDirty } from './layerbasics.js';
import { toast } from './layerruntime.js';
import { postStatus } from './commands.js';

export async function preloadSlide(parts, i) {
  if (!parts.slides || i < 0 || i >= parts.slides.files.length || parts.slides.texs[i]) return;
  parts.slides.texs[i] = 'loading';
  try { parts.slides.texs[i] = await loadImage(parts.slides.files[i]); } catch (error) { parts.slides.texs[i] = null; }
}
export async function gotoSlide(parts, i) {
  if (!parts.slides) return;
  const s = parts.slides;
  i = clamp(i, 0, s.files.length - 1);
  if (i === s.index) return;
  if (!(s.texs[i] instanceof THREE.Texture)) { try { s.texs[i] = await loadImage(s.files[i]); } catch (error) { toast('Could not load that slide'); return; } }
  s.index = i;
  parts.aspect = s.texs[i].image.width / s.texs[i].image.height;
  preloadSlide(parts, i + 1); preloadSlide(parts, i - 1);
  setDirty(true);
  if (MASTER) postStatus();
}
