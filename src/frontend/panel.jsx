import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, Heading, Inline, Lozenge, SectionMessage, Stack, Strong, Text, useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';

/**
 * What the on-call engineer sees on the ticket: the commits most likely to
 * have caused this, why each was picked, and one button.
 *
 * The reasons come from the scorer, not from a model, so what is on screen is
 * the actual arithmetic that ranked them.
 */
const Panel = () => {
  const context = useProductContext();
  const issueKey = context?.extension?.issue?.key;

  const [state, setState] = useState({ status: 'loading' });
  const [working, setWorking] = useState(null);
  const [opened, setOpened] = useState(null);
  const [refused, setRefused] = useState(null);

  useEffect(() => {
    if (!issueKey) return;
    invoke('getSuspects', { issueKey })
      .then((r) => setState({ status: 'done', ...r }))
      .catch((e) => setState({ status: 'done', ok: false, reason: String(e.message ?? e) }));
  }, [issueKey]);

  const revert = async (hash) => {
    setWorking(hash);
    setRefused(null);
    try {
      const r = await invoke('openRevert', { issueKey, commitHash: hash });
      if (r.ok) setOpened(r);
      else setRefused(r);
    } finally {
      setWorking(null);
    }
  };

  if (state.status === 'loading') return <Text>Looking through recent commits…</Text>;

  if (!state.ok) {
    return (
      <SectionMessage appearance="warning" title="Fixloop can't look yet">
        <Text>{state.reason}</Text>
      </SectionMessage>
    );
  }

  if (!state.clear) {
    return (
      <SectionMessage appearance="information" title="No clear suspect">
        <Text>
          Nothing in the last 30 commits on {state.repo} scores high enough to name.
          Rather than guess, Fixloop is saying so.
        </Text>
      </SectionMessage>
    );
  }

  return (
    <Stack space="space.200">
      <Text>
        Ranked against this ticket, from the last 30 commits on <Strong>{state.repo}</Strong>.
      </Text>

      {state.exposure && (
        <SectionMessage appearance="warning" title="Still live">
          <Text>
            That commit went in {state.exposure.hours} hours ago. At {state.exposure.perHour} orders
            an hour, about {state.exposure.orders} orders have gone through this checkout since then.
          </Text>
        </SectionMessage>
      )}

      {opened && (
        <SectionMessage appearance="success" title="Revert pull request opened">
          <Text>
            {opened.url} — nothing has been merged. Review it before you do.
          </Text>
        </SectionMessage>
      )}

      {refused && (
        <SectionMessage appearance="warning" title="Can't revert safely">
          <Stack space="space.050">
            <Text>{refused.reason}</Text>
            {(refused.clashes ?? []).map((c) => <Text key={c}>{c}</Text>)}
          </Stack>
        </SectionMessage>
      )}

      {state.suspects.map((s, i) => (
        <Box key={s.hash} padding="space.150" backgroundColor="color.background.neutral.subtle">
          <Stack space="space.075">
            <Inline space="space.100" alignBlock="center">
              <Lozenge appearance={i === 0 ? 'moved' : 'default'}>
                {i === 0 ? 'most likely' : `#${i + 1}`}
              </Lozenge>
              <Strong>{s.short}</Strong>
              <Text>{s.message}</Text>
            </Inline>

            <Text>
              {s.author} · {new Date(s.date).toUTCString()} · score {s.score}
            </Text>

            {s.reasons.map((r) => <Text key={r}>— {r}</Text>)}

            <Text>Files: {s.files.join(', ')}</Text>

            {s.safe ? (
              <Button
                appearance={i === 0 ? 'primary' : 'default'}
                isDisabled={Boolean(working) || Boolean(opened)}
                onClick={() => revert(s.hash)}
              >
                {working === s.hash ? 'Opening a pull request…' : 'Open revert PR'}
              </Button>
            ) : (
              <Lozenge appearance="removed">a later commit changed these files</Lozenge>
            )}
          </Stack>
        </Box>
      ))}

      <Text>Fixloop never merges. A person does that.</Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <Panel />
  </React.StrictMode>,
);
