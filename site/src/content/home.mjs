// The words on the home page. Edit them here; the layout is in src/pages/home.mjs.

export const HERO = {
  lead: 'Software for running an LED cube, a curved wall or a multi-monitor setup from one PC.',
};

export const APP = {
  heading: 'The app',
  lead: 'This is the control panel. The library is on the left, the canvas is in the middle, and the settings for the selected layer are on the right.',
  // [screenshot file, tab label, caption]
  shots: [
    [
      'canvas-flat',
      'Canvas',
      'The canvas laid out flat: ceiling at the top, the three walls across the middle, floor at the bottom. You drag things round on it, and they can cross from one surface to the next.',
    ],
    ['canvas-3d', '3D view', 'The same canvas folded back into the room, to check how it looks before it goes on the screens.'],
    [
      'nodes',
      'Nodes',
      'The node editor, for building visuals out of boxes joined by wires. Each box shows a small preview of what it does.',
    ],
    [
      'content',
      'Content',
      'The library, with a picture of everything in the content folder. Deleted items stay in Recently deleted for 30 days.',
    ],
    ['settings', 'Settings', 'The room is set up here as a 3D model of its screens. Each display gets assigned to a surface.'],
    ['help', 'Help', 'Getting started, a check that every screen is the right way up, notes on each kind of layer, and the shortcuts.'],
  ],
};

export const VISUALS = {
  heading: 'Visuals',
  lead: 'Engine³ has a node editor for making moving visuals. These ones come with the sample content, and each opens in the editor so you can see how it was made.',
  note: ['Sample content', 'Download any of these from the Content tab in the app.'],
};

export const KINDS = {
  heading: 'What you can put on the screens',
  lead: 'Everything on the canvas is a layer. Layers stack, like in an image editor.',
  // short tag shown beside each kind, by the id used in the app's help
  tags: {
    pano: '360',
    flat: 'Media',
    slides: 'Slides',
    web: 'Web',
    cube: 'Cube',
    model: '3D',
    visual: 'Visual',
    text: 'Text',
    colour: 'Colour',
    camera: 'Camera',
    screen: 'Screen',
  },
};

export const ROOMS = {
  heading: 'Rooms it works with',
  lead: 'Settings holds the shape of the room. You can also draw your own.',
  // [drawing, name, description]
  rooms: [
    [
      'cube',
      'The cube',
      'Three walls, a floor and a ceiling. The walls run as one strip on one output, and the floor and ceiling have an output each.',
    ],
    ['curved', 'Curved wall', 'A curved wall split into a left and a right output, with a floor and a ceiling.'],
    ['desk', 'Multi-monitor setups', 'Any row of screens. Useful for making content before taking it into the room.'],
  ],
};

export const GET_IT = {
  heading: 'Get it',
  steps: [
    'Download the zip and unzip it somewhere you can write to, like Documents.',
    'Run Cube Engine.exe.',
    'Pick your room in Settings, then press Open canvas.',
  ],
  after: 'After that the app updates itself.',
};

export const NUMBERS = [
  // [number, what it counts]. The first two are filled in from the app's own lists when the site is built.
  ['kinds', 'kinds of content'],
  ['visuals', 'sample visuals'],
  ['5', 'surfaces in the cube'],
  ['30', 'days to get deleted content back'],
];

export const FEATURES = {
  heading: 'What it does',
  lead: 'The main things Engine³ does, in no particular order.',
  // [name, description]
  features: [
    ['One canvas for the whole room', 'The walls, floor and ceiling are one surface. A picture can run over a corner onto the next one.'],
    [
      '360 from where you stand',
      '360 pictures, videos and visuals are drawn for a viewer standing in the room, so they look right on every surface.',
    ],
    ['Undo on every tab', 'Ctrl+Z works on the canvas, in the library, in the node editor and in Settings.'],
    ['Session history', 'Every save keeps the version before it. Any earlier version can be opened again.'],
    ['Cue lists', 'Split a session into steps with a fade or a cut between them. Steps can move on by themselves after a set time.'],
    ['Room check', 'A test pattern on every screen and a question about each one. Wrong rotation and mirroring get fixed as you answer.'],
    ['Network remote', 'Step through a show, open sessions and place layers from a phone or tablet on the same network.'],
    ['Screen capture', 'Put any window or display of the PC on the screens, live.'],
    ['Game warp', "Wraps the view of a game round the room, matched to the game's field of view."],
    ['Slides without PowerPoint', 'PDFs and PowerPoint decks play one slide at a time. A PC without PowerPoint draws the deck itself.'],
    ['Only the displays you pick', "Displays that touch share one canvas window. A display that isn't part of the room is left alone."],
    ['Recently deleted', 'Deleted content waits 30 days before it is removed, and can be put back.'],
    ['Plain error messages', 'Shader errors say what is wrong in plain words, with a button that jumps to the line.'],
    ['Frame rate warnings', 'If the canvas is running slowly, the app asks before adding another heavy layer.'],
    ['Updates itself', 'New versions download in the background and are checked against a SHA-256 hash before they are used.'],
  ],
};

export const NODES = {
  heading: 'The node editor',
  paragraphs: [
    'Visuals are built from boxes joined by wires. There are boxes for noise, shapes, 3D objects, warps, colour, time, sound level and the mouse.',
    'Each box shows a small preview of what it does, and the finished visual plays beside the network as it will on the screens.',
    "Code boxes take GLSL for anything the other boxes don't cover.",
  ],
};

export const SHOWS = {
  heading: 'Sessions and cue lists',
  paragraphs: [
    'A session is everything on the canvas, saved under a name.',
    'A cue list splits a session into steps. Move through them with the arrow keys, the control panel or the remote.',
  ],
  // the example cue list: [what the step shows, how many layers]
  cues: [
    ['Welcome title over the aurora', '2 layers'],
    ['Slides for the talk', '1 layer'],
    ['Ocean at dusk on every surface', '1 layer'],
    ['Live camera on the back wall', '2 layers'],
    ['Test pattern', '1 layer'],
  ],
};

export const SETUP = {
  heading: 'Setting up',
  lead: 'From a fresh install to content on the screens. The same steps are in the Help tab of the app.',
};

export const SPECS = {
  heading: 'Details',
  // [label, value]
  rows: [
    ['System', 'Windows 10 or 11, 64-bit'],
    ['Rooms', 'Cube, cube with one wall, curved wall, multi-monitor, or one you draw yourself'],
    ['Pictures and video', 'Flat or 360. JPG, PNG, MP4 and WebM'],
    ['Slides', 'PDF and PowerPoint'],
    ['3D models', 'glTF, OBJ and FBX'],
    ['Web', 'Any web page, and YouTube including 360 videos'],
    ['Live sources', 'Webcams, capture cards, windows and whole displays'],
    ['Visuals', 'Node editor with GLSL code boxes'],
    ['Control', 'Control panel, keyboard, and a remote for phones and tablets'],
    ['Updates', 'Automatic, with each one checked against its hash'],
    ['Source', 'On GitHub'],
  ],
};
