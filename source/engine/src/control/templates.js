// Saved layouts.
import { mergeConfig, canvasDims, rigOf, rigMaster, screenLabel, halfCubeTemplate } from '../shared.js';
import { $, settings } from './state.js';
import { importStatus, importFiles, loadMod } from './importing.js';

// PowerPoint templates. The two half-cube ones use the H9's shapes (a 32:9 wall, 16:9 ceiling and floor),
// whatever is set up now. The third follows the screens in Settings.
const H9_WALL = [3840, 1080], H9_CEIL = [1920, 1080];
function screensFor(c) {
  const rg = rigOf(c), dims = canvasDims(c);
  return { W: dims.W, T: dims.T, master: rigMaster(c), screens: rg.names.map((screenName) => ({ name: screenName, label: screenLabel(c, screenName), canvas: rg.geo[screenName].canvas })) };
}
async function saveTemplate(which) {
  $('addmenu').hidden = true;
  importStatus('Making the template…');
  try {
    const { makeTemplate } = await loadMod('/engine/pptxtemplate.js');
    let blob, name;
    if (which === 'one') {
      blob = await makeTemplate({ W: 8, H: +(8 * H9_WALL[1] / H9_WALL[0]).toFixed(4), D: +(8 * H9_CEIL[1] / H9_CEIL[0]).toFixed(4) }, null);
      name = 'Room slides template - one back wall.pptx';
    } else if (which === 'wrap') {
      const t = halfCubeTemplate(H9_WALL, H9_CEIL, false, 1);
      const c = mergeConfig({ ...settings, rig: { ...settings.rig, kind: 'custom', surfs: t.surfs, master: t.master, basic: 'halfcube', wallOuts: 1 }, eye: t.eye, screens: {}, sub: {}, map: {} });
      blob = await makeTemplate(null, screensFor(c));
      name = 'Room slides template - wrap-around.pptx';
    } else {
      const rg = rigOf(settings);
      blob = await makeTemplate(settings.room, rg.kind === 'halfcube' ? null : screensFor(settings));
      name = 'Slides template - my screens.pptx';
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    importStatus('Template saved. When the slides are done, add the file with "+ Add" > "PowerPoint or PDF".');
  } catch (error) { importStatus('Could not make the template: ' + (error.message || error), true); }
}
$('gettpl-wrap').addEventListener('click', () => saveTemplate('wrap'));
$('gettpl-one').addEventListener('click', () => saveTemplate('one'));
$('gettpl').addEventListener('click', () => saveTemplate('mine'));
// the "my screens" template only when the screens are not one of the two half-cube layouts
function renderTplMenu() { const b = settings.rig && settings.rig.basic; $('gettpl').hidden = b === 'halfcube' || b === 'onewall'; }
$('addbtn').addEventListener('click', renderTplMenu, true);
$('cbadd').addEventListener('click', renderTplMenu, true);
// drag files from Explorer onto the control panel
let dragDepth = 0;
const hasFiles = (event) => event.dataTransfer && [...event.dataTransfer.types].includes('Files');
addEventListener('dragenter', (event) => { if (!hasFiles(event)) return; event.preventDefault(); dragDepth++; $('dropzone').hidden = false; });
addEventListener('dragover', (event) => { if (hasFiles(event)) event.preventDefault(); });
addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; if (--dragDepth <= 0) { dragDepth = 0; $('dropzone').hidden = true; } });
addEventListener('drop', (event) => { if (!hasFiles(event)) return; event.preventDefault(); dragDepth = 0; $('dropzone').hidden = true; importFiles(event.dataTransfer.files); });
document.body.classList.add('shell');
