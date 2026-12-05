# Words used in the Engine³ code

**Canvas.** All the screens unfolded flat into one picture. Layers are placed on it.

**Canvas window.** The borderless window that covers the displays and draws the canvas. There is one for each group of displays that touch.

**Preview.** The small copy of the canvas inside the control panel. While the canvas window is open it shows a copy of that window.

**Display.** A real output of the PC, as Windows sees it.

**Screen.** A surface content is drawn on: a wall, a floor, a monitor. One display can carry several screens, and older code calls a screen a surface.

**Rig.** The set of screens and where each one stands in the room.

**Viewer.** The spot in the room that 360 pictures and 3D are drawn for. Older code calls it the eye.

**Layer.** One thing on the canvas: a video, a web page, a model.

**Layer list (`layerList`).** The layers as the control panel describes them, in the canvas code.

**Layer parts (`layerParts`).** What the canvas made for a layer so it can draw it: its texture, video element, frame or model.

**Kind.** What a layer is made from: picture, video, YouTube, web page, visual, model and so on. `output/kinds.js` lists them.

**Flat and pano.** How a layer is shown. Flat sits in a box on the canvas. Pano is a surround, drawn from the viewer's position.

**Visual.** A picture drawn by a graph of nodes.

**Step.** A numbered moment in the show. Older code and the saved settings call it a cue.

**Mapping.** Fitting a screen's picture to the real screen. Pins are its four corners. Bows are the five points that curve each edge.

**Settings (`settings`).** Everything saved about the setup. Saved files and messages still call it `cfg`.

## Short names

Variables have words for names. The only one-letter names left are the ones every programmer reads the same way:

- `i`, `j` and `k` count through a list.
- `x`, `y` and `z` are a position.
- `u` and `v` are a position on a picture, from 0 to 1.
- `a` and `b` are the two things being compared or joined.

Two short names are used everywhere:

- `dom('div', ...)` makes a page element. `$('id')` finds one by its id.

On a screen, `across` and `up` are a place on it, each from 0 to 1.
