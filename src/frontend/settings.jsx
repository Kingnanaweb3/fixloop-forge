import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, Form, FormSection, Heading, Label, SectionMessage, Stack, Text, Textfield, useForm,
} from '@forge/react';
import { invoke } from '@forge/bridge';

/**
 * Where the repository and its token live. The token is written through
 * Forge's secret storage and never read back, so this page can say whether
 * one is saved but can never show it.
 */
const Settings = () => {
  const [saved, setSaved] = useState(null);
  const [done, setDone] = useState(false);
  const { handleSubmit, register, getFieldId } = useForm();

  useEffect(() => {
    invoke('getSettings').then(setSaved);
  }, []);

  const submit = async (values) => {
    const next = await invoke('saveSettings', values);
    setSaved(next);
    setDone(true);
  };

  if (!saved) return <Text>Loading…</Text>;

  return (
    <Stack space="space.200">
      <Heading as="h2">Fixloop</Heading>
      <Text>
        The repository Fixloop should read when a ticket says production is broken.
        It opens pull requests there. It never merges them.
      </Text>

      {done && (
        <SectionMessage appearance="success" title="Saved">
          <Text>
            {saved.hasToken
              ? 'Settings saved, and an access token is stored.'
              : 'Settings saved. Without a token Fixloop can read a public repository but cannot open a pull request.'}
          </Text>
        </SectionMessage>
      )}

      <Form onSubmit={handleSubmit(submit)}>
        <FormSection>
          <Label labelFor={getFieldId('owner')}>Owner</Label>
          <Textfield {...register('owner')} defaultValue={saved.owner} placeholder="Kingnanaweb3" />

          <Label labelFor={getFieldId('repo')}>Repository</Label>
          <Textfield {...register('repo')} defaultValue={saved.repo} placeholder="fixloop-demo-shop" />

          <Label labelFor={getFieldId('branch')}>Branch</Label>
          <Textfield {...register('branch')} defaultValue={saved.branch} placeholder="main" />

          <Label labelFor={getFieldId('ordersPerHour')}>Orders an hour</Label>
          <Textfield
            {...register('ordersPerHour')}
            defaultValue={String(saved.ordersPerHour ?? 0)}
            placeholder="0"
          />

          <Label labelFor={getFieldId('token')}>Access token</Label>
          <Textfield
            {...register('token')}
            type="password"
            placeholder={saved.hasToken ? 'A token is saved. Type a new one to replace it.' : 'Needs repo contents and pull request write'}
          />
        </FormSection>
        <Button appearance="primary" type="submit">Save</Button>
      </Form>

      <Text>
        The token is kept in Forge secret storage. It is never shown again, here or anywhere else.
      </Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <Settings />
  </React.StrictMode>,
);
