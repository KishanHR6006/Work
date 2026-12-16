import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePack, buildIndex, search } from '../src/lib/kb.js';

const pack = {
  version: 1,
  generated: '2026-12-15T09:00:00Z',
  account: 'someone@example.com',
  facts: [
    { id: 'f1', topic: 'Safety', text: 'SOS alerts the command centre and transport desk together.', source: { type: 'email', title: 'SOS SOP' } },
    { id: 'f2', topic: 'Integrations', text: 'Roster sync with SuccessFactors and Workday via nightly file or API.', source: { type: 'doc', title: 'Integration Guide' } },
    { id: 'f3', topic: 'Billing', text: 'Billing per trip or per km with a monthly invoice.', source: { type: 'email', title: 'Billing model' } },
  ],
  meetings: [],
};

test('validatePack accepts a good pack and fills defaults', () => {
  const p = validatePack(structuredClone(pack));
  assert.equal(p.facts.length, 3);
  assert.deepEqual(p.meetings, []);
});

test('validatePack rejects junk with a readable error', () => {
  assert.throws(() => validatePack({ hello: 1 }), /facts/);
  assert.throws(() => validatePack({ version: 1, facts: [{ id: 'x' }] }), /text/);
});

test('search ranks the relevant fact first', () => {
  const idx = buildIndex(pack.facts);
  const hits = search(idx, 'How does SOS escalation work at night?', 2);
  assert.equal(hits[0].id, 'f1');
  assert.equal(search(idx, 'do you integrate with workday', 1)[0].id, 'f2');
  assert.equal(search(idx, 'per km billing', 1)[0].id, 'f3');
});

test('search returns nothing for unrelated words', () => {
  const idx = buildIndex(pack.facts);
  assert.equal(search(idx, 'banana spaceship', 3).length, 0);
});
