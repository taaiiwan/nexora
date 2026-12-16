import test from 'node:test';
import assert from 'node:assert/strict';
import { hrefFor, parseHash, routeToNext, safeNext, withNext } from '../src/app/route-table.ts';

test('every documented route resolves to its screen', () => {
  const cases: Array<[string, string, boolean]> = [
    ['#/', 'landing', false],
    ['', 'landing', false],
    ['#/signin', 'signin', false],
    ['#/signup', 'signup', false],
    ['#/explore', 'explore', false],
    ['#/explore/abc', 'listing', false],
    ['#/privacy', 'privacy', false],
    ['#/trust', 'trust', false],
    ['#/terms', 'terms', false],
    ['#/app', 'dashboard', true],
    ['#/app/nexorans', 'nexorans', true],
    ['#/app/nexorans/n1', 'chat', true],
    ['#/app/nexorans/n1/edit', 'edit', true],
    ['#/app/create', 'create', true],
    ['#/app/create/describe', 'describe', true],
    ['#/app/create/guided', 'guided', true],
    ['#/app/create/review', 'review', true],
    ['#/app/settings', 'settings', true],
  ];
  for (const [hash, name, auth] of cases) {
    const r = parseHash(hash);
    assert.equal(r.name, name, hash);
    assert.equal(r.auth, auth, hash);
  }
});

test('areas: only /app routes are in the app chrome', () => {
  assert.equal(parseHash('#/app/settings').area, 'app');
  assert.equal(parseHash('#/explore').area, 'public');
  assert.equal(parseHash('#/').area, 'public');
});

test('params are decoded and query strings parsed', () => {
  const r = parseHash('#/app/nexorans/a%20b?c=conv1&x=1');
  assert.equal(r.name, 'chat');
  assert.deepEqual(r.params, { id: 'a b' });
  assert.deepEqual(r.query, { c: 'conv1', x: '1' });
  assert.equal(r.path, '/app/nexorans/a%20b');
});

test('trailing slashes, case and stray separators do not matter; unknown paths are not found', () => {
  assert.equal(parseHash('#/App/Settings/').name, 'settings');
  assert.equal(parseHash('#//explore').name, 'explore');
  assert.equal(parseHash('#/nope').name, 'notfound');
  assert.equal(parseHash('#/app/nexorans/a/b/c').name, 'notfound');
  assert.equal(parseHash('#/app/nexorans/n1/edit').params.id, 'n1');
});

test('a malformed percent sequence does not throw', () => {
  assert.equal(parseHash('#/explore/%E0%A4%A').params.id, '%E0%A4%A');
});

test('safeNext only returns in-app paths that exist', () => {
  assert.equal(safeNext('/app/create'), '/app/create');
  assert.equal(safeNext('/app/nexorans/n1?c=2'), '/app/nexorans/n1?c=2');
  assert.equal(safeNext('//evil.example'), '/app');
  assert.equal(safeNext('https://evil.example'), '/app');
  assert.equal(safeNext('javascript:alert(1)'), '/app');
  assert.equal(safeNext('/does-not-exist'), '/app');
  assert.equal(safeNext(undefined), '/app');
  assert.equal(safeNext('', '/'), '/');
});

test('routeToNext and withNext round-trip', () => {
  const r = parseHash('#/app/nexorans/n1?c=abc');
  const next = routeToNext(r);
  assert.equal(next, '/app/nexorans/n1?c=abc');
  const url = withNext('/signin', next);
  assert.equal(url, '/signin?next=%2Fapp%2Fnexorans%2Fn1%3Fc%3Dabc');
  assert.equal(parseHash('#' + url).query.next, next);
  assert.equal(safeNext(parseHash('#' + url).query.next), next);
});

test('hrefFor adds the hash', () => {
  assert.equal(hrefFor('/app'), '#/app');
  assert.equal(hrefFor('app'), '#/app');
});
