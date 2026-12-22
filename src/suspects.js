/**
 * Scores recent commits against an incident ticket and ranks the likely
 * culprits. Pure: no network, no Forge, no Bitbucket. That is the point —
 * the ranking is deterministic and unit tested, so the evidence shown in the
 * panel is the score itself rather than a model's opinion.
 */

/** Words that tend to name the broken area of a shop. */
const AREA_WORDS = [
  'checkout', 'cart', 'payment', 'pay', 'basket', 'order', 'total', 'price',
  'login', 'logout', 'session', 'auth', 'signin', 'sign-in', 'password',
  'search', 'product', 'catalog', 'catalogue', 'shipping', 'tax', 'discount',
  'coupon', 'invoice', 'refund', 'account', 'profile', 'upload', 'email',
];

const CONFIG_HINTS = [
  '.env', 'env.', 'config', 'package.json', 'package-lock', 'yarn.lock',
  'pnpm-lock', 'requirements.txt', 'go.mod', 'dockerfile', 'docker-compose',
  'vercel.json', 'next.config', 'tsconfig',
];

const QUIET_FILE = /(^|\/)(test|tests|spec|__tests__|docs?)\//i;
const QUIET_EXT = /\.(md|mdx|txt|css|scss|sass|less|snap|lock)$/i;

/** Paths named in a stack trace or error line, e.g. "src/checkout/total.js:18". */
export function pathsInText(text) {
  if (!text) return [];
  const found = new Set();
  const re = /([A-Za-z0-9_@.-]+(?:\/[A-Za-z0-9_@.-]+)+\.[A-Za-z0-9]{1,6})/g;
  let m;
  while ((m = re.exec(text)) !== null) found.add(m[1].replace(/^\.?\//, ''));
  return [...found];
}

/** Area words the ticket actually uses. */
export function keywordsInText(text) {
  if (!text) return [];
  const lower = text.toLowerCase();
  return AREA_WORDS.filter((w) => new RegExp(`\\b${w}\\b`).test(lower));
}

function hoursBetween(later, earlier) {
  return (new Date(later).getTime() - new Date(earlier).getTime()) / 3_600_000;
}

function basename(path) {
  const parts = path.split('/');
  return parts[parts.length - 1] ?? path;
}

/**
 * @param {object} issue   { summary, description, incidentStartedAt }
 * @param {Array}  commits [{ hash, message, author, date, files: [{ path, lines }] }]
 * @returns {{ ranked: Array, clear: boolean }}
 */
export function rankSuspects(issue, commits) {
  const text = `${issue.summary ?? ''}\n${issue.description ?? ''}`;
  const tracePaths = pathsInText(text);
  const keywords = keywordsInText(text);
  const startedAt = issue.incidentStartedAt ?? issue.created ?? new Date().toISOString();

  const names = (c) =>
    (c.files ?? []).some(({ path: p }) =>
      tracePaths.some((t) => p === t || p.endsWith(`/${t}`) || basename(p) === basename(t)));

  // The last commit to touch the named file before things broke.
  const lastTouch = commits
    .filter((c) => names(c) && hoursBetween(startedAt, c.date) >= 0)
    .sort((a, b) => new Date(b.date) - new Date(a.date))[0];

  const ranked = commits
    .map((c) => {
      const files = c.files ?? [];
      const paths = files.map((f) => f.path);
      const reasons = [];
      let score = 0;

      // The strongest signal there is: the ticket's error names a file this
      // commit touched.
      const named = paths.filter((p) =>
        tracePaths.some((t) => p === t || p.endsWith(`/${t}`) || basename(p) === basename(t)),
      );
      if (named.length > 0) {
        // Naming the file is the strongest signal there is. But a commit that
        // touched half the shop names every file incidentally, so half the
        // weight is for the match and half for how focused the commit was.
        const focus = named.length / paths.length;
        const pts = Math.round(50 * (0.5 + 0.5 * focus));
        score += pts;
        reasons.push(
          focus === 1
            ? `The error names ${named[0]}, which this commit changed (+${pts})`
            : `The error names ${named[0]}, 1 of ${paths.length} files this commit changed (+${pts})`,
        );
      }

      const inPath = keywords.filter((k) => paths.some((p) => p.toLowerCase().includes(k)));
      if (inPath.length > 0) {
        const pts = Math.min(inPath.length * 10, 30);
        score += pts;
        reasons.push(`Changed files under "${inPath.join('", "')}" (+${pts})`);
      }

      const msg = (c.message ?? '').toLowerCase();
      const inMsg = keywords.filter((k) => new RegExp(`\\b${k}\\b`).test(msg));
      if (inMsg.length > 0) {
        const pts = Math.min(inMsg.length * 5, 15);
        score += pts;
        reasons.push(`Message mentions "${inMsg.join('", "')}" (+${pts})`);
      }

      // Timing. A commit that landed after the incident began cannot be it.
      const before = hoursBetween(startedAt, c.date);
      if (before >= 0 && before <= 6) {
        score += 20;
        reasons.push(`Landed ${before.toFixed(1)}h before the incident (+20)`);
      } else if (before > 6 && before <= 24) {
        score += 10;
        reasons.push(`Landed ${before.toFixed(1)}h before the incident (+10)`);
      } else if (before > 24 && c === lastTouch) {
        // A bug found days later: no commit is recent, but the last one to
        // change the broken file is still a better bet than the ones under it.
        score += 10;
        reasons.push('Last change to that file before the incident (+10)');
      } else if (before < 0) {
        reasons.push('Landed after the incident started (+0)');
      }

      if (paths.some((p) => CONFIG_HINTS.some((h) => p.toLowerCase().includes(h)))) {
        score += 10;
        reasons.push('Touches config, env or dependencies (+10)');
      }

      const lines = files.reduce((n, f) => n + (f.lines ?? 0), 0);
      if (lines > 100) {
        score += 5;
        reasons.push(`Large change, ${lines} lines (+5)`);
      }

      // Docs, tests and styles alone almost never break production.
      if (paths.length > 0 && paths.every((p) => QUIET_FILE.test(p) || QUIET_EXT.test(p))) {
        score -= 30;
        reasons.push('Only docs, tests or styles (-30)');
      }

      return { ...c, score, reasons };
    })
    .sort((a, b) => b.score - a.score || new Date(b.date) - new Date(a.date));

  // Below this, saying "no clear suspect" is more useful than a guess.
  const clear = (ranked[0]?.score ?? 0) >= 25;
  return { ranked, clear };
}
