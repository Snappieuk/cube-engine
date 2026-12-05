// Renaming, moving, deleting and restoring library items.
import { layers, selectedId, setLayers, setSelectedId } from './state.js';
import { libDone } from './undo.js';
import { pushLayers } from './pushing.js';
import { BADGE, loadLibrary } from './library.js';
import { MOVE_TO, browserSelection, contentAction, relinkLayers, setBrowserSelection } from './browser.js';
import { addItem, showItem } from './additem.js';
import { closeCtx, menuElement, openMenu } from './menus.js';
import { ask } from './dialog.js';
import { importStatus } from './importing.js';

// library items: the same actions as the Content tab
// rename or move an item, keeping layers that use it pointing at it; returns its new id
async function renameTo(id, name) { const action = await contentAction('rename', { id, name }); relinkLayers(id, action.id); if (browserSelection === id) setBrowserSelection(action.id); return action.id; }
async function moveTo(id, folder) { const action = await contentAction('move', { id, folder }); relinkLayers(id, action.id); if (browserSelection === id) setBrowserSelection(action.id); return action.id; }
export async function renameItem(it) {
  const name = ((await ask('New name:', { input: it.name, ok: 'Rename' })) || '').trim();
  if (!name || name === it.name) return;
  try {
    const at = { id: await renameTo(it.id, name) }, old = it.name;
    libDone({ label: `renamed "${old}"`, undo: async () => { at.id = await renameTo(at.id, old); }, redo: async () => { at.id = await renameTo(at.id, name); } });
    await loadLibrary();
  } catch (error) { importStatus(error.message, true); }
}
export async function moveItem(it, folder) {
  try {
    const at = { id: await moveTo(it.id, folder) }, old = it.folder || '';
    libDone({ label: `moved "${it.name}"`, undo: async () => { at.id = await moveTo(at.id, old); }, redo: async () => { at.id = await moveTo(at.id, folder); } });
    await loadLibrary();
  } catch (error) { importStatus(error.message, true); }
}
// deleting puts the item in Engine³'s bin (Content tab, Recently deleted) and takes its layers off the canvas.
// Undo puts both back.
export async function binRestore(id) {
  const response = await fetch('/api/bin/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
  const reply = await response.json(); if (!reply.ok) throw new Error(reply.error || 'It could not be put back.');
  return reply.id;
}
export async function deleteItem(it) {
  if (!await ask(`Delete "${it.name}"? It goes to Recently deleted in the Content tab, where it can be put back for 30 days.`, { ok: 'Delete' })) return;
  try {
    const action = await contentAction('delete', { id: it.id });
    const uses = (layer) => layer.src === it.id || (layer.files && layer.files.some((file) => file === it.id || file.startsWith(it.id + '/')));
    const gone = layers.map((layer, i) => [i, layer]).filter(([, layer]) => uses(layer));
    if (gone.length) { setLayers(layers.filter((layer) => !uses(layer))); if (!layers.find((layer) => layer.id === selectedId)) setSelectedId(layers.length ? layers[layers.length - 1].id : null); pushLayers(); }
    if (browserSelection === it.id) setBrowserSelection(null);
    const at = { bin: action.bin, id: it.id };
    libDone({
      label: `deleted "${it.name}"`,
      undo: async () => {
        at.id = await binRestore(at.bin);
        for (const [i, layer] of gone) if (!layers.some((x) => x.id === layer.id)) layers.splice(Math.min(i, layers.length), 0, { ...layer, src: layer.src === it.id ? at.id : layer.src });
        if (gone.length) pushLayers();
      },
      redo: async () => { const k = await contentAction('delete', { id: at.id }); at.bin = k.bin; if (gone.length) { setLayers(layers.filter((layer) => !gone.some(([, goneLayer]) => goneLayer.id === layer.id))); pushLayers(); } },
    });
    await loadLibrary();
    importStatus(`Deleted "${it.name}". Press Ctrl+Z on this tab, or open Recently deleted, to put it back.`);
  } catch (error) { importStatus(error.message, true); }
}
export function openItemMenu(x, y, it) {
  const [bt, bc] = BADGE[it.kind] || [it.media === 'video' ? 'VIDEO' : 'IMAGE', 'b-flat'];
  const head = { tag: bt, fc: bc, name: it.name };
  const showFolders = () => {   // the folders replace the menu, with a way back
    openMenu(x, y, { ...head, name: 'Move to' }, [
      ...MOVE_TO.filter(([k]) => k !== (it.folder || '').toLowerCase()).map(([k, label]) => [label, () => { moveItem(it, k); }]),
      null, ['Back', () => { openItemMenu(x, y, it); return true; }]]);
    return true;
  };
  openMenu(x, y, head, [
    ['Show on its own', () => showItem(it)],
    ['Add as a layer', () => addItem(it)],
    null,
    ['Rename', () => { renameItem(it); }],
    ['Move to…', showFolders],
    !it.url ? ['Show in folder', () => window.engineShell.showItem(it.id)] : null,
    null,
    ['Delete', () => { deleteItem(it); }, '', true],
  ].filter((v, k, a) => v !== null || (k > 0 && a[k - 1] !== null)));
}
addEventListener('pointerdown', (event) => { if (menuElement && !menuElement.contains(event.target)) closeCtx(); }, true);
addEventListener('keydown', (event) => { if (menuElement && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeCtx(); } }, true);
addEventListener('blur', closeCtx);
