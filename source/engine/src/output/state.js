// Which window this is (canvas or preview), its settings, and small helpers every part uses.
import * as THREE from 'three';
import { mergeConfig } from '../shared.js';

export const channel = new BroadcastChannel('engine3');
export const QUERY = new URLSearchParams(location.search);
// Two kinds of window run this page: the canvas window the desktop app opens across the displays ('span', or
// 'main' when everything is tiled into one output), and the preview inside the control panel ('preview').
export const ROLE = ['span', 'main', 'preview'].includes(QUERY.get('role')) ? QUERY.get('role') : 'main';
export const PREVIEW = ROLE === 'preview';
export const MASTER = !PREVIEW;   // the canvas window
export const SHELL = MASTER && !!(window.engineShell && window.engineShell.isShell);
// web pages are drawn off-screen by the app and arrive as pictures, in the canvas and in the preview alike
export const WEB = !!(window.engineShell && window.engineShell.webCreate);
// When the assigned displays don't all touch (an unused display between them), the canvas is one window per group of
// touching displays. The lead window holds the main screen: it plays the sound, reports to the control panel, keeps
// the web pages and the walking position. The others draw their own screens from the same layers and follow it.
export const GROUP = +QUERY.get('group') || 0;
export const SPLIT = MASTER && QUERY.get('split') === '1';
export const LEAD = MASTER && QUERY.get('lead') !== '0';
export let settings = mergeConfig({});
// Goes up by one every time the settings change. Anything worked out from the settings remembers the number it was
// worked out at, and works it out again only when the number has moved on.
export let settingsVersion = 0;
export const $ = (id) => document.getElementById(id);
export const EYE = new THREE.Vector3();
if (PREVIEW) document.body.classList.add('preview');

// other parts change these through here
export function setSettings(value) { settings = value; return value; }
export function setSettingsVersion(value) { settingsVersion = value; return value; }
