// Before 2.1 the control panel kept its remembered choices under names that started with "cube". They are copied to
// the new names once, before anything reads them.
const RENAMED = {
  cubeLibOpen: 'e3.libOpen', cubeLibFold: 'e3.libFold', cubeSideFold: 'e3.sideFold', cubeNodesHelp: 'e3.nodesHelp',
  cubeNodesSideW: 'e3.nodesSideW', cubeNodesClip: 'e3.nodesClip', cubeSeedWrap: 'e3.seedWrap',
  'cube.setupAdv': 'e3.setupAdv', 'cube.roomH': 'e3.roomH',
};
try {
  for (const [from, to] of Object.entries(RENAMED)) {
    const value = localStorage.getItem(from);
    if (value !== null && localStorage.getItem(to) === null) localStorage.setItem(to, value);
    localStorage.removeItem(from);
  }
} catch (error) { /* storage is off */ }
