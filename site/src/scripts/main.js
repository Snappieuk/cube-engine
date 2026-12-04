// engine3.snappie.uk: starts each interactive part of the page that is present.

import { setUpHero } from './hero.js';
import { setUpAppViewer } from './app-viewer.js';
import { setUpRoomDrawings } from './room-drawings.js';
import { setUpNodeDrawing } from './node-drawing.js';
import { setUpCueList } from './cue-list.js';
import { showLatestRelease } from './releases.js';
import { setUpScrollEffects } from './scroll-effects.js';
import { setUpDepthScroll } from './depth-scroll.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const room = setUpHero(reducedMotion);
setUpDepthScroll(room, reducedMotion);
setUpScrollEffects(room, reducedMotion);
setUpAppViewer();
setUpRoomDrawings(reducedMotion);
setUpNodeDrawing(reducedMotion);
setUpCueList(reducedMotion);
showLatestRelease();

const menuButton = document.querySelector('[data-menu]');
const siteTabs = document.querySelector('[data-site-tabs]');
if (menuButton && siteTabs) {
  menuButton.addEventListener('click', () => {
    const open = siteTabs.classList.toggle('open');
    menuButton.setAttribute('aria-expanded', String(open));
  });
}
