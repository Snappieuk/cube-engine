// Every visual example in the node editor builds into a network the graph runner can use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES, exampleGraph } from '../src/examples.js';
import { OPS, defaultsOf, freshName } from '../src/ops.js';

for (const [name, description, make] of EXAMPLES) {
  test(`example "${name}" builds`, () => {
    assert.ok(description.length > 20, 'it has a description');
    const graph = exampleGraph(make(), defaultsOf, freshName);
    assert.ok(graph.nodes.length > 0);
    for (const node of graph.nodes) assert.ok(OPS[node.type], `"${node.type}" is a known box`);
  });
}
test('example names are all different', () => {
  const names = EXAMPLES.map(([name]) => name);
  assert.equal(new Set(names).size, names.length);
});

// The node editor's samples and the Visuals in Sample content are one collection. src/examples.js is where each is
// written, and samples/visuals in the repo holds the same networks as files for the Content tab to download.
import fs from 'node:fs';
const SAMPLES = '../../samples/';
const listed = JSON.parse(fs.readFileSync(SAMPLES + 'index.json', 'utf8')).items.filter((item) => item.kind === 'visual');

test('Sample content lists exactly the visuals the node editor offers', () => {
  assert.deepEqual(listed.map((item) => item.name).sort(), EXAMPLES.map(([name]) => name).sort());
});

for (const [name, description, make] of EXAMPLES) {
  test(`the sample file for "${name}" holds the same network`, () => {
    const saved = JSON.parse(fs.readFileSync(`${SAMPLES}visuals/${name}.cubenodes`, 'utf8'));
    assert.equal(saved.description, description);
    assert.deepEqual(saved.graph, JSON.parse(JSON.stringify(exampleGraph(make(), defaultsOf, freshName))));
  });
}
