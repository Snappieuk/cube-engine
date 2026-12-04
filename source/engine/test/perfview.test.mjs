// The performance log: which seconds count as slow, and what the log notes along the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPerformanceLog, isSlow, softwareDrawn } from '../src/perfview.js';

const sample = (over = {}) => ({ n: 1, at: 1, offered: 60, drawn: 60, longestWait: 17, processor: 1, card: 4, videoDrops: 0, videoFrames: 0, showing: 'nothing', lost: 0, ...over });
const status = (stats) => ({ render: [1920, 1080], perf: 'balanced', gpu: 'Test card', stats });

test('a smooth second is not slow', () => assert.equal(isSlow(sample()), false));
test('few offered frames, a long wait, a slow card and dropped video are each slow', () => {
  assert.ok(isSlow(sample({ offered: 12 })));
  assert.ok(isSlow(sample({ longestWait: 400 })));
  assert.ok(isSlow(sample({ card: 80 })));
  assert.ok(isSlow(sample({ videoDrops: 20 })));
});
test('a card that cannot be timed does not count as slow', () => assert.equal(isSlow(sample({ card: null })), false));

test('the first sample notes that the canvas opened and what is showing', () => {
  const log = createPerformanceLog();
  assert.equal(log.add(status(sample())), true);
  const notes = log.rows.filter((row) => row.kind === 'note').map((row) => row.text);
  assert.ok(notes.some((text) => text.startsWith('Canvas opened')));
  assert.ok(notes.some((text) => text.startsWith('Showing')));
});
test('the same sample is only logged once', () => {
  const log = createPerformanceLog(), first = status(sample());
  log.add(first);
  assert.equal(log.add(first), false);
});
test('a change of content is noted', () => {
  const log = createPerformanceLog();
  log.add(status(sample()));
  log.add(status(sample({ n: 2, at: 2, showing: 'video 1920×1080' })));
  assert.equal(log.rows.at(-2).text, 'Showing video 1920×1080');
});
test('closing the canvas is noted once, and the next sample counts as a new canvas', () => {
  const log = createPerformanceLog();
  log.add(status(sample()));
  log.closed(); log.closed();
  assert.equal(log.rows.filter((row) => row.text === 'Canvas closed').length, 1);
  assert.equal(log.latest(), null);
  log.add(status(sample({ n: 2, at: 2 })));
  assert.equal(log.rows.filter((row) => row.kind === 'note' && row.text.startsWith('Canvas opened')).length, 2);
});
test('software drawing is recognised by its name', () => {
  assert.ok(softwareDrawn('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))'));
  assert.equal(softwareDrawn('ANGLE (NVIDIA, NVIDIA GeForce RTX 4060)'), false);
});
