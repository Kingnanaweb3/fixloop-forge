/**
 * The only file that talks to the Git host. Everything else works on plain
 * objects, so the scoring and the revert logic can be tested without a
 * network and the host can be swapped without touching them.
 *
 * `fetchImpl` is injected because Forge functions must use its own fetch
 * (import { fetch } from '@forge/api') for anything outside Atlassian, while
 * tests and scripts use the global one.
 */

const BASE = 'https://api.github.com';

export function gitHost({ owner, repo, token, fetchImpl = globalThis.fetch }) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  async function call(method, path, body) {
    const res = await fetchImpl(`${BASE}/repos/${owner}/${repo}${path}`, {
      method,
      headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`GitHub ${method} ${path} failed: ${res.status} ${text.slice(0, 300)}`);
    }
    return text ? JSON.parse(text) : {};
  }

  return {
    /** Recent commits on a branch, newest first, with their changed files. */
    async recentCommits(branch = 'main', count = 30) {
      const list = await call('GET', `/commits?sha=${encodeURIComponent(branch)}&per_page=${count}`);
      // The list endpoint omits file changes, so each commit is read in full.
      // 30 calls is well within rate limits and keeps the scoring honest.
      return Promise.all(list.map(async (c) => {
        const full = await call('GET', `/commits/${c.sha}`);
        return {
          hash: c.sha,
          message: c.commit.message,
          author: c.commit.author?.name ?? 'unknown',
          date: c.commit.author?.date,
          parent: full.parents?.[0]?.sha,
          files: (full.files ?? []).map((f) => ({
            path: f.filename,
            status: f.status,
            lines: (f.additions ?? 0) + (f.deletions ?? 0),
          })),
        };
      }));
    },

    /** A file's contents at a given commit, or null if it did not exist. */
    async fileAt(path, ref) {
      try {
        const res = await call('GET', `/contents/${encodeURI(path)}?ref=${ref}`);
        return Buffer.from(res.content, 'base64').toString('utf8');
      } catch (err) {
        if (String(err.message).includes('404')) return null;
        throw err;
      }
    },

    /** Commits that landed after `sha` on `branch`, newest first. */
    async commitsAfter(sha, branch = 'main') {
      const list = await call('GET', `/commits?sha=${encodeURIComponent(branch)}&per_page=100`);
      const at = list.findIndex((c) => c.sha === sha);
      return at === -1 ? [] : list.slice(0, at).map((c) => ({
        hash: c.sha, message: c.commit.message, date: c.commit.author?.date,
      }));
    },

    async headOf(branch = 'main') {
      const ref = await call('GET', `/git/ref/heads/${encodeURIComponent(branch)}`);
      return ref.object.sha;
    },

    async createBranch(name, fromSha) {
      await call('POST', '/git/refs', { ref: `refs/heads/${name}`, sha: fromSha });
    },

    /** Write a file on a branch. Pass null content to delete it. */
    async putFile({ path, content, message, branch }) {
      const existing = await call('GET', `/contents/${encodeURI(path)}?ref=${branch}`)
        .catch(() => null);
      if (content === null) {
        if (!existing) return;
        await call('DELETE', `/contents/${encodeURI(path)}`, {
          message, branch, sha: existing.sha,
        });
        return;
      }
      await call('PUT', `/contents/${encodeURI(path)}`, {
        message,
        branch,
        content: Buffer.from(content, 'utf8').toString('base64'),
        ...(existing ? { sha: existing.sha } : {}),
      });
    },

    /**
     * One commit containing several file changes, on a new branch.
     *
     * Built with the git data API rather than a PUT per file, because a
     * revert that arrives as four separate commits is not a revert anyone
     * wants to review. `content: null` deletes the path.
     */
    async commitFiles({ branch, fromSha, message, files }) {
      const base = await call('GET', `/git/commits/${fromSha}`);

      const entries = await Promise.all(files.map(async (f) => {
        if (f.content === null) {
          return { path: f.path, mode: '100644', type: 'blob', sha: null };
        }
        const blob = await call('POST', '/git/blobs', {
          content: Buffer.from(f.content, 'utf8').toString('base64'),
          encoding: 'base64',
        });
        return { path: f.path, mode: '100644', type: 'blob', sha: blob.sha };
      }));

      const tree = await call('POST', '/git/trees', {
        base_tree: base.tree.sha,
        tree: entries,
      });
      const commit = await call('POST', '/git/commits', {
        message, tree: tree.sha, parents: [fromSha],
      });
      await call('POST', '/git/refs', { ref: `refs/heads/${branch}`, sha: commit.sha });
      return { sha: commit.sha };
    },

    async openPullRequest({ title, body, branch, base = 'main' }) {
      const pr = await call('POST', '/pulls', { title, body, head: branch, base });
      return { number: pr.number, url: pr.html_url };
    },
  };
}
