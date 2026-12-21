import assert from 'node:assert/strict';
import { safetyCheck } from '../src/revert.js';

const commit = (hash, message, paths) => ({
  hash, message, files: paths.map((p) => ({ path: p, status: 'modified' })),
});

// Newest first, as the API returns them.
const HISTORY = [
  commit('hhhhhhh', 'Fix typo in footer', ['src/ui/styles.css']),
  commit('ggggggg', 'Add tests for login copy', ['test/login-copy.test.js']),
  commit('fffffff', 'Refactor price rounding in totals', ['src/checkout/total.js']),
  commit('eeeeeee', 'Update button colours', ['src/ui/styles.css']),
  commit('ddddddd', 'Session timeout from env', ['src/auth/login.js', '.env.example']),
];

let failures = 0;
const check = (name, fn) => {
  try { fn(); console.log(`  pass  ${name}`); }
  catch (e) { failures += 1; console.log(`  FAIL  ${name}\n        ${e.message}`); }
};

console.log('revert safety');

check('allows a revert when nothing later touched those files', () => {
  const r = safetyCheck(HISTORY[2], HISTORY);
  assert.equal(r.safe, true);
});

check('refuses when a later commit changed the same file', () => {
  const r = safetyCheck(HISTORY[3], HISTORY);
  assert.equal(r.safe, false);
  assert.ok(r.reason.includes('later commit'));
  assert.ok(r.clashes.some((c) => c.includes('Fix typo in footer')));
});

check('names every clashing commit, not just the first', () => {
  const busy = [
    commit('zzz1111', 'Tweak totals again', ['src/checkout/total.js']),
    commit('zzz2222', 'And again', ['src/checkout/total.js']),
    ...HISTORY,
  ];
  const r = safetyCheck(busy.find((c) => c.hash === 'fffffff'), busy);
  assert.equal(r.safe, false);
  assert.equal(r.clashes.length, 2);
});

check('refuses a commit that has fallen out of recent history', () => {
  const r = safetyCheck(commit('oldoldo', 'Ancient', ['x.js']), HISTORY);
  assert.equal(r.safe, false);
  assert.ok(r.reason.includes('not in the recent history'));
});

console.log(failures === 0 ? '\nall revert tests pass' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
