import ResolverPkg from '@forge/resolver';
const Resolver = ResolverPkg.default ?? ResolverPkg;
import { fetch } from '@forge/api';
import { gitHost } from './github.js';
import { rankSuspects } from './suspects.js';
import { openRevert, safetyCheck } from './revert.js';
import { readIssue, commentOnIssue } from './jira.js';
import { readSettings, writeSettings, requireConfig } from './settings.js';

/**
 * One path for everything: the panel, the Rovo agent and the trigger all call
 * these two functions. There is no second implementation that could drift.
 */

function hostFor(settings, token) {
  // Forge functions must use its own fetch for anything outside Atlassian.
  return gitHost({ owner: settings.owner, repo: settings.repo, token, fetchImpl: fetch });
}

/** Rank recent commits against a ticket. Reads only; writes nothing. */
export async function suspectsFor(issueKey) {
  const config = await requireConfig();
  if (!config.ok) return { ok: false, reason: config.reason };

  const issue = await readIssue(issueKey);
  const host = hostFor(config.settings, config.token);
  const commits = await host.recentCommits(config.settings.branch, 30);

  const { ranked, clear } = rankSuspects(
    {
      summary: issue.summary,
      description: issue.description,
      incidentStartedAt: issue.created,
    },
    commits,
  );

  // How long the top suspect has been live, turned into orders using the
  // number the admin set. This is arithmetic on their own figure, not a claim
  // that every one of those orders failed.
  const top = ranked[0];
  const perHour = Number(config.settings.ordersPerHour ?? 0);
  let exposure = null;
  if (clear && top && perHour > 0) {
    const hours = (Date.now() - new Date(top.date).getTime()) / 3_600_000;
    if (hours > 0) {
      exposure = { hours: Number(hours.toFixed(1)), orders: Math.round(hours * perHour), perHour };
    }
  }

  return {
    ok: true,
    clear,
    exposure,
    issue: { key: issue.key, summary: issue.summary },
    repo: `${config.settings.owner}/${config.settings.repo}`,
    suspects: ranked.slice(0, 3).map((c) => ({
      hash: c.hash,
      short: c.hash.slice(0, 7),
      message: c.message.split('\n')[0],
      author: c.author,
      date: c.date,
      score: c.score,
      reasons: c.reasons,
      files: c.files.map((f) => f.path),
      safe: safetyCheck(c, commits).safe,
    })),
  };
}

/** Open a revert pull request for one commit. Never merges. */
export async function revertFor(issueKey, commitHash) {
  const config = await requireConfig();
  if (!config.ok) return { ok: false, reason: config.reason };

  const host = hostFor(config.settings, config.token);
  const commits = await host.recentCommits(config.settings.branch, 30);
  const suspect = commits.find((c) => c.hash === commitHash || c.hash.startsWith(commitHash));
  if (!suspect) return { ok: false, reason: 'That commit is not in the recent history.' };

  const issue = await readIssue(issueKey).catch(() => ({ summary: '', description: '', created: null }));
  const { ranked } = rankSuspects(
    { summary: issue.summary, description: issue.description, incidentStartedAt: issue.created },
    commits,
  );
  const scored = ranked.find((c) => c.hash === suspect.hash);

  const result = await openRevert({
    host,
    suspect,
    commits,
    issueKey,
    evidence: scored?.reasons ?? [],
    branch: config.settings.branch,
  });

  if (!result.opened) {
    return { ok: false, safe: false, reason: result.reason, clashes: result.clashes ?? [] };
  }

  await commentOnIssue(issueKey, [
    `Fixloop opened a revert for ${suspect.hash.slice(0, 7)} (${suspect.message.split('\n')[0]}).`,
    `Pull request: ${result.url}`,
    'Nothing has been merged. Review it before you do.',
  ]).catch(() => {});

  return { ok: true, safe: true, url: result.url, number: result.number, branch: result.branch };
}

// ---- the panel and the settings page -----------------------------------

const resolver = new Resolver();

resolver.define('getSuspects', ({ payload }) => suspectsFor(payload.issueKey));
resolver.define('openRevert', ({ payload }) => revertFor(payload.issueKey, payload.commitHash));
resolver.define('getSettings', () => readSettings());
resolver.define('saveSettings', ({ payload }) => writeSettings(payload));

export const handler = resolver.getDefinitions();

// ---- the Rovo agent's two actions --------------------------------------

export async function findSuspects(payload) {
  const result = await suspectsFor(payload.issueKey);
  if (!result.ok) return result;
  if (!result.clear) {
    return {
      ok: true,
      clear: false,
      message: 'No commit scores high enough to name. Say so rather than guessing.',
      suspects: result.suspects,
    };
  }
  return result;
}

export async function openRevertPr(payload) {
  return revertFor(payload.issueKey, payload.commitHash);
}
