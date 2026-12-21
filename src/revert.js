/**
 * Undoing the suspect commit: the safest fix there is, and the only one this
 * product attempts. It writes no new logic, so there is nothing for a model
 * to get subtly wrong — it puts the files back as they were.
 *
 * Split in two on purpose. `safetyCheck` is pure and read-only, so the panel
 * can say "can't revert safely" without touching the repository. Only
 * `openRevert` writes, and it still stops short of merging.
 */

/**
 * Refuses when a later commit touched any of the same files. Reverting then
 * would silently throw away that later work, which is worse than the outage.
 *
 * @param suspect one commit, with `files`
 * @param commits all recent commits, newest first, each with `files`
 */
export function safetyCheck(suspect, commits) {
  const index = commits.findIndex((c) => c.hash === suspect.hash);
  if (index === -1) {
    return { safe: false, reason: 'That commit is not in the recent history any more.', clashes: [] };
  }

  const touched = new Set(suspect.files.map((f) => f.path));
  const clashes = commits
    .slice(0, index)
    .filter((c) => c.files.some((f) => touched.has(f.path)));

  if (clashes.length > 0) {
    const names = clashes.map((c) => `${c.hash.slice(0, 7)} ${c.message.split('\n')[0]}`);
    return {
      safe: false,
      reason:
        `Cannot revert safely: ${clashes.length} later commit(s) changed the same files. ` +
        `Reverting would undo them too.`,
      clashes: names,
    };
  }
  return { safe: true, reason: 'No later commit touched these files.', clashes: [] };
}

/** What the revert commit will contain: each file as it was before the suspect. */
export async function buildRevertFiles(host, suspect) {
  return Promise.all(suspect.files.map(async (f) => {
    // A file the suspect created has no earlier version: undoing it is a delete.
    if (f.status === 'added') return { path: f.path, content: null };
    const before = await host.fileAt(f.path, suspect.parent);
    return { path: f.path, content: before };
  }));
}

/**
 * Branch, revert commit, pull request. Never merges: that is a person's job,
 * and it is the whole reason this is safe to run against a live shop.
 */
export async function openRevert({ host, suspect, commits, issueKey, evidence, branch = 'main' }) {
  const safety = safetyCheck(suspect, commits);
  if (!safety.safe) return { opened: false, ...safety };

  if (!suspect.parent) {
    return {
      opened: false,
      safe: false,
      reason: 'That commit has no parent, so there is nothing to put back.',
      clashes: [],
    };
  }

  const short = suspect.hash.slice(0, 7);
  const name = `fixloop/revert-${short}`;
  const head = await host.headOf(branch);
  const files = await buildRevertFiles(host, suspect);
  const subject = suspect.message.split('\n')[0];

  await host.commitFiles({
    branch: name,
    fromSha: head,
    message: `Revert ${short}: ${subject}`,
    files,
  });

  const pr = await host.openPullRequest({
    title: `Revert ${short}: ${subject}`,
    branch: name,
    base: branch,
    body: [
      issueKey ? `Opened for ${issueKey}.` : 'Opened by Fixloop.',
      '',
      `Puts back ${files.length} file(s) as they were before \`${short}\`.`,
      '',
      '**Why this commit**',
      ...(evidence ?? []).map((line) => `- ${line}`),
      '',
      '**Safety checks**',
      `- ${safety.reason}`,
      `- Files changed: ${files.map((f) => f.path).join(', ')}`,
      '',
      'Opened by Fixloop. Nothing is merged automatically — review before merging.',
    ].join('\n'),
  });

  return { opened: true, safe: true, branch: name, ...pr, files: files.map((f) => f.path) };
}
