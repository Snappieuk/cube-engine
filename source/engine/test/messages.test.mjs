// The list of messages in src/messages.js must match what the code sends.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MESSAGES } from '../src/messages.js';

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sourceFiles(path.join(dir, entry.name))
    : entry.name.endsWith('.js') ? [path.join(dir, entry.name)] : []));
}

function messagesSent() {
  const sent = new Map();   // name -> the sides that send it
  for (const file of sourceFiles('src')) {
    const side = file.includes(`${path.sep}control${path.sep}`) ? 'control' : file.includes(`${path.sep}output${path.sep}`) ? 'canvas' : null;
    if (!side) continue;
    for (const match of fs.readFileSync(file, 'utf8').matchAll(/postMessage\(\{\s*t: '(\w+)'/g)) {
      if (!sent.has(match[1])) sent.set(match[1], new Set());
      sent.get(match[1]).add(side);
    }
  }
  return sent;
}

test('every message sent is in the list, from the side the list says', () => {
  const sent = messagesSent();
  for (const [name, sides] of sent) {
    assert.ok(MESSAGES[name], `"${name}" is sent but is not in src/messages.js`);
    const from = sides.size === 2 ? 'both' : [...sides][0];
    assert.equal(MESSAGES[name].from, from, `"${name}" is sent from ${from}`);
  }
});

test('every message in the list is sent somewhere', () => {
  const sent = messagesSent();
  for (const name of Object.keys(MESSAGES)) assert.ok(sent.has(name), `"${name}" is listed but never sent`);
});
