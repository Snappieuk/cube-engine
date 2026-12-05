// Visual layers: moving generative art, built from a graph of operators in the spirit of TouchDesigner.
// "Room" draws a 360 picture from the viewing direction, so it wraps seamlessly round every screen. It is sized from
// the screens and only the part they show is drawn, so it is as sharp as the screens and costs no more than needed.
// "Box" draws a flat picture for a box on the canvas, at the number of screen pixels the box covers.
// A simple style (picked in the layer's settings) is a graph of one box, so every visual is drawn the same way.
// The work is in the visual/ folder, one file for each job.
export * from './visual/layer.js';
export * from './visual/graphrunner.js';
