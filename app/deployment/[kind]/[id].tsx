import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { EmptyState } from '../../../src/components/EmptyState';
import { StatusBadge } from '../../../src/components/StatusBadge';
import { shared } from '../../../src/components/styles';
import {
  ApiError,
  deploymentName,
  formatUptime,
  type AnyDeployment,
  type BotLog,
  type DeploymentMetrics,
} from '../../../src/lib/api';
import { colors } from '../../../src/lib/theme';
import { useSession } from '../../../src/state/session';

/**
 * Deployment detail.
 * - Bots: GET /deployments/{id}, /logs, /metrics. Start/stop/delete are real.
 * - Web: GET /web-deployments/{id}. Start/stop/delete are real.
 * - There is NO logs endpoint for web deployments and NO dedicated
 *   restart endpoint for either kind — Restart runs stop then start
 *   and the button says so.
 */
export default function DeploymentDetailScreen() {
  const { kind, id } = useLocalSearchParams<{ kind: string; id: string }>();
  const numericId = Number(id);
  const isBot = kind === 'bot';
  const { client } = useSession();
  const router = useRouter();
  const [dep, setDep] = useState<AnyDeployment | null>(null);
  const [logs, setLogs] = useState<BotLog[]>([]);
  const [metrics, setMetrics] = useState<DeploymentMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [logsLoading, setLogsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const d = isBot
        ? await client.getBotDeployment(numericId)
        : await client.getWebDeployment(numericId);
      setDep(d);
      if (isBot) {
        const [l, m] = await Promise.all([
          client.getBotLogs(numericId, 100),
          client.getBotMetrics(numericId).catch(() => null),
        ]);
        setLogs(l);
        setMetrics(m);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load this deployment.');
    } finally {
      setLoading(false);
    }
  }, [client, isBot, numericId]);

  useEffect(() => {
    load();
  }, [load]);

  async function refreshLogs() {
    if (!isBot) return;
    setLogsLoading(true);
    try {
      setLogs(await client.getBotLogs(numericId, 100));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not refresh logs.');
    } finally {
      setLogsLoading(false);
    }
  }

  async function run(label: string, fn: () => Promise<unknown>) {
    setBusy(label);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : `${label} failed.`);
    } finally {
      setBusy(null);
    }
  }

  function confirmDelete() {
    Alert.alert(
      'Delete deployment?',
      `This permanently deletes "${dep ? deploymentName(dep) : ''}" from BeraHost. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setBusy('Deleting…');
            try {
              if (isBot) await client.deleteBotDeployment(numericId);
              else await client.deleteWebDeployment(numericId);
              router.back();
            } catch (e) {
              setError(e instanceof ApiError ? e.message : 'Delete failed.');
              setBusy(null);
            }
          },
        },
      ],
    );
  }

  if (loading) {
    return (
      <View style={[shared.screen, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.red} size="large" />
      </View>
    );
  }

  if (error && !dep) {
    return (
      <View style={shared.screen}>
        <View style={[shared.card, { margin: 16 }]}>
          <Text style={shared.errorText}>{error}</Text>
        </View>
      </View>
    );
  }

  if (!dep) return null;
  const uptime = metrics ? formatUptime(metrics.uptime) : null;
  const isRunning = dep.status === 'running';
  const isActive = dep.status === 'running' || dep.status === 'deploying';

  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.scroll}>
      <View style={shared.row}>
        <Text style={[shared.heading, { flex: 1 }]}>{deploymentName(dep)}</Text>
        <StatusBadge status={dep.status} />
      </View>
      <Text style={[shared.mutedText, { marginTop: 6 }]}>
        {dep.kind === 'bot' ? 'Bot' : 'Web app'} · ID {dep.id} · Created{' '}
        {dep.createdAt ? new Date(dep.createdAt).toLocaleString() : 'unknown'}
      </Text>

      {error ? (
        <View style={[shared.card, { marginTop: 16 }]}>
          <Text style={shared.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={[shared.card, { marginTop: 16 }]}>
        {dep.kind === 'bot' ? (
          <>
            <DetailRow label="Bot" value={dep.bot?.name ?? `Bot #${dep.botId}`} />
            <DetailRow label="Repository" value={dep.bot?.repoUrl ?? ''} />
            <DetailRow label="Platform" value={dep.platform ?? '—'} />
            <DetailRow
              label="Storage"
              value={`${dep.storageUsedMb} MB of ${dep.storageLimitMb} MB`}
            />
            <DetailRow label="Session locked" value={dep.sessionIdLocked ? 'Yes' : 'No'} />
          </>
        ) : (
          <>
            <DetailRow label="Repository" value={dep.repoUrl} />
            <DetailRow label="Branch" value={dep.branch} />
            <DetailRow label="Public URL" value={dep.publicUrl || '—'} />
            <DetailRow label="Slug" value={dep.slug} />
            {dep.lastCommitMessage ? (
              <DetailRow label="Last commit" value={dep.lastCommitMessage} />
            ) : null}
          </>
        )}
        {uptime ? <DetailRow label="Uptime" value={uptime} /> : null}
        {metrics && dep.kind === 'bot' ? (
          <>
            <DetailRow label="CPU" value={`${metrics.cpu.toFixed(1)}%`} />
            <DetailRow label="Memory" value={`${metrics.memMb.toFixed(0)} MB`} />
            <DetailRow label="Logs (last hour)" value={String(metrics.logsLastHour)} />
          </>
        ) : null}
        {!uptime && dep.kind === 'bot' ? (
          <Text style={[shared.mutedText, { marginTop: 8 }]}>
            Uptime is only reported while the bot is running (GET /deployments/{'{id}'}/metrics).
          </Text>
        ) : null}
      </View>

      <Text style={shared.sectionTitle}>Actions</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {isRunning ? (
          <ActionButton
            label={busy === 'Stopping…' ? 'Stopping…' : 'Stop'}
            disabled={!!busy}
            onPress={() =>
              run('Stopping…', () =>
                isBot ? client.stopBotDeployment(numericId) : client.stopWebDeployment(numericId),
              )
            }
          />
        ) : (
          <ActionButton
            label={busy === 'Starting…' ? 'Starting…' : 'Start'}
            disabled={!!busy}
            onPress={() =>
              run('Starting…', () =>
                isBot ? client.startBotDeployment(numericId) : client.startWebDeployment(numericId),
              )
            }
          />
        )}
        <ActionButton
          label={busy === 'Restarting…' ? 'Restarting…' : 'Restart'}
          disabled={!!busy || !isActive}
          onPress={() =>
            run('Restarting…', () =>
              isBot ? client.restartBotDeployment(numericId) : client.restartWebDeployment(numericId),
            )
          }
        />
        <ActionButton label="Delete" danger disabled={!!busy} onPress={confirmDelete} />
      </View>
      <Text style={[shared.mutedText, { marginTop: 8 }]}>
        Restart is stop-then-start: the platform has no dedicated restart endpoint.
      </Text>

      <Text style={shared.sectionTitle}>Logs</Text>
      {isBot ? (
        <View style={[shared.card, { padding: 12 }]}>
          <Pressable
            onPress={refreshLogs}
            disabled={logsLoading}
            style={[shared.outlineButton, { alignSelf: 'flex-start', marginBottom: 12 }]}
          >
            <Text style={shared.outlineButtonText}>{logsLoading ? 'Refreshing…' : 'Refresh logs'}</Text>
          </Pressable>
          {logs.length === 0 ? (
            <EmptyState title="No logs yet" body="This deployment has no stored log lines." />
          ) : (
            <ScrollView style={{ maxHeight: 320 }} nestedScrollEnabled>
              {logs.map((l) => (
                <Text key={l.id} style={{ color: colors.muted, fontSize: 12, lineHeight: 17, fontFamily: 'monospace' }}>
                  {l.logLine}
                </Text>
              ))}
            </ScrollView>
          )}
        </View>
      ) : (
        <EmptyState
          title="Logs not available for web deployments"
          body="The platform has no logs endpoint for web deployments in v1, so nothing is shown here rather than invented log lines."
        />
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
  danger,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        shared.outlineButton,
        danger ? { borderColor: colors.red } : null,
        { opacity: disabled ? 0.5 : 1 },
      ]}
    >
      <Text style={[shared.outlineButtonText, danger ? { color: colors.red } : null]}>{label}</Text>
    </Pressable>
  );
}
