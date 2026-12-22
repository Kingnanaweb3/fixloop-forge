import assert from 'node:assert/strict';
import { rankSuspects, pathsInText, keywordsInText } from '../src/suspects.js';

// The seeded history from the build plan. Dates are spread so that timing is
// the thing that separates two commits touching the same file.
const INCIDENT = '2026-12-21T12:00:00Z';
const COMMITS = [
  { hash: 'aaaaaaa', message: 'Initial shop', author: 'kay', date: '2026-12-20T06:00:00Z',
    files: [{ path: 'src/checkout/total.js', lines: 40 }, { path: 'src/auth/login.js', lines: 30 },
            { path: 'src/ui/styles.css', lines: 20 }, { path: 'README.md', lines: 10 }] },
  { hash: 'bbbbbbb', message: 'Add discount codes to checkout', author: 'kay', date: '2026-12-20T07:30:00Z',
    files: [{ path: 'src/checkout/total.js', lines: 25 }] },
  { hash: 'ccccccc', message: 'Tidy README', author: 'kay', date: '2026-12-20T09:00:00Z',
    files: [{ path: 'README.md', lines: 6 }] },
  { hash: 'ddddddd', message: 'Session timeout from env', author: 'kay', date: '2026-12-21T07:00:00Z',
    files: [{ path: 'src/auth/login.js', lines: 8 }, { path: '.env.example', lines: 2 }] },
  { hash: 'eeeeeee', message: 'Update button colours', author: 'kay', date: '2026-12-21T08:00:00Z',
    files: [{ path: 'src/ui/styles.css', lines: 12 }] },
  { hash: 'fffffff', message: 'Refactor price rounding in totals', author: 'kay', date: '2026-12-21T09:00:00Z',
    files: [{ path: 'src/checkout/total.js', lines: 14 }] },
  { hash: 'ggggggg', message: 'Add tests for login copy', author: 'kay', date: '2026-12-21T10:00:00Z',
    files: [{ path: 'test/login-copy.test.js', lines: 30 }] },
  { hash: 'hhhhhhh', message: 'Fix typo in footer', author: 'kay', date: '2026-12-21T11:00:00Z',
    files: [{ path: 'src/ui/styles.css', lines: 2 }] },
];

const SHOP_1 = {
  summary: 'Checkout broken, totals show NaN',
  description: 'TypeError at src/checkout/total.js:18 total.toFixed is not a function',
  incidentStartedAt: INCIDENT,
};
const SHOP_2 = {
  summary: 'Users logged out immediately after login',
  description: 'Every session expires as soon as you sign in. Started this morning.',
  incidentStartedAt: INCIDENT,
};

let failures = 0;
const check = (name, fn) => {
  try { fn(); console.log(`  pass  ${name}`); }
  catch (e) { failures += 1; console.log(`  FAIL  ${name}\n        ${e.message}`); }
};

console.log('suspects');

check('pulls the file out of a stack trace line', () => {
  assert.deepEqual(pathsInText(SHOP_1.description), ['src/checkout/total.js']);
});

check('only picks up words the ticket really uses', () => {
  const words = keywordsInText(`${SHOP_2.summary} ${SHOP_2.description}`);
  assert.ok(words.includes('login'));
  assert.ok(words.includes('session'));
  assert.ok(!words.includes('checkout'));
});

check('a stack trace beats an older commit to the same file', () => {
  // Same history, ticket raised weeks later: still the last change to the file.
  const late = rankSuspects(
    { summary: 'Checkout broken, totals show NaN',
      description: 'TypeError at src/checkout/total.js:7 total.toFixed is not a function',
      incidentStartedAt: '2027-01-06T10:00:00Z' }, COMMITS).ranked[0];
  assert.match(late.message, /rounding/i);
  const { ranked, clear } = rankSuspects(SHOP_1, COMMITS);
  assert.equal(clear, true);
  assert.equal(ranked[0].hash, 'fffffff', `top was ${ranked[0].hash}`);
  // The older commit to the same file should be second: same file evidence,
  // worse timing. That is the discrimination we are claiming works.
  assert.equal(ranked[1].hash, 'bbbbbbb', `runner-up was ${ranked[1].hash}`);
});

check('finds the right commit from words alone, with no stack trace', () => {
  const { ranked, clear } = rankSuspects(SHOP_2, COMMITS);
  assert.equal(clear, true);
  assert.equal(ranked[0].hash, 'ddddddd', `top was ${ranked[0].hash}`);
});

check('a test-only commit is pushed down even when it matches words', () => {
  const { ranked } = rankSuspects(SHOP_2, COMMITS);
  const tests = ranked.find((c) => c.hash === 'ggggggg');
  assert.ok(tests.score < ranked[0].score, 'test commit outscored the real one');
  assert.ok(tests.reasons.some((r) => r.includes('-30')));
});

check('a commit landing after the incident earns no timing points', () => {
  const after = [{ hash: 'zzzzzzz', message: 'checkout tweak', author: 'kay',
    date: '2026-12-21T13:00:00Z', files: [{ path: 'src/checkout/total.js', lines: 5 }] }];
  const { ranked } = rankSuspects(SHOP_1, after);
  assert.ok(ranked[0].reasons.some((r) => r.includes('after the incident')));
});

check('says so rather than guessing when nothing scores', () => {
  const unrelated = [{ hash: 'qqqqqqq', message: 'bump copyright year', author: 'kay',
    date: '2026-12-19T09:00:00Z', files: [{ path: 'LICENSE', lines: 1 }] }];
  const { clear } = rankSuspects(SHOP_1, unrelated);
  assert.equal(clear, false);
});

check('every score carries its reasons, so the panel can show evidence', () => {
  const { ranked } = rankSuspects(SHOP_1, COMMITS);
  assert.ok(ranked[0].reasons.length >= 2);
});

console.log(failures === 0 ? '\nall suspect tests pass' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
