# Engine³ source

- `engine/` is the engine: the control panel and the canvas, as web pages. `npm run check` lints it and runs its unit tests. `npm run build` builds it.
- `app/` is the desktop app around the engine. `npm test` starts the real app with made-up displays and drives it.
- `release.mjs` does a whole release in one command. See the top of the file.

Run `npm ci` in `engine/` and in `app/` first.

## Where things are in the engine

- `engine/src/output.js` and `engine/src/output/` are the canvas: the page that draws on the screens, and the preview. One file for each job, with a line at the top of each saying what it does.
- `engine/src/control.js` and `engine/src/control/` are the control panel, laid out the same way.
- `engine/src/shared.js` and `engine/src/shared/` are what both use: the settings, the room and its screens, mapping, and layers.
- `engine/src/output/kinds.js` lists the kinds of layer and how each is made. A new kind of layer starts there.
- `engine/src/messages.js` lists every message the control panel and the canvas send each other. A test fails if the list and the code disagree.
- `engine/src/styles/` holds the control panel's look. `tokens.css` has every colour, text size and corner rounding. The other files use only those, one file for each area of the panel.
- `engine/src/visual/` draws visual layers. `graphrunner.js` runs a graph of nodes, `nodeeditor.js` is the editor for one.

`GLOSSARY.md` explains the words and short names the code uses.

`engine/test/strict.test.mjs` counts the places that break the stricter rules (short functions, simple branches, longer names). The count can only go down.

A value one file owns and another needs to change is changed through a function named `set...` at the bottom of the owning file.
