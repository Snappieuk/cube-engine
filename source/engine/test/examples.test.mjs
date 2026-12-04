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
