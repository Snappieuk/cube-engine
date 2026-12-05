// Engine³ renderer. The same page runs in two places:
// role=span / main : the canvas window across the displays (main = tiled, one picture the H9 crops). It owns sound,
//                    video, web pages and volume pages, and reports its state to the control panel.
// role=preview     : the preview inside the control panel. While the canvas window is open it shows a capture of that
//                    window, so the preview is exactly what the screens show. While it is closed it plays everything itself.
// The work is in the output/ folder, one file for each job.
import './output/state.js';
import './output/renderer.js';
import './output/shaders.js';
import './output/scenedraw.js';
import './output/scene.js';
import './output/loaders.js';
import './output/surfaces.js';
import './output/layerbasics.js';
import './output/directpages.js';
import './output/layerruntime.js';
import './output/textlayers.js';
import './output/pages360.js';
import './output/pagecull.js';
import './output/capturelayers.js';
import './output/mirror.js';
import './output/youtube.js';
import './output/slides.js';
import './output/layerlist.js';
import './output/webpages.js';
import './output/webstream.js';
import './output/pointer.js';
import './output/look.js';
import './output/contextmenu.js';
import './output/statsview.js';
import './output/models.js';
import './output/frames.js';
import './output/commands.js';
import './output/keyboard.js';
import './output/overlay.js';
import './output/mapping.js';
import './output/loop.js';
import './output/warp.js';
import './output/sync.js';
import './output/report.js';
