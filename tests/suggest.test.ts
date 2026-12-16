import test from 'node:test';
import assert from 'node:assert/strict';
import { draftFromGuided, emptyGuidedAnswers, suggestNames } from '../src/lib/drafter.ts';

test('name and role suggestions skip filler like "step by step"', () => {
  const a = { ...emptyGuidedAnswers(), helpWith: 'Help me revise GCSE algebra step by step' };
  const names = suggestNames(a);
  assert.ok(names.length >= 2);
  assert.ok(names.every((n) => !/step/i.test(n)), names.join(', '));
  assert.match(names[0], /algebra/i);
  const cfg = draftFromGuided({ ...a, name: 'Algebra Guide' });
  assert.match(cfg.role, /algebra/i);
  assert.doesNotMatch(cfg.role, /step/i);
});

test('with nothing to go on, suggestions are generic and within the name limits', () => {
  const names = suggestNames({ helpWith: 'help me', audience: '' });
  assert.ok(names.length >= 2 && names.length <= 5);
});
