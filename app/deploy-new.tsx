import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { shared } from '../src/components/styles';
import {
  ApiError,
  deploymentName,
  parseEnvText,
  type AnyDeployment,
  type Bot,
} from '../src/lib/api';
import { colors } from '../src/lib/theme';
import { useSession } from '../src/state/session';

/**
 * Deploy new.
 * - Bot: POST /api/deployments {botId, envVars, customName} — the bot is
 *   picked from the public GET /api/bots template list. Requires an
 *   active subscription (the server answers 402 without one).
 * - Web: POST /api/web-deployments {repoUrl, branch, customName, envVars}
 *   — created with status "queued"; the build then runs on the server.
 * After submit the new deployment's live status is shown and polled.
 */
export default function DeployNewScreen() {
  const { client } = useSession();
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string; botId?: string }>();
  const [kind, setKind] = useState<'bot' | 'web'>(params.kind === 'bot' ? 'bot' : 'web');
  const [bots, setBots] = useState<Bot[]>([]);
  const [botsLoading, setBotsLoading] = useState(true);
  const [selectedBot, setSelectedBot] = useState<Bot | null>(null);
  const [repoUrl, setRepoUrl] = useState('');
  const [name, setName] = useState('');
  const [branch, setBranch] = useState('main');
  const [envText, setEnvText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<AnyDeployment | null>(null);
  const [pollStatus, setPollStatus] = useState<string | null>(null);

  useEffect(() => {
    client
      .listBots()
      .then((list) => {
        setBots(list);
        if (params.botId) {
          const match = list.find((b) => b.id === Number(params.botId));
          if (match) setSelectedBot(match);
        }
      })
      .catch(() => setBots([]))
      .finally(() => setBotsLoading(false));
    // Pre-selection params are read once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  useEffect(() => {
    if (!created) return;
    let tries = 0;
    const t = setInterval(async () => {
      tries += 1;
      if (tries > 12) {
        clearInterval(t);
        return;
      }
      try {
        const fresh =
          created.kind === 'bot'
            ? await client.getBotDeployment(created.id)
            : await client.getWebDeployment(created.id);
        setCreated(fresh);
        setPollStatus(fresh.status);
        if (fresh.status === 'running' || fresh.status === 'failed' || fresh.status === 'crashed') {
          clearInterval(t);
        }
      } catch {
        clearInterval(t);
      }
    }, 5000);
    return () => clearInterval(t);
  }, [created, client]);

  async function submit() {
    const { env, errors } = parseEnvText(envText);
    if (errors.length > 0) {
      setError(errors.join('\n'));
      return;
    }
    setBusy(true);
    setError(null);
    setCreated(null);
    setPollStatus(null);
    try {
      if (kind === 'bot') {
        if (!selectedBot) {
          setError('Pick a bot template first.');
          setBusy(false);
          return;
        }
        const d = await client.createBotDeployment({
          botId: selectedBot.id,
          envVars: env,
          customName: name.trim() || undefined,
        });
        setCreated(d);
        setPollStatus(d.status);
      } else {
        if (!repoUrl.trim()) {
          setError('Enter a public GitHub repository URL.');
          setBusy(false);
          return;
        }
        const d = await client.createWebDeployment({
          repoUrl: repoUrl.trim(),
          branch: branch.trim() || 'main',
          customName: name.trim() || undefined,
          envVars: env,
        });
        setCreated(d);
        setPollStatus(d.status);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 402) {
        setError(
          'An active BeraHost subscription is required before deploying. Renew on the BeraHost website, then try again.',
        );
      } else if (e instanceof ApiError) {
        setError(e.message);
      } else {
        setError('Deploy failed. Check your connection and try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.scroll}>
      <Text style={shared.heading}>Deploy new</Text>
      <Text style={shared.subheading}>
        Bots deploy from a BeraHost bot template; web apps deploy from a public GitHub repository.
      </Text>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
        {(['web', 'bot'] as const).map((k) => (
          <Pressable
            key={k}
            onPress={() => {
              setKind(k);
              setCreated(null);
              setError(null);
            }}
            style={[
              shared.outlineButton,
              { flex: 1, paddingVertical: 12, borderColor: kind === k ? colors.red : colors.border },
            ]}
          >
            <Text style={[shared.outlineButtonText, { fontSize: 15 }]}>
              {k === 'web' ? 'Web app' : 'Bot'}
            </Text>
          </Pressable>
        ))}
      </View>

      {kind === 'bot' ? (
        <>
          <Text style={shared.sectionTitle}>Bot template</Text>
          {botsLoading ? (
            <ActivityIndicator color={colors.red} />
          ) : bots.length === 0 ? (
            <Text style={shared.mutedText}>No bot templates returned by the host.</Text>
          ) : (
            bots.map((b) => (
              <Pressable
                key={b.id}
                onPress={() => setSelectedBot(b)}
                style={[
                  shared.card,
                  { marginBottom: 10, borderColor: selectedBot?.id === b.id ? colors.red : colors.border },
                ]}
              >
                <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{b.name}</Text>
                <Text style={[shared.mutedText, { marginTop: 4 }]} numberOfLines={2}>
                  {b.description ?? b.repoUrl}
                </Text>
                {b.requiredVars && Object.keys(b.requiredVars).length > 0 ? (
                  <Text style={[shared.mutedText, { marginTop: 4 }]}>
                    Required env: {Object.keys(b.requiredVars).join(', ')}
                  </Text>
                ) : null}
              </Pressable>
            ))
          )}
        </>
      ) : (
        <>
          <Text style={shared.sectionTitle}>Repository URL</Text>
          <TextInput
            style={shared.input}
            value={repoUrl}
            onChangeText={setRepoUrl}
            placeholder="https://github.com/owner/repository"
            placeholderTextColor={colors.faint}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Text style={shared.sectionTitle}>Branch</Text>
          <TextInput
            style={shared.input}
            value={branch}
            onChangeText={setBranch}
            placeholder="main"
            placeholderTextColor={colors.faint}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </>
      )}

      <Text style={shared.sectionTitle}>Name (optional)</Text>
      <TextInput
        style={shared.input}
        value={name}
        onChangeText={setName}
        placeholder="e.g. Bera AI"
        placeholderTextColor={colors.faint}
      />

      <Text style={shared.sectionTitle}>Environment variables</Text>
      <TextInput
        style={[shared.input, shared.inputMultiline]}
        value={envText}
        onChangeText={setEnvText}
        placeholder={'KEY=value\nSESSION_ID=...'}
        placeholderTextColor={colors.faint}
        autoCapitalize="none"
        autoCorrect={false}
        multiline
      />
      <Text style={[shared.mutedText, { marginTop: 8 }]}>
        One KEY=value per line. Keys must match [A-Za-z_][A-Za-z0-9_]*. For bots, SESSION_ID is
        locked after deploy and must match the template&apos;s required prefix.
      </Text>

      {error ? (
        <View style={{ marginTop: 16 }}>
          <Text style={shared.errorText}>{error}</Text>
        </View>
      ) : null}

      <Pressable
        onPress={submit}
        disabled={busy}
        style={[shared.primaryButton, { marginTop: 24, opacity: busy ? 0.6 : 1 }]}
      >
        <Text style={shared.primaryButtonText}>{busy ? 'Deploying…' : 'Deploy'}</Text>
      </Pressable>

      {created ? (
        <View style={[shared.card, { marginTop: 20 }]}>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>
            {deploymentName(created)}
          </Text>
          <Text style={[shared.mutedText, { marginTop: 6 }]}>
            Status: {pollStatus ?? created.status}
            {created.kind === 'bot'
              ? ' — the bot process starts on the server; watch it flip from deploying to running.'
              : ' — queued on the server; the build runs there, this screen polls the live status.'}
          </Text>
          <Pressable
            onPress={() => router.push(`/deployment/${created.kind}/${created.id}`)}
            style={[shared.outlineButton, { marginTop: 14 }]}
          >
            <Text style={shared.outlineButtonText}>Open deployment</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}
