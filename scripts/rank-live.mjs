/**
 * Runs the scorer against the real repo, with the two real ticket texts.
 * This is the claim the whole product rests on, checked on live data rather
 * than fixtures: two different tickets, two different top suspects, found
 * two different ways.
 *
 *   GH_TOKEN=$(gh auth token) node scripts/rank-live.mjs
 */
import { gitHost } from '../src/github.js';
import { rankSuspects } from '../src/suspects.js';

const host = gitHost({
  owner: process.env.GH_OWNER ?? 'Kingnanaweb3',
  repo: process.env.GH_REPO ?? 'fixloop-demo-shop',
  token: process.env.GH_TOKEN,
});

const TICKETS = [
  {
    key: 'SHOP-1',
    summary: 'Checkout broken, totals show NaN',
    description: 'TypeError at src/checkout/total.js:7 total.toFixed is not a function',
    expect: 'Refactor price rounding in totals',
  },
  {
    key: 'SHOP-2',
    summary: 'Users logged out immediately after login',
    description: 'Every session expires as soon as you sign in. No error in the console.',
    expect: 'Session timeout from env',
  },
];

const commits = await host.recentCommits('main', 30);
console.log(`Read ${commits.length} commits from the repo.\n`);

let wrong = 0;
for (const t of TICKETS) {
  const { ranked, clear } = rankSuspects({ ...t, incidentStartedAt: new Date().toISOString() }, commits);
  const top = ranked[0];
  const got = top.message.split('\n')[0];
  const ok = got === t.expect;
  if (!ok) wrong += 1;

  console.log(`${t.key}  ${t.summary}`);
  console.log(`  ${ok ? 'CORRECT' : 'WRONG'}  top suspect: ${top.hash.slice(0, 7)} ${got}  (score ${top.score}, clear=${clear})`);
  for (const r of top.reasons) console.log(`     ${r}`);
  const second = ranked[1];
  if (second) {
    console.log(`  runner-up: ${second.hash.slice(0, 7)} ${second.message.split('\n')[0]} (score ${second.score})`);
  }
  console.log();
}

console.log(wrong === 0
  ? 'Both tickets found the right commit on live data.'
  : `${wrong} ticket(s) picked the wrong commit.`);
process.exit(wrong === 0 ? 0 : 1);
