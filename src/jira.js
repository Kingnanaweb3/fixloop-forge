import api, { route } from '@forge/api';

/** Jira stores rich text as a document tree; the scorer wants plain words. */
export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text ?? '';
  const inner = (node.content ?? []).map(adfToText).join(
    node.type === 'paragraph' || node.type === 'codeBlock' ? '' : ' ',
  );
  return node.type === 'paragraph' || node.type === 'codeBlock' ? `${inner}\n` : inner;
}

export async function readIssue(issueKey) {
  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,description,created`,
  );
  if (!res.ok) throw new Error(`Could not read ${issueKey}: ${res.status}`);
  const data = await res.json();
  return {
    key: issueKey,
    summary: data.fields?.summary ?? '',
    description: adfToText(data.fields?.description).trim(),
    created: data.fields?.created,
  };
}

export async function commentOnIssue(issueKey, lines) {
  const body = {
    type: 'doc',
    version: 1,
    content: lines.map((line) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: line }],
    })),
  };
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  return res.ok;
}
