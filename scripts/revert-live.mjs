/**
 * Runs a real revert against the seeded repo: finds the suspect for SHOP-1,
 * checks it is safe, and opens an actual pull request.
 *
 *   GH_TOKEN=$(gh auth token) node scripts/revert-live.mjs
 *
 * Prints the PR link. Close it and delete the branch between takes.
 */
import { gitHost } from '../src/github.js';
import { rankSuspects } from '../src/suspects.js';
import { openRevert, safetyCheck } from '../src/revert.js';

const host = gitHost({
  owner: process.env.GH_OWNER ?? 'Kingnanaweb3',
  repo: process.env.GH_REPO ?? 'fixloop-demo-shop',
  token: process.env.GH_TOKEN,
});

const ticket = {
  key: 'SHOP-1',
  summary: 'Checkout broken, totals show NaN',
  description: 'TypeError at src/checkout/total.js:7 total.toFixed is not a function',
  incidentStartedAt: new Date().toISOString(),
};

const commits = await host.recentCommits('main', 30);
const { ranked, clear } = rankSuspects(ticket, commits);
const suspect = ranked[0];

console.log(`Top suspect: ${suspect.hash.slice(0, 7)} ${suspect.message.split('\n')[0]} (clear=${clear})`);
for (const r of suspect.reasons) console.log(`   ${r}`);

const safety = safetyCheck(suspect, commits);
console.log(`\nSafety check: ${safety.safe ? 'SAFE' : 'REFUSED'} — ${safety.reason}`);
for (const c of safety.clashes) console.log(`   blocked by ${c}`);
if (!safety.safe) process.exit(0);

console.log('\nOpening the revert pull request...');
const result = await openRevert({
  host, suspect, commits,
  issueKey: ticket.key,
  evidence: suspect.reasons,
});

if (!result.opened) {
  console.log(`Not opened: ${result.reason}`);
  process.exit(1);
}
console.log(`   branch ${result.branch}`);
console.log(`   files put back: ${result.files.join(', ')}`);
console.log(`   PR #${result.number}: ${result.url}`);
console.log('\nNothing was merged. That is the point.');
