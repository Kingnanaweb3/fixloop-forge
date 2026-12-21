/**
 * Proves the four GitHub calls the revert feature rests on, before any Forge
 * code depends on them:
 *
 *   1. read recent commits on the default branch
 *   2. read which files a commit changed
 *   3. create a branch and commit a file onto it
 *   4. open a pull request from that branch
 *
 * Run:
 *   GH_OWNER=Kingnanaweb3 GH_REPO=fixloop-demo-shop GH_TOKEN=xxxx \
 *     node scripts/spike-github.mjs
 *
 * Writes a throwaway branch and PR, and prints links so you can delete both.
 */

const OWNER = process.env.GH_OWNER;
const REPO = process.env.GH_REPO;
const TOKEN = process.env.GH_TOKEN;
const MAIN = process.env.GH_MAIN ?? 'main';

if (!OWNER || !REPO || !TOKEN) {
  console.error('Set GH_OWNER, GH_REPO and GH_TOKEN first.');
  process.exit(1);
}

const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
const headers = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
};

async function call(method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}\n${text.slice(0, 600)}`);
  return text ? JSON.parse(text) : {};
}

const step = (n, what) => console.log(`\n${n}. ${what}`);

try {
  step(1, `Reading the last 5 commits on ${MAIN}`);
  const commits = await call('GET', `/commits?sha=${MAIN}&per_page=5`);
  const head = commits[0];
  if (!head) throw new Error('No commits found. Create the repo with a README first.');
  for (const c of commits) {
    console.log(`   ${c.sha.slice(0, 7)}  ${c.commit.message.split('\n')[0].slice(0, 60)}`);
  }

  step(2, `Reading the files changed by ${head.sha.slice(0, 7)}`);
  const detail = await call('GET', `/commits/${head.sha}`);
  for (const f of detail.files ?? []) {
    console.log(`   ${f.status.padEnd(9)} ${f.filename}  +${f.additions}/-${f.deletions}`);
  }
  console.log(`   parent: ${detail.parents?.[0]?.sha?.slice(0, 7) ?? '(none, first commit)'}`);

  const branch = `fixloop-spike-${Date.now()}`;
  step(3, `Creating branch ${branch} from ${head.sha.slice(0, 7)}, then committing a file`);
  await call('POST', '/git/refs', { ref: `refs/heads/${branch}`, sha: head.sha });
  console.log('   branch created');

  await call('PUT', '/contents/SPIKE.md', {
    message: 'Fixloop spike: prove branch + commit + PR',
    content: Buffer.from('Written by the Fixloop spike. Safe to delete.\n').toString('base64'),
    branch,
  });
  console.log('   file committed');

  step(4, `Opening a pull request ${branch} -> ${MAIN}`);
  const pr = await call('POST', '/pulls', {
    title: 'Fixloop spike: delete me',
    head: branch,
    base: MAIN,
    body: 'Opened by the spike script to prove the API works. Close and delete.',
  });

  console.log(`   PR #${pr.number} open: ${pr.html_url}`);
  console.log('\nAll four calls work. The revert feature is buildable on GitHub.');
  console.log('Clean up: close that PR and delete the branch:');
  console.log(`   https://github.com/${OWNER}/${REPO}/branches`);
} catch (err) {
  console.error(`\nSPIKE FAILED\n${err.message}`);
  if (String(err.message).includes('404')) {
    console.error(
      '\nA 404 here usually means the token cannot see this repo.\n' +
      'For a fine-grained token, add this repo under Repository access,\n' +
      'with Contents: Read and write and Pull requests: Read and write.',
    );
  }
  process.exit(1);
}
