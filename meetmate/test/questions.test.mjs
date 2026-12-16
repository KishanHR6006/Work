import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isQuestion, extractCitations } from '../src/lib/questions.js';

test('detects plain questions', () => {
  assert.ok(isQuestion('How does the SOS escalation work for night drops'));
  assert.ok(isQuestion('Can your system bill each vendor separately?'));
  assert.ok(isQuestion('Walk me through the go-live plan'));
  assert.ok(isQuestion('billing ka model kya hai?'));
  assert.ok(isQuestion('Aap kitna time lagate ho go live ke liye'));
});

test('ignores statements and short fillers', () => {
  assert.ok(!isQuestion('We currently run 40 routes across two sites.'));
  assert.ok(!isQuestion('Okay?'));
  assert.ok(!isQuestion('Right.'));
  assert.ok(!isQuestion(''));
});

test('extractCitations maps [n] to sources and strips markers', () => {
  const snippets = [{ source: { title: 'A' } }, { source: { title: 'B' } }];
  const r = extractCitations('Yes, nightly sync [2]. Escort sent [1][2].', snippets);
  assert.equal(r.text, 'Yes, nightly sync. Escort sent.');
  assert.deepEqual(r.sources.map((s) => s.title), ['B', 'A']);
});
