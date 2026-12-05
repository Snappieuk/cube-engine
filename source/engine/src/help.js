// The Help tab: getting started, a check that each screen shows the right part the right way up, what each kind of
// layer is for, and every keyboard shortcut. Plain text kept here so it is easy to keep up to date.

export const GETTING_STARTED = [
  ['Connect the displays', 'Plug in every screen, projector or HDMI input of the room. Windows should list them all under Display settings.'],
  ['Tell Engine³ the room', 'In Settings, pick the kind of room (a room with three walls, a curved wall, a row of screens) and which display is which surface. Assign automatically gets most setups right.'],
  ['Open the canvas', 'Press Open canvas at the top. The canvas fills the room\'s displays, and Esc on the canvas hides it again.'],
  ['Check the room', 'Use Check the room below. It shows a labelled test pattern on every surface and asks whether each one looks right.'],
  ['Add content', 'Double-click anything in the library, or use + Add for files, YouTube, web pages, text, colours and visuals. Sample content has ready-made things to try.'],
  ['Arrange it', 'Drag boxes in the preview to move them and drag a corner to resize. The layer settings on the right change the rest.'],
  ['Save a session', 'Save at the bottom keeps everything on the canvas as a session to open again later. History gets back earlier versions.'],
  ['Watch the real canvas', 'Live, above the preview, shows the canvas itself as the room sees it, and passes your clicks and keys on to it. It costs very little, so it can stay on.'],
  ['If it runs slowly', 'Open the Performance tab while the canvas is open. It says in one sentence what is holding the canvas up, and keeps a log of the last fifteen minutes. Copy report puts the whole log on the clipboard. In Settings, Performance on Balanced keeps pictures, video and text at full sharpness and draws 3D models and visuals a little smaller. Fastest draws everything at half size.'],
];

// [id, title, what it is for, tips]
export const LAYER_HELP = [
  ['pano', '360 pictures and videos', 'Fill the whole room from where people stand. Drag on the canvas, or use Aim left/right and Aim up/down, to choose which way is forward.', [
    'Field of view fits more of the picture on the screens at once.',
    'A picture that only covers part of the room, like a phone panorama, can be set to what it covers under More.',
    'A 3D model above it uses it as its surroundings.']],
  ['flat', 'Pictures and videos', 'Sit in a box on any surface. They can fold across a corner onto the floor or ceiling.', [
    'Place on puts it on a whole surface in one click.',
    'Size chooses whether it fits inside the box, fills it, or stretches.',
    'Space plays and pauses the video on top.',
    'A YouTube layer has its own Resolution setting. Lower it if that video stutters or is shown small.',
    'A video file with more pixels than the screens can show gets a note in its settings. A smaller copy plays more smoothly.']],
  ['slides', 'Slides', 'PDFs and PowerPoint decks, one slide at a time.', [
    'The arrow keys or Page Up and Page Down change slide, here or on the canvas.',
    'Without PowerPoint on this PC, decks are drawn by Engine³ and may look slightly different.']],
  ['web', 'Web pages', 'Any website, shown live and usable with the mouse and keyboard.', [
    'Zoom makes the page\'s text bigger.',
    'Pages made to fill the room (360 pages) wrap round the screens.']],
  ['volume', 'Volume pages', 'Web pages that draw every surface of the room from where you stand.', [
    'Only one volume page shows at a time.']],
  ['model', '3D models', 'glTF, OBJ, FBX and other models, to turn and look at or walk round.', [
    'Drag to turn it, scroll to zoom. Walk mode uses W, A, S and D.',
    'A 360 picture below it becomes its surroundings.']],
  ['visual', 'Visuals', 'Moving generative art made from connected boxes in the node editor.', [
    'Pick a simple style here, or open the node editor for full control.',
    'Whole room wraps it round every screen. A box keeps it in one place.',
    'Save to library in the node editor keeps a network to use again.']],
  ['text', 'Text', 'Titles and captions placed anywhere on the canvas.', [
    'In a box keeps the words flat on the canvas, inside the box you draw.',
    'In the room draws them as seen from the viewing position, so they run round corners. Drag them in the preview to move them.']],
  ['colour', 'Colours', 'A solid colour or gradient, behind or over other layers. Lower opacity tints what is underneath.', []],
  ['camera', 'Cameras', 'A webcam or HDMI capture card, live.', [
    'A 360 camera in webcam mode can show as 360.']],
  ['screen', 'Screen capture', 'A window or a whole display of this PC, live: PowerPoint, a browser, an app or a game.', [
    'Game warp wraps a game\'s own view round the room. Set the field of view to match the game.',
    'Keep the window open and not minimised.']],
];

// [keys, what they do, where]
export const SHORTCUTS = [
  ['Ctrl+Z', 'Undo the last change on this tab (canvas, library or settings)', 'Control panel'],
  ['Ctrl+Y or Ctrl+Shift+Z', 'Redo', 'Control panel'],
  ['Space', 'Play or pause the video on top', 'Control panel and canvas'],
  ['Arrow keys, Page Up, Page Down', 'Change slide, or step through the session', 'Control panel and canvas'],
  ['T', 'Show or hide the test pattern on the screens', 'Control panel and canvas'],
  ['Delete', 'Delete the selected layer', 'Preview'],
  ['W A S D, arrow keys, Q E', 'Walk or turn in a 3D model or 360 picture', 'Preview and canvas'],
  ['Esc', 'Unlock the mouse, then hide the canvas', 'Canvas'],
  ['Shift+Esc', 'Send Esc to the page instead', 'Canvas'],
  ['M', 'Switch between Interact and Arrange', 'Canvas'],
  ['Ctrl+L', 'Switch between Capture and Drag for looking round', 'Canvas'],
  ['Ctrl+Alt+C', 'Show or hide the canvas from anywhere in Windows', 'Anywhere'],
  ['Tab or right-click', 'Add a box', 'Node editor'],
  ['Ctrl+C, Ctrl+V, Ctrl+D', 'Copy, paste and duplicate boxes', 'Node editor'],
  ['Ctrl+A', 'Select every box', 'Node editor'],
  ['Space or middle button + drag', 'Move round the network', 'Node editor'],
  ['Delete', 'Delete the selected boxes', 'Node editor'],
  ['Ctrl+Enter', 'Apply shader code', 'Code boxes'],
  ['Q, E (Shift for 90°)', 'Turn the picked screen in the room view', 'Settings'],
];
