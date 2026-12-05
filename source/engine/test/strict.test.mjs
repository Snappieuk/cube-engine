// The stricter rules the website already meets: short functions, simple branches, names of two letters or more.
// The engine does not meet them everywhere yet. This test counts what is left and fails if any count goes up,
// so new code has to meet them and old code can only get better. When a count goes down, lower it in
// strict-baseline.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { ESLint } = createRequire(import.meta.url)('eslint');

const STRICT_RULES = {
  'max-lines-per-function': ['error', { max: 60, skipComments: true, skipBlankLines: true }],
  complexity: ['error', 15],
  'max-depth': ['error', 4],
  'max-params': ['error', 5],
  'no-nested-ternary': 'error',
  // properties: 'never' because field names in saved files and messages (a rect's w and h, a message's t) are a format, not a variable
  'id-length': ['error', { min: 2, properties: 'never', exceptions: ['i', 'j', 'k', 'x', 'y', 'z', 'u', 'v', 'a', 'b', '_', '$'] }],
};

test('the strict rules are broken no more often than before', async () => {
  const eslint = new ESLint({ useEslintrc: false, overrideConfig: { parserOptions: { ecmaVersion: 2022, sourceType: 'module' }, rules: STRICT_RULES } });
  const counts = Object.fromEntries(Object.keys(STRICT_RULES).map((rule) => [rule, 0]));
  for (const file of await eslint.lintFiles(['src'])) for (const message of file.messages) counts[message.ruleId] += 1;
  const baseline = JSON.parse(fs.readFileSync(new URL('./strict-baseline.json', import.meta.url), 'utf8'));
  for (const [rule, count] of Object.entries(counts)) {
    assert.ok(count <= baseline[rule], `${rule}: ${count} places now, ${baseline[rule]} allowed. New code has to meet this rule.`);
  }
});
