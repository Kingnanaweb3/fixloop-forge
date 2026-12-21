import { storage } from '@forge/api';

const KEY = 'fixloop-settings';
const TOKEN = 'fixloop-git-token';

/**
 * Where the shop's repository lives, and the token to reach it.
 *
 * The token goes through the secret API, so it is never returned to the
 * browser and never appears in a panel, a log or an error message. Everything
 * else is ordinary storage.
 */
export async function readSettings() {
  const saved = (await storage.get(KEY)) ?? {};
  return {
    owner: saved.owner ?? '',
    repo: saved.repo ?? '',
    branch: saved.branch || 'main',
    ordersPerHour: Number(saved.ordersPerHour ?? 0),
    hasToken: Boolean(await storage.getSecret(TOKEN)),
  };
}

export async function writeSettings({ owner, repo, branch, ordersPerHour, token }) {
  await storage.set(KEY, {
    owner: (owner ?? '').trim(),
    repo: (repo ?? '').trim(),
    branch: (branch ?? 'main').trim() || 'main',
    ordersPerHour: Number(ordersPerHour ?? 0),
  });
  // An empty box means "leave the saved token alone", not "delete it".
  if (token && token.trim()) await storage.setSecret(TOKEN, token.trim());
  return readSettings();
}

export async function readToken() {
  return storage.getSecret(TOKEN);
}

/** Settings plus token, or a plain reason why we cannot look anything up. */
export async function requireConfig() {
  const settings = await readSettings();
  if (!settings.owner || !settings.repo) {
    return { ok: false, reason: 'Fixloop is not set up yet. Add your repository in Jira settings, under Apps.' };
  }
  const token = await readToken();
  if (!token) {
    return { ok: false, reason: 'No access token saved. Add one in Jira settings, under Apps.' };
  }
  return { ok: true, settings, token };
}
