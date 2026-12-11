import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { AgentActivity, AgentTimeline } from '../../src/components/AgentTimeline';
import { ErrCard, Field } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { StatusBadge } from '../../src/components/StatusBadge';
import {
  AGENT_BUILD_IN_FLIGHT,
  ApiError,
  parseEnvText,
  type AgentBuild,
} from '../../src/lib/api';
import { applyStreamEvent, buildElapsedMs, formatElapsedMs } from '../../src/lib/agentChat';
import {
  AgentStreamClient,
  type AgentStreamStatus,
} from '../../src/lib/agentStream';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

/**
 * Agent Bera build detail. There is NO GET /agent-bera/builds/:id endpoint
 * (agentBera.ts), so the detail reads the list and finds this build.
 * While the build is in flight it subscribes to the SSE stream
 * (agentStream.ts); the 5s REST poll is only the fallback when the
 * stream is unavailable.
 */
export default function AgentBuildDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const buildId = Number(id);
  const router = useRouter();
  const { client } = useSession();
  const [build, setBuild] = useState<AgentBuild | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [instruction, setInstruction] = useState('');
  const [envText, setEnvText] = useState('');
  const [showEnv, setShowEnv] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const streamRef = useRef<AgentStreamClient | null>(null);
  const [streamStatus, setStreamStatus] = useState<AgentStreamStatus | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const builds = await client.listAgentBuilds();
      const found = builds.find((b) => b.id === buildId) ?? null;
      if (!found) setError('Build not found.');
      setBuild(found);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load this build.');
    } finally {
      setLoading(false);
    }
  }, [client, buildId]);

  useEffect(() => {
    load();
  }, [load]);

  // Real-time stream while in flight (agentStream.ts); REST poll is the
  // fallback when the stream reports `fallback` (endpoint not on this
  // host yet) or before it connects. No polling while streaming live.
  useEffect(() => {
    const inFlight =
      !!build && (AGENT_BUILD_IN_FLIGHT as readonly string[]).includes(build.status);
    if (!inFlight) {
      if (streamRef.current) {
        streamRef.current.close();
        streamRef.current = null;
        setStreamStatus(null);
      }
      return;
    }
    if (streamRef.current) return;
    const stream = client.streamAgentBuild(buildId, {
      onEvent: (event) => {
        setBuild((prev) => (prev && prev.id === buildId ? applyStreamEvent(prev, event) : prev));
      },
      onStatus: (status) => setStreamStatus(status),
    });
    streamRef.current = stream;
    stream.start();
  }, [build, buildId, client]);

  useEffect(
    () => () => {
      streamRef.current?.close();
      streamRef.current = null;
    },
    [],
  );

  const needsPoll =
    !!build &&
    (AGENT_BUILD_IN_FLIGHT as readonly string[]).includes(build.status) &&
    streamStatus !== 'live' &&
    streamStatus !== 'connecting' &&
    streamStatus !== 'reconnecting';
  useEffect(() => {
    if (!needsPoll) return;
    const t = setInterval(() => load().catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [needsPoll, load]);

  async function run(label: string, fn: () => Promise<AgentBuild>) {
    setBusy(label);
    setError(null);
    try {
      const updated = await fn();
      setBuild(updated);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : `${label} failed.`);
    } finally {
      setBusy(null);
    }
  }

  function confirmRedeploy() {
    Alert.alert(
      'Redeploy this app?',
      'The existing deployment is re-cloned from its repository as it stands now. No new repository or deployment is created.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Redeploy', onPress: () => run('Redeploying…', () => client.redeployAgentBuild(buildId)) },
      ],
    );
  }

  async function submitEdit() {
    if (instruction.trim().length < 3) {
      setError('Describe the change you want in a sentence.');
      return;
    }
    setBusy('Starting edit…');
    setError(null);
    try {
      const edit = await client.editAgentBuild(buildId, instruction.trim());
      setInstruction('');
      setShowEdit(false);
      router.push(`/agent-bera/${edit.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Edit failed.');
    } finally {
      setBusy(null);
    }
  }

  async function submitEnv() {
    const { env, errors } = parseEnvText(envText);
    if (errors.length > 0) {
      setError(errors.join('\n'));
      return;
    }
    setBusy('Saving env…');
    setError(null);
    try {
      const updated = await client.updateAgentBuildEnv(buildId, env);
      setBuild(updated);
      setEnvText('');
      setShowEnv(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Saving env vars failed.');
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <View style={[shared.screen, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.red} size="large" />
      </View>
    );
  }

  if (error && !build) {
    return (
      <View style={shared.screen}>
        <View style={{ padding: 16 }}>
          <ErrCard message={error} onRetry={load} />
        </View>
      </View>
    );
  }

  if (!build) return null;
  const inFlight = (AGENT_BUILD_IN_FLIGHT as readonly string[]).includes(build.status);
  const canRetry = build.status === 'failed' && !build.repoUrl;
  const canEdit = !!build.repoFullName && !!build.webDeploymentId;
  const elapsedMs = buildElapsedMs(build);

  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.scroll}>
      <View style={shared.row}>
        <Text style={[shared.heading, { flex: 1 }]}>{build.name}</Text>
        <StatusBadge status={build.status} />
      </View>
      <Text style={[shared.mutedText, { marginTop: 6 }]}>{build.prompt}</Text>
      {error ? <ErrCard message={error} /> : null}

      <View style={[shared.card, { marginTop: 16 }]}>
        <DetailRow label="Status" value={build.status} />
        <DetailRow label="Plan" value={build.plan ?? '—'} />
        <DetailRow label="Deployment" value={build.deploymentStatus ?? 'No deployment yet'} />
        <DetailRow label="Built-in database" value={build.builtinDb ? 'Yes' : 'No'} />
        <DetailRow label="Repo" value={build.repoFullName ?? 'Not published yet'} />
        <DetailRow label="Env var keys" value={build.envVarKeys.length > 0 ? build.envVarKeys.join(', ') : 'None'} />
        {build.liveCheck?.url ? <DetailRow label="Live check" value={build.liveCheck.url} /> : null}
        {build.error ? (
          <Text style={[shared.errorText, { marginTop: 10 }]}>{build.error}</Text>
        ) : null}
        {inFlight ? (
          <Text style={[shared.mutedText, { marginTop: 10 }]}>
            Build in progress — this screen polls every 5 seconds.
          </Text>
        ) : null}
      </View>

      {build.publicUrl ? (
        <Pressable
          onPress={() => Linking.openURL(build.publicUrl!)}
          style={[shared.primaryButton, { marginTop: 16 }]}
        >
          <Text style={shared.primaryButtonText}>Open live site</Text>
        </Pressable>
      ) : null}

      <Text style={shared.sectionTitle}>Progress</Text>
      <View style={shared.card}>
        {elapsedMs !== null ? (
          <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700', marginBottom: 6 }}>
            {inFlight ? `Running for ${formatElapsedMs(elapsedMs)}` : `Worked for ${formatElapsedMs(elapsedMs)}`}
          </Text>
        ) : null}
        {inFlight ? (
          <Text style={{ color: colors.faint, fontSize: 12, marginBottom: 6 }}>
            {streamStatus === 'live'
              ? '● Live updates — streaming from the server'
              : streamStatus === 'connecting' || streamStatus === 'reconnecting'
                ? 'Reconnecting live updates…'
                : 'Live stream unavailable — refreshing every 5s'}
          </Text>
        ) : null}
        <AgentTimeline build={build} />
        <AgentActivity build={build} />
      </View>

      {build.testResults ? (
        <>
          <Text style={shared.sectionTitle}>Endpoint tests</Text>
          <View style={shared.card}>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>
              {build.testResults.results.filter((r) => r.ok).length}/
              {build.testResults.results.length} checks passed
              {build.testResults.testedAt ? ` · ${new Date(build.testResults.testedAt).toLocaleString()}` : ''}
            </Text>
            {build.testResults.results
              .filter((r) => !r.ok)
              .map((r) => (
                <Text key={r.name} style={[shared.errorText, { marginTop: 8 }]}>
                  ✕ {r.name}
                  {r.detail ? ` — ${r.detail}` : ''}
                </Text>
              ))}
            {build.testResults.results.every((r) => r.ok) ? (
              <Text style={[shared.mutedText, { marginTop: 8 }]}>
                Every endpoint check passed before publishing.
              </Text>
            ) : null}
          </View>
        </>
      ) : null}

      {build.liveCheck ? (
        <>
          <Text style={shared.sectionTitle}>Live check</Text>
          <View style={shared.card}>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>
              {build.liveCheck.ok === true
                ? 'Passed'
                : build.liveCheck.ok === false
                  ? 'Reported problems'
                  : 'No result yet'}
              {build.liveCheck.status ? ` · HTTP ${build.liveCheck.status}` : ''}
            </Text>
            {build.liveCheck.url ? (
              <Text style={[shared.mutedText, { marginTop: 4 }]}>{build.liveCheck.url}</Text>
            ) : null}
            {(build.liveCheck.checks ?? [])
              .filter((c) => !c.ok)
              .map((c) => (
                <Text key={c.name} style={[shared.errorText, { marginTop: 8 }]}>
                  ✕ {c.name}
                  {c.detail ? ` — ${c.detail}` : ''}
                </Text>
              ))}
          </View>
        </>
      ) : null}

      <Text style={shared.sectionTitle}>Actions</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <ActionButton
          label={busy === 'Redeploying…' ? 'Redeploying…' : 'Redeploy'}
          disabled={!!busy || !build.webDeploymentId}
          onPress={confirmRedeploy}
        />
        <ActionButton
          label={busy === 'Retrying…' ? 'Retrying…' : 'Retry'}
          disabled={!!busy || !canRetry}
          onPress={() => run('Retrying…', () => client.retryAgentBuild(buildId))}
        />
        <ActionButton
          label="Edit"
          disabled={!!busy || !canEdit}
          onPress={() => setShowEdit((v) => !v)}
        />
        <ActionButton label="Env vars" disabled={!!busy} onPress={() => setShowEnv((v) => !v)} />
      </View>
      <Text style={[shared.mutedText, { marginTop: 8 }]}>
        Retry only works on a failed build that never published a repository — the server
        rejects anything else. Edit needs a live app.
      </Text>

      {showEdit ? (
        <View style={{ marginTop: 16 }}>
          <Field
            label="What should change?"
            value={instruction}
            onChangeText={setInstruction}
            placeholder="e.g. Make the hero section blue and add a contact form"
            multiline
          />
          <Pressable
            onPress={submitEdit}
            disabled={!!busy}
            style={[shared.primaryButton, { marginTop: 12, opacity: busy ? 0.6 : 1 }]}
          >
            <Text style={shared.primaryButtonText}>
              {busy === 'Starting edit…' ? 'Starting edit…' : 'Start edit'}
            </Text>
          </Pressable>
          <Text style={[shared.mutedText, { marginTop: 8 }]}>
            An edit is its own build that reuses the original repo and deployment.
          </Text>
        </View>
      ) : null}

      {showEnv ? (
        <View style={{ marginTop: 16 }}>
          <Field
            label="New environment variables (KEY=value per line)"
            value={envText}
            onChangeText={setEnvText}
            placeholder="API_KEY=..."
            multiline
          />
          <Pressable
            onPress={submitEnv}
            disabled={!!busy}
            style={[shared.primaryButton, { marginTop: 12, opacity: busy ? 0.6 : 1 }]}
          >
            <Text style={shared.primaryButtonText}>
              {busy === 'Saving env…' ? 'Saving…' : 'Save env vars & restart'}
            </Text>
          </Pressable>
          <Text style={[shared.mutedText, { marginTop: 8 }]}>
            This replaces the app&apos;s variables and restarts it. Values are write-only — the
            API never returns them, so type every variable you want to keep.
          </Text>
        </View>
      ) : null}

      {build.buildLog ? (
        <>
          <Text style={shared.sectionTitle}>Build log</Text>
          <View style={[shared.card, { padding: 12 }]}>
            <ScrollView style={{ maxHeight: 320 }} nestedScrollEnabled>
              <Text selectable style={{ color: colors.muted, fontSize: 12, lineHeight: 17, fontFamily: 'monospace' }}>
                {build.buildLog}
              </Text>
            </ScrollView>
          </View>
        </>
      ) : (
        <View style={{ marginTop: 16 }}>
          <EmptyState title="No build log" body="The server returned no build log for this build." />
        </View>
      )}
    </ScrollView>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ paddingVertical: 6 }}>
      <Text style={{ color: colors.faint, fontSize: 12, fontWeight: '700' }}>{label.toUpperCase()}</Text>
      <Text style={{ color: colors.text, fontSize: 14, marginTop: 2 }}>{value || '—'}</Text>
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[shared.outlineButton, { opacity: disabled ? 0.5 : 1 }]}
    >
      <Text style={shared.outlineButtonText}>{label}</Text>
    </Pressable>
  );
}
