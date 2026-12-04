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
