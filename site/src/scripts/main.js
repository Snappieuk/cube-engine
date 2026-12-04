// engine3.snappie.uk: the wireframe drawings, the scroll effects, the screenshot tour, the menu button and the live
// download details. Nothing is loaded from other sites except GitHub's public release information.
//
// On large screens with motion on, the home page is the cube scene (cube-scene.js). Everywhere else it is an
// ordinary page with scroll effects (scroll-page.js).

import { REDUCED_MOTION, cssColour } from './page.js';
import { animateCanvas } from './canvas.js';
import { DRAWINGS } from './drawings.js';
import { ICONS } from './icons.js';
import { revealOnScroll, runCounters } from './reveal.js';
import { setUpScrollPage } from './scroll-page.js';
import { setUpCubeScene } from './cube-scene.js';
import { runCueList } from './cue-list.js';
import { setUpMenu } from './menu.js';
import { showLatestRelease } from './releases.js';

document.documentElement.classList.add('js');
const cubeScene = !REDUCED_MOTION && innerWidth >= 1000 && innerHeight >= 640 && Boolean(document.querySelector('[data-stop]'));
if (cubeScene) document.documentElement.classList.add('scenes');

for (const canvas of document.querySelectorAll('canvas[data-scene]')) {
  const draw = DRAWINGS[canvas.dataset.scene];
  if (draw) animateCanvas(canvas, draw);
}
for (const canvas of document.querySelectorAll('canvas[data-icon]')) {
  const draw = ICONS[canvas.dataset.icon];
  const colour = cssColour('t-' + canvas.dataset.icon);
  if (draw) animateCanvas(canvas, (context, view, seconds) => draw(context, view, seconds, colour));
}

revealOnScroll();
runCounters();
if (cubeScene) setUpCubeScene();
else setUpScrollPage();
runCueList();
setUpMenu();
showLatestRelease();
