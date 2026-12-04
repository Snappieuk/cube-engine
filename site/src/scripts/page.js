// Facts about the page and the visitor's settings that every part of the site reads.

import { clamp } from './math.js';

export const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches;

const rootStyle = getComputedStyle(document.documentElement);

/** A colour from the site's CSS variables, by name without the leading dashes. */
export const cssColour = (name) => rootStyle.getPropertyValue('--' + name).trim() || '#999';

export const ACCENT = cssColour('hi');
export const LINE_COLOUR = '#ebebeb';

/** How far an element has scrolled through the window: 0 as its top reaches the bottom, 1 as its bottom leaves the top. */
export function scrollProgress(element) {
  const box = element.getBoundingClientRect();
  return clamp((innerHeight - box.top) / (innerHeight + box.height), 0, 1);
}

/** Two digits, as used in the section and step numbers: 3 becomes "03". */
export const twoDigits = (number) => String(number).padStart(2, '0');
