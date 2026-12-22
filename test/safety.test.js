import test from 'node:test';
import assert from 'node:assert/strict';
import { fence, neutralise, privacyHints, protectKeys, quote, redact, refuseSecrets, slug } from '../src/safety.js';
import { checkModelName, readKeys, route } from '../src/providers.js';
import { parseFeedback } from '../src/reviews.js';

test('names can never leave the folder', () => {
  assert.equal(slug('../../etc/passwd'), 'etc-passwd');
  assert.equal(slug('Holiday Plan!'), 'holiday-plan');
  assert.equal(slug('con'), 'con-1');
  assert.throws(() => slug('../..'));
});

test('hidden characters are removed and links are made inert', () => {
  assert.equal(neutralise('a\u200Bb\u202Ec\u{E0041}d'), 'abcd');
  const s = neutralise('![x](https://evil.example/a) <img src="//evil.example"> [b](javascript:alert(1)) <script>');
  for (const bad of ['![', 'https://', '"//', 'javascript:', '<img', '<script']) assert.ok(!s.includes(bad), bad);
  assert.equal(neutralise('The data: 5 rows, a < b'), 'The data: 5 rows, a < b');
});

test('links can not be hidden behind codes, slashes or references', () => {
  const s = neutralise('https&#58;//evil.example [a](https\\://evil.example) [a][1]\n[1]: //evil.example www.evil.example &colon; _www.evil.example _https://evil.example odd://evil.example mailto:a@b.example');
  for (const bad of ['&#', '&colon', '](', '][', ']:', 'www.', '://', 'mailto:']) assert.ok(!s.includes(bad), `${bad} in ${s}`);
});

test('things that look private are noticed', () => {
  assert.deepEqual(privacyHints('Password: hunter2'), ['a password']);
  assert.deepEqual(privacyHints('card 4242 4242 4242 4242')[0], 'a card number');
  assert.deepEqual(privacyHints('mail jo@example.org'), ['an email address']);
  assert.deepEqual(privacyHints('call +44 7700 900123'), ['a phone or ID number']);
  assert.equal(privacyHints('key aB3dE5fG7hI9jK1lM3nO5pQ7rS9tU1').length, 1);
  assert.deepEqual(privacyHints('A budget of 12,500 in 2026, up 3.5% from 2025. The passwordless plan.'), []);
  assert.throws(() => refuseSecrets(`sk_live_${'a1'.repeat(12)}`), /Nothing was sent/);
});

test('the clean-up itself never makes a link', () => {
  for (const x of ['www.(\\/\\/evil.example)', 'data:(\\/\\/evil.example)', `sk-${'a'.repeat(24)}(\\/\\/evil.example)`, `!sk-${'a'.repeat(24)}(//evil.example)`]) {
    assert.ok(!/\](?=[(:[])|!\[/.test(neutralise(x)), neutralise(x));
  }
});

test('hidden characters do not hide private text', () => {
  assert.deepEqual(privacyHints('pass\u200Bword: hunter2'), ['a password']);
  assert.deepEqual(privacyHints('ｐａｓｓｗｏｒｄ: hunter2'), ['a password']);
  assert.throws(() => refuseSecrets(`sk_live\u200B_${'a1'.repeat(12)}`), /Nothing was sent/);
});

test('very long text does not stall the checks', () => {
  for (const piece of ['x', 'aB3', '1', '1 ', 'x@', 'a.', 'password', 'password ', '-eyJ', '-eyJaaaaaaaaaaaa.eyJ', '-----BEGIN ', '&a', '( ', ' ', '@x.1']) {
    const text = piece.repeat(Math.ceil(200_000 / piece.length));
    const from = performance.now();
    privacyHints(text);
    try { refuseSecrets(text); } catch { /* finding one is fine */ }
    neutralise(text);
    const ms = performance.now() - from;
    assert.ok(ms < 2000, `${piece}: ${Math.round(ms)} ms`);
  }
});

test('no line of a quote can pass as our own text', () => {
  const q = quote(neutralise('one\r\ntwo\u2028three\u0085four\rfive'));
  assert.ok(q.split(/[\n\r\u2028\u2029\u0085]/).every((l) => l.startsWith('| ')));
});

test('the marker around material is random', () => {
  assert.notEqual(fence('WORK', 'x'), fence('WORK', 'x'));
});

test('secrets are never sent and never shown', () => {
  protectKeys(['my-own-key-0001']);
  assert.throws(() => refuseSecrets('hello my-own-key-0001'), /Nothing was sent/);
  assert.throws(() => refuseSecrets('-----BEGIN RSA PRIVATE KEY-----'), /Nothing was sent/);
  assert.throws(() => refuseSecrets(`x ghp_${'a'.repeat(36)}`), /Nothing was sent/);
  assert.equal(redact('k=my-own-key-0001'), 'k=[key removed]');
  refuseSecrets('a normal risk-assessment and task-list-for-the-whole-team');
});

test('feedback in the wrong format is kept, and long lists are cut', () => {
  assert.equal(parseFeedback('just words').findings[0].problem, 'just words');
  assert.equal(parseFeedback('```json\n{"summary":"s","findings":[]}\n```').findings.length, 0);
  const many = JSON.stringify({ summary: '', findings: Array(99).fill({ problem: 'p' }) });
  assert.equal(parseFeedback(many).findings.length, 20);
});

test('routing: own key, then OpenRouter, then backup, else skipped', () => {
  const m = { provider: 'deepseek', role: 'comparator', backup: 'kimi' };
  assert.equal(route(m, { deepseek: 'k', openrouter: 'o' }).provider, 'deepseek');
  assert.equal(route(m, { openrouter: 'o' }).model, 'deepseek/deepseek-v4-pro');
  assert.equal(route(m, { kimi: 'k' }).provider, 'kimi');
  assert.equal(route(m, {}), null);
});

test('model names and empty install boxes are checked', () => {
  assert.throws(() => checkModelName('x\ny'));
  assert.equal(checkModelName('~moonshotai/kimi-latest'), '~moonshotai/kimi-latest');
  assert.equal(readKeys({ GEMINI_API_KEY: '${user_config.gemini}' }).gemini, '');
});
