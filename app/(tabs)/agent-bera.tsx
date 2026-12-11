import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrCard, Field } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { StatusBadge } from '../../src/components/StatusBadge';
import {
  AGENT_BUILD_IN_FLIGHT,
  ApiError,
  parseEnvText,
  type AgentBuild,
} from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

export default function AgentBeraScreen() {
  const router = useRouter();
  const { client, apiKey } = useSession();
  const [builds, setBuilds] = useState<AgentBuild[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [envText, setEnvText] = useState('');
  const [apiUrl, setApiUrl] = useState('');
  const [useBuiltinDb, setUseBuiltinDb] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!apiKey) return;
    setError(null);
    try {
      setBuilds(await client.listAgentBuilds());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load Agent Bera builds.');
    } finally {
      setLoading(false);
    }
  }, [client, apiKey]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load]),
  );

  // Poll while any build is in flight (planning → verifying).
  React.useEffect(() => {
    if (!builds.some((b) => (AGENT_BUILD_IN_FLIGHT as readonly string[]).includes(b.status))) {
      return;
    }
    const t = setInterval(() => {
      load().catch(() => {});
    }, 5000);
    return () => clearInterval(t);
  }, [builds, load]);

  async function create() {
    const { env, errors } = parseEnvText(envText);
    if (errors.length > 0) {
      setFormError(errors.join('\n'));
      return;
    }
    if (prompt.trim().length < 8) {
      setFormError('Describe the website you want in a sentence or two (at least 8 characters).');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const b = await client.createAgentBuild({
        prompt: prompt.trim(),
        envVars: Object.keys(env).length > 0 ? env : undefined,
        useBuiltinDb,
        apiUrl: apiUrl.trim() || undefined,
      });
      setPrompt('');
      setEnvText('');
      setApiUrl('');
      setUseBuiltinDb(false);
      setBuilds((prev) => [b, ...prev]);
      router.push(`/agent-bera/${b.id}`);
    } catch (e) {
      setFormError(
        e instanceof ApiError
          ? e.message
          : 'Could not start the build.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={shared.screen}>
      <FlatList
        data={builds}
        keyExtractor={(b) => String(b.id)}
        contentContainerStyle={shared.scroll}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <Text style={shared.heading}>Agent Bera</Text>
            <Text style={shared.subheading}>
              Describe a website and Agent Bera builds, tests, publishes and deploys it.
              Builds run on the server — this list polls while a build is in flight.
            </Text>
            {error ? <ErrCard message={error} onRetry={load} /> : null}

            <Field
              label="What should Agent Bera build?"
              value={prompt}
              onChangeText={setPrompt}
              placeholder="e.g. A landing page for my bakery with a menu and contact form"
              multiline
            />
            <Field
              label="Environment variables (optional, KEY=value per line)"
              value={envText}
              onChangeText={setEnvText}
              placeholder="DATABASE_URL=..."
              multiline
            />
            <Text style={[shared.mutedText, { marginTop: 6 }]}>
              Only variable names are ever returned by the API — values stay server-side.
            </Text>
            <Field
              label="External API URL (optional)"
              value={apiUrl}
              onChangeText={setApiUrl}
              placeholder="https://api.example.com"
              keyboardType="url"
            />
            <Pressable
              onPress={() => setUseBuiltinDb((v) => !v)}
              style={[shared.outlineButton, { marginTop: 14, borderColor: useBuiltinDb ? colors.red : colors.border }]}
            >
              <Text style={shared.outlineButtonText}>
                {useBuiltinDb ? '✓ Built-in database: on' : 'Built-in database: off'}
              </Text>
            </Pressable>
            <Text style={[shared.mutedText, { marginTop: 6 }]}>
              A built-in database cannot be combined with your own DATABASE_URL.
            </Text>
            {formError ? (
              <Text style={[shared.errorText, { marginTop: 12 }]}>{formError}</Text>
            ) : null}
            <Pressable
              onPress={create}
              disabled={busy}
              style={[shared.primaryButton, { marginTop: 16, opacity: busy ? 0.6 : 1 }]}
            >
              <Text style={shared.primaryButtonText}>{busy ? 'Starting…' : 'Build it'}</Text>
            </Pressable>
            <Text style={[shared.mutedText, { marginTop: 8 }]}>
              Needs an active subscription and a connected GitHub account — the server answers
              402 / 409 otherwise.
            </Text>
          </View>
        }
        ListEmptyComponent={
          loading ? null : (
            <EmptyState
              title="No builds yet"
              body="Agent Bera builds appear here with their live status and URL."
            />
          )
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/agent-bera/${item.id}`)}
            style={[shared.card, { marginBottom: 10 }]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700', flex: 1 }} numberOfLines={1}>
                {item.name}
              </Text>
              <StatusBadge status={item.status} />
            </View>
            <Text style={[shared.mutedText, { marginTop: 4 }]} numberOfLines={2}>
              {item.prompt}
            </Text>
            {item.publicUrl ? (
              <Text style={[shared.mutedText, { marginTop: 4 }]} numberOfLines={1}>
                {item.publicUrl}
              </Text>
            ) : null}
            {item.error ? (
              <Text style={[shared.errorText, { marginTop: 4 }]} numberOfLines={2}>
                {item.error}
              </Text>
            ) : null}
          </Pressable>
        )}
        ListFooterComponent={
          loading ? <ActivityIndicator color={colors.red} style={{ marginTop: 20 }} /> : null
        }
      />
    </View>
  );
}
