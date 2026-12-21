/**
 * Proves the three Bitbucket calls the whole revert feature rests on, before
 * any Forge code depends on them:
 *
 *   1. read recent commits on main
 *   2. read which files a commit changed
 *   3. create a commit on a NEW branch with `branch` + `parents`
 *   4. open a pull request from that branch
 *
 * Steps 3 and 4 are the ones the docs were vague about. If they fail, we need
 * to know now, not at 4pm.
 *
 * Run:
 *   BB_WORKSPACE=yourworkspace BB_REPO=fixloop-demo-shop BB_TOKEN=xxxx \
 *     node scripts/spike-bitbucket.mjs
 *
 * It writes a throwaway branch and PR, and prints links so you can delete both.
 */

const WS = process.env.BB_WORKSPACE;
const REPO = process.env.BB_REPO;
const TOKEN = process.env.BB_TOKEN;
const MAIN = process.env.BB_MAIN ?? 'main';

if (!WS || !REPO || !TOKEN) {
  console.error('Set BB_WORKSPACE, BB_REPO and BB_TOKEN first.');
  process.exit(1);
}

const API = `https://api.bitbucket.org/2.0/repositories/${WS}/${REPO}`;
const auth = { Authorization: `Bearer ${TOKEN}` };

async function get(path) {
  const res = await fetch(`${API}${path}`, { headers: auth });
  const text = await res.text();
  if (!res.ok) throw new Error(`GET ${path} -> ${res.status}\n${text.slice(0, 500)}`);
  return JSON.parse(text);
}

const step = (n, what) => console.log(`\n${n}. ${what}`);

try {
  step(1, `Reading the last 5 commits on ${MAIN}`);
  const commits = await get(`/commits/${MAIN}?pagelen=5`);
  const head = commits.values[0];
  if (!head) throw new Error('No commits found. Push at least one commit to the repo first.');
  for (const c of commits.values) {
    console.log(`   ${c.hash.slice(0, 7)}  ${c.message.split('\n')[0].slice(0, 60)}`);
  }

  step(2, `Reading the files changed by ${head.hash.slice(0, 7)}`);
  const diff = await get(`/diffstat/${head.hash}?pagelen=50`);
  for (const d of diff.values) {
    const p = d.new?.path ?? d.old?.path;
    console.log(`   ${d.status.padEnd(8)} ${p}  +${d.lines_added}/-${d.lines_removed}`);
  }
  console.log(`   parent: ${head.parents?.[0]?.hash?.slice(0, 7) ?? '(none)'}`);

  // The part the docs were unclear about: does POST /src accept `branch` and
  // `parents` together, and will it create the branch?
  const branch = `fixloop-spike-${Date.now()}`;
  step(3, `Creating a commit on a new branch ${branch} with parents=${head.hash.slice(0, 7)}`);
  const form = new FormData();
  form.set('message', 'Fixloop spike: prove POST /src can make a branch');
  form.set('branch', branch);
  form.set('parents', head.hash);
  form.set('SPIKE.md', 'Written by the Fixloop spike. Safe to delete.\n');

  const srcRes = await fetch(`${API}/src`, { method: 'POST', headers: auth, body: form });
  const srcBody = await srcRes.text();
  if (!srcRes.ok) {
    throw new Error(
      `POST /src -> ${srcRes.status}\n${srcBody.slice(0, 800)}\n\n` +
      'FALLBACK (per the plan): create the branch first with\n' +
      `  POST ${API}/refs/branches  {"name":"<branch>","target":{"hash":"${head.hash}"}}\n` +
      'then POST /src with branch set and parents left out.',
    );
  }
  console.log('   commit created');

  step(4, `Opening a pull request ${branch} -> ${MAIN}`);
  const prRes = await fetch(`${API}/pullrequests`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Fixloop spike: delete me',
      description: 'Opened by the spike script to prove the API works. Close and delete.',
      source: { branch: { name: branch } },
      destination: { branch: { name: MAIN } },
    }),
  });
  const prBody = await prRes.text();
  if (!prRes.ok) throw new Error(`POST /pullrequests -> ${prRes.status}\n${prBody.slice(0, 800)}`);
  const pr = JSON.parse(prBody);

  console.log(`   PR #${pr.id} open: ${pr.links.html.href}`);
  console.log('\nAll four calls work. The revert feature is buildable as planned.');
  console.log('Clean up: decline that PR and delete the branch:');
  console.log(`   https://bitbucket.org/${WS}/${REPO}/branch/${branch}`);
} catch (err) {
  console.error(`\nSPIKE FAILED\n${err.message}`);
  process.exit(1);
}
