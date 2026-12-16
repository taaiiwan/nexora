import test from 'node:test';
import assert from 'node:assert/strict';
import { memoryStorage } from '../src/lib/storage.ts';
import { STORAGE_KEYS } from '../src/lib/backend.ts';
import { draftFromGuided, emptyGuidedAnswers } from '../src/lib/drafter.ts';
import {
  clearDrafts,
  coerceAnswers,
  coerceConfig,
  guidedDraftHasProgress,
  readDescribeDraft,
  readGuidedDraft,
  readReviewDraft,
  writeDescribeDraft,
  writeGuidedDraft,
  writeReviewDraft,
} from '../src/lib/drafts.ts';
import { validateAssistantConfig } from '../src/lib/validation.ts';

test('describe draft round-trips and ignores junk', () => {
  const s = memoryStorage();
  assert.equal(readDescribeDraft(s), '');
  writeDescribeDraft(s, 'A patient tutor');
  assert.equal(readDescribeDraft(s), 'A patient tutor');
  s.setItem(STORAGE_KEYS.describeDraft, '{not json');
  assert.equal(readDescribeDraft(s), '');
  s.setItem(STORAGE_KEYS.describeDraft, JSON.stringify({ text: 42 }));
  assert.equal(readDescribeDraft(s), '');
  s.setItem(STORAGE_KEYS.describeDraft, JSON.stringify(['x']));
  assert.equal(readDescribeDraft(s), '');
});

test('guided draft keeps the step and answers, and repairs hand-edited data', () => {
  const s = memoryStorage();
  assert.equal(readGuidedDraft(s), null);
  const answers = { ...emptyGuidedAnswers(), helpWith: 'Help me revise algebra', name: 'Algebra Guide', tones: ['calm' as const] };
  writeGuidedDraft(s, { step: 3, answers });
  const back = readGuidedDraft(s);
  assert.equal(back?.step, 3);
  assert.equal(back?.answers.helpWith, 'Help me revise algebra');
  assert.deepEqual(back?.answers.tones, ['calm']);

  s.setItem(
    STORAGE_KEYS.guidedDraft,
    JSON.stringify({ step: 99, answers: { helpWith: 5, tones: ['calm', 'bogus', 'direct', 'formal', 'playful'], replyLength: 'epic', capabilities: ['quiz', 'teleport'], expertise: ['a', 3] } }),
  );
  const fixed = readGuidedDraft(s);
  assert.equal(fixed?.step, 1, 'an impossible step falls back to the first');
  assert.equal(fixed?.answers.helpWith, '');
  assert.deepEqual(fixed?.answers.tones, ['calm', 'direct', 'formal'], 'unknown tones are dropped and at most three are kept');
  assert.equal(fixed?.answers.replyLength, 'balanced');
  assert.deepEqual(fixed?.answers.capabilities, ['quiz']);
  assert.deepEqual(fixed?.answers.expertise, ['a']);
});

test('guidedDraftHasProgress only counts real progress', () => {
  assert.equal(guidedDraftHasProgress(null), false);
  assert.equal(guidedDraftHasProgress({ step: 1, answers: emptyGuidedAnswers() }), false);
  assert.equal(guidedDraftHasProgress({ step: 2, answers: emptyGuidedAnswers() }), true);
  assert.equal(guidedDraftHasProgress({ step: 1, answers: { ...emptyGuidedAnswers(), helpWith: ' x ' } }), true);
});

test('review draft always yields a complete config, and a full draft validates', () => {
  const s = memoryStorage();
  assert.equal(readReviewDraft(s), null);
  const config = draftFromGuided({ ...emptyGuidedAnswers(), helpWith: 'Help students revise GCSE algebra step by step', name: 'Algebra Guide' });
  writeReviewDraft(s, { source: 'guided', config });
  const back = readReviewDraft(s);
  assert.equal(back?.source, 'guided');
  assert.equal(validateAssistantConfig(back?.config).ok, true);

  s.setItem(STORAGE_KEYS.reviewDraft, JSON.stringify({ source: 'nonsense', config: { name: 7, personality: 'calm' } }));
  const odd = readReviewDraft(s);
  assert.equal(odd?.source, 'guided');
  assert.equal(odd?.config.name, '');
  assert.deepEqual(odd?.config.personality, ['friendly']);
  assert.equal(odd?.config.model.provider, 'default');

  s.setItem(STORAGE_KEYS.reviewDraft, JSON.stringify({ source: 'guided' }));
  assert.equal(readReviewDraft(s), null, 'a draft with no config is ignored');
});

test('a hand-edited draft cannot smuggle in an owner or other unknown fields', () => {
  const c = coerceConfig({ name: 'X', ownerId: 'someone-else', visibility: 'public', id: 'abc' }) as unknown as Record<string, unknown>;
  assert.equal('ownerId' in c, false);
  assert.equal('visibility' in c, false);
  assert.equal('id' in c, false);
  assert.equal('answers' in (coerceAnswers({ ownerId: 'x' }) as unknown as Record<string, unknown>), false);
});

test('clearDrafts removes only what it is asked to', () => {
  const s = memoryStorage();
  writeDescribeDraft(s, 'hello there, a long description');
  writeGuidedDraft(s, { step: 2, answers: emptyGuidedAnswers() });
  clearDrafts(s, ['guided']);
  assert.equal(readGuidedDraft(s), null);
  assert.equal(readDescribeDraft(s), 'hello there, a long description');
  clearDrafts(s);
  assert.equal(readDescribeDraft(s), '');
});
