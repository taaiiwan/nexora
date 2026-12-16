import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, initials, plural, timeAgo, titleFromMessage, truncate } from '../src/lib/format.ts';

test('plural', () => {
  assert.equal(plural(1, 'Nexoran'), '1 Nexoran');
  assert.equal(plural(0, 'Nexoran'), '0 Nexorans');
  assert.equal(plural(2, 'person', 'people'), '2 people');
  assert.equal(plural(1234, 'message'), '1,234 messages');
});

test('truncate cuts at a word and adds an ellipsis only when needed', () => {
  assert.equal(truncate('short', 10), 'short');
  const t = truncate('The quick brown fox jumps over the lazy dog', 20);
  assert.ok(t.endsWith('…') && t.length <= 20, t);
  assert.ok(!t.includes('jumps'), t);
  assert.equal(truncate('x'.repeat(30), 10), 'x'.repeat(9) + '…');
});

test('titleFromMessage uses the first non-empty line', () => {
  assert.equal(titleFromMessage('\n\n  Hello   there  \nsecond line'), 'Hello there');
  assert.equal(titleFromMessage('   \n  '), 'New conversation');
  assert.ok(titleFromMessage('y'.repeat(300)).length <= 80);
});

test('timeAgo', () => {
  const now = Date.UTC(2026, 10, 21, 12, 0, 0);
  const ago = (ms: number) => timeAgo(now - ms, now);
  assert.equal(ago(10_000), 'just now');
  assert.equal(ago(5 * 60_000), '5 min ago');
  assert.equal(ago(60 * 60_000), '1 hour ago');
  assert.equal(ago(3 * 3_600_000), '3 hours ago');
  assert.equal(ago(26 * 3_600_000), 'yesterday');
  assert.equal(ago(4 * 86_400_000), '4 days ago');
  assert.equal(ago(30 * 86_400_000), formatDate(now - 30 * 86_400_000));
  assert.equal(timeAgo('not a date', now), '');
});

test('formatDate and initials', () => {
  assert.equal(formatDate(Date.UTC(2026, 10, 21, 12)), '21 Nov 2026');
  assert.equal(formatDate('nope'), '');
  assert.equal(initials('Ada Lovelace'), 'AL');
  assert.equal(initials('  plato '), 'P');
  assert.equal(initials(''), '');
});
