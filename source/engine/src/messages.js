// Every message the control panel, the canvas windows and the preview send each other.
// They all travel on one BroadcastChannel called 'cube-engine', each as { t: name, ...what it carries }.
// A test reads the source and fails if a message is sent that is not listed here, or listed here and never sent.
// 'canvas' below means the canvas windows and the preview alike: both run the same page.

export const MESSAGES = {
  // ---- from the control panel
  cfg: { from: 'control', about: 'The settings have changed. Carries the settings and the layers.' },
  state: { from: 'control', about: 'The layers have changed. Carries the layers.' },
  cue: { from: 'control', about: 'Go to a step. Carries its layers, and whether to fade or cut.' },
  layerCmd: { from: 'control', about: 'A command for one layer: play, pause, seek, mute, next slide, reload.' },
  volume: { from: 'control', about: 'The main volume.' },
  spin: { from: 'control', about: 'Turn or zoom a 360 layer or a model by this much.' },
  resetView: { from: 'control', about: 'Put a 360 layer or a model back to its first view.' },
  nav: { from: 'control', about: 'Walk through a model: which way and how fast.' },
  walkStart: { from: 'control', about: 'Go back to where a walk through a model starts.' },
  nodeFocus: { from: 'control', about: 'The visual open in the node editor, so the preview plays it.' },
  mapMode: { from: 'control', about: 'Show or hide the mapping handles for one screen.' },
  vpointer: { from: 'control', about: 'The mouse over the preview or Live, passed on to what is under it.' },

  // ---- from either
  hello: { from: 'both', about: 'A window has started. The control panel answers with the settings and layers.' },
  canvasBye: { from: 'both', about: 'The canvas window is closing, or is being told to close.' },
  test: { from: 'both', about: 'Turn the test pattern on or off.' },
  rkey: { from: 'both', about: 'A key press for a page or game, passed to the window that runs it.' },

  // ---- from the canvas
  status: { from: 'canvas', about: 'Sent a few times a second: what is loaded and playing, and how fast it is drawing.' },
  pstatus: { from: 'canvas', about: 'The preview\'s own report of what it has loaded, used while the canvas window is closed.' },
  cvlayout: { from: 'canvas', about: 'Where each screen sits in a canvas window.' },
  gsync: { from: 'canvas', about: 'From the lead canvas window to the others, to keep playback in step.' },
  canvasEdit: { from: 'canvas', about: 'A layer was moved or resized with the mouse on the canvas window.' },
  canvasKey: { from: 'canvas', about: 'Next or previous step was pressed on the canvas window.' },
  layerAction: { from: 'canvas', about: 'A choice from the right-click menu on the canvas window.' },
  lookMode: { from: 'canvas', about: 'The 360 look mode was changed on the canvas window.' },
  mouseMode: { from: 'canvas', about: 'Interact or Arrange was changed on the canvas window.' },
  mapEdit: { from: 'canvas', about: 'Mapping handles were moved. Carries the screen and its new mapping.' },
  mapEsc: { from: 'canvas', about: 'Escape was pressed while mapping.' },
  undo: { from: 'canvas', about: 'Undo or redo was pressed on the canvas window.' },
};
