// Settings, room layouts and mapping maths: the parts of the engine that are plain calculation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeConfig, PERF, rigOf, rigNames, screenCoordsAt, pinsOf, bowsOf,
  DEFAULT_PINS, BOW_POINTS, fromOlderNames, patchPoint, patchInverse, mapHandles, moveMapHandle, patchOutline,
} from '../src/shared.js';

const close = (a, b, tolerance = 1e-6) => Math.abs(a - b) <= tolerance;
const flatBows = () => Array.from({ length: 4 }, () => Array.from({ length: BOW_POINTS }, () => [0, 0]));

test('settings with nothing saved get working defaults', () => {
  const settings = mergeConfig({});
  assert.ok(PERF[settings.perf], 'the quality setting names a preset');
  assert.ok(rigNames(settings).length > 0, 'the room has screens');
  for (const name of rigNames(settings)) assert.ok(rigOf(settings).geo[name], `${name} has a place in the room`);
});

test('quality presets shrink the canvas only on Fastest', () => {
  assert.equal(PERF.best.canvas, 1);
  assert.equal(PERF.balanced.canvas, 1);
  assert.ok(PERF.fastest.canvas < 1);
  assert.ok(PERF.balanced.detail < PERF.best.detail);
});

test('an unknown quality setting is ignored', () => {
  assert.equal(mergeConfig({ perf: 'ludicrous' }).perf, mergeConfig({}).perf);
});

test('a screen with no mapping has no pins or bows', () => {
  const settings = mergeConfig({}), name = rigNames(settings)[0];
  assert.equal(pinsOf(settings, name), null);
  assert.equal(bowsOf(settings, name), null);
});

test('the middle of an unmapped, unturned screen is the middle of its picture', () => {
  const settings = mergeConfig({}), name = rigNames(settings)[0];
  const st = screenCoordsAt(settings, name, 0.5, 0.5);
  assert.ok(close(st[0], 0.5) && close(st[1], 0.5));
});

test('mapping has four corners and the same number of handles on every edge', () => {
  const map = {};
  assert.equal(mapHandles(map).length, 4 + 4 * BOW_POINTS);
});

test('dragging a corner moves that corner', () => {
  const map = { pins: DEFAULT_PINS.map((p) => p.slice()) };
  moveMapHandle(map, 0, [0.1, 0.8]);
  const corner = mapHandles(map)[0];
  assert.ok(close(corner[0], 0.1) && close(corner[1], 0.8));
});

test('dragging an edge handle leaves the corners where they were', () => {
  const map = { pins: DEFAULT_PINS.map((p) => p.slice()) };
  const before = mapHandles(map).slice(0, 4).map((p) => p.slice());
  moveMapHandle(map, 4, [0.2, 0.9]);
  assert.deepEqual(mapHandles(map).slice(0, 4), before);
  assert.ok(map.bows, 'the edge now has a curve');
  const handle = mapHandles(map)[4];
  assert.ok(close(handle[0], 0.2, 1e-3) && close(handle[1], 0.9, 1e-3), 'the handle sits where it was dropped');
});

test('a point bent by the mapping can be found again', () => {
  const bows = flatBows();
  bows[0][2] = [0, 0.08]; bows[1][1] = [0.05, 0];
  const pins = [[0.02, 0], [1, 0.03], [0.97, 1], [0, 0.96]];
  for (const [u, v] of [[0.5, 0.5], [0.1, 0.9], [0.8, 0.2], [0.33, 0.66]]) {
    const back = patchInverse(patchPoint(pins, bows, u, v), pins, bows);
    assert.ok(close(back[0], u, 1e-4) && close(back[1], v, 1e-4), `(${u}, ${v}) came back as (${back})`);
  }
});

test('an edge curve from version 1.7.0 keeps its shape', () => {
  const settings = mergeConfig({ map: { floor: { bows: [[0, 0.1], [0, 0], [0, 0], [0, 0]] } } });
  const edge = settings.map.floor.bows[0];
  assert.equal(edge.length, BOW_POINTS);
  const middle = edge[(BOW_POINTS - 1) / 2];
  assert.ok(close(middle[1], 0.1, 0.01), 'the middle of the edge is still pulled out by the same amount');
  assert.ok(edge[0][1] > 0 && edge[0][1] < middle[1], 'and the curve falls away towards the corners');
});

test('an edge curve saved with three handles keeps its shape', () => {
  const old = [[[0, 0.05], [0, 0.08], [0, 0.02]], [[0, 0], [0, 0], [0, 0]], [[0, 0], [0, 0], [0, 0]], [[0, 0], [0, 0], [0, 0]]];
  const settings = mergeConfig({ map: { floor: { pins: DEFAULT_PINS, bows: old } } });
  let worst = 0;
  for (let t = 0; t <= 1.0001; t += 0.02) {
    const was = patchPoint(DEFAULT_PINS, old, t, 0), now = patchPoint(DEFAULT_PINS, settings.map.floor.bows, t, 0);
    worst = Math.max(worst, Math.hypot(was[0] - now[0], was[1] - now[1]));
  }
  assert.ok(worst < 0.006, `the edge moved by at most ${worst.toFixed(4)} of the display`);
});

test('the outline of a mapping is a closed loop through its corners', () => {
  const map = { pins: DEFAULT_PINS.map((p) => p.slice()) };
  const outline = patchOutline(map, 8);
  assert.equal(outline.length % 4, 0);
  assert.deepEqual(outline[0].map((x) => Math.round(x * 1000)), mapHandles(map)[0].map((x) => Math.round(x * 1000)));
});

test('saved settings that are missing or wrong fall back to safe values', () => {
  const fresh = mergeConfig({});
  assert.deepEqual([fresh.canvasMouse, fresh.cueTrans, fresh.lookMode, fresh.ytQuality, fresh.updateAuto, fresh.cueSteps, fresh.cueDur],
    ['interact', 'fade', 'capture', 'hd2160', true, 1, 0.8]);
  const odd = mergeConfig({ canvasMouse: 'sideways', cueTrans: 'cut', lookMode: 'drag', ytQuality: 'hd1080', updateAuto: false, cueSteps: 500, cueDur: -2, showStats: 1, cueAuto: 'x' });
  assert.deepEqual([odd.canvasMouse, odd.cueTrans, odd.lookMode, odd.ytQuality, odd.updateAuto, odd.cueSteps, odd.cueDur, odd.showStats, odd.cueAuto],
    ['interact', 'cut', 'drag', 'hd1080', false, 99, 0.8, true, 0]);
});

test('layers and library items saved with the old cube names get the volume names', () => {
  assert.deepEqual(fromOlderNames({ type: 'cube', src: 'cube/Starfall Lake.html' }), { type: 'volume', src: 'volume/Starfall Lake.html' });
  assert.deepEqual(fromOlderNames({ id: 'cube/A.html', kind: 'cube', folder: 'cube' }), { id: 'volume/A.html', kind: 'volume', folder: 'volume' });
  assert.deepEqual(fromOlderNames({ type: 'flat', src: 'flat/cube/x.png' }), { type: 'flat', src: 'flat/cube/x.png' });
});
