import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { EmptyState } from '../../../src/components/EmptyState';
import { StatusBadge } from '../../../src/components/StatusBadge';
import { Copyable, ErrCard, Field } from '../../../src/components/kit';
import { shared } from '../../../src/components/styles';
import { ToggleField } from '../../../src/components/ToggleField';
import {
  ApiError,
  booleanFieldValueFromEnv,
  deploymentName,
  envVarsFromFieldValues,
  formatUptime,
  parseEnvText,
  textFieldValueFromEnv,
  type AnyDeployment,
  type BotLog,
  type DeploymentMetrics,
  type DomainOrder,
  type PairingCode,
  type RestartSchedule,
} from '../../../src/lib/api';
import { colors } from '../../../src/lib/theme';
import { useSession } from '../../../src/state/session';

/**
 * Deployment detail / console.
 * Bots: GET /deployments/{id}, /logs, /metrics, /logs/search, /logs/export.
 *   Env edit (PUT /env — server MERGES sent keys into existing env;
 *   SESSION_ID locked; values are never returned for API keys, so only
 *   KEYS are shown and only new values you type are sent), Clone,
 *   Webhook (PUT + test), Restart schedule, Phone number (POST /phone),
 *   Pairing code (GET /paircode — the code the bot itself logs when it
 *   has no session; BeraHost does not generate it).
 * Web: GET /web-deployments/{id}, PATCH branch/autoDeploy, scannedVars,
 *   custom domain request + pay + verify, Open live URL.
 * There is NO logs endpoint for web deployments and NO dedicated restart
 * endpoint for either kind — Restart runs stop then start and says so.
 */
const LOG_TYPES = ['all', 'stdout', 'stderr', 'info', 'warn', 'error'] as const;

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
  const [note, setNote] = useState<string | null>(null);

  // Bot console state
  const [envValues, setEnvValues] = useState<Record<string, string>>({});
  // Bera AI env fields, initialised from the deployment env on load
  // (or the field defaults — the API hides env values for API keys).
  const [envFieldValues, setEnvFieldValues] = useState<Record<string, string | boolean> | null>(
    null,
  );
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookEvents, setWebhookEvents] = useState('crash,restart');
  const [webhookResult, setWebhookResult] = useState<string | null>(null);
  const [schedule, setSchedule] = useState<RestartSchedule | null>(null);
  const [schedTime, setSchedTime] = useState('03:00');
  const [schedTz, setSchedTz] = useState('Africa/Nairobi');
  const [schedEnabled, setSchedEnabled] = useState(true);
  const [schedNote, setSchedNote] = useState('');
  const [phone, setPhone] = useState('');
  const [pairCode, setPairCode] = useState<PairingCode | null>(null);
  const [pairLoading, setPairLoading] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchType, setSearchType] = useState<string>('all');
  const [searchTotal, setSearchTotal] = useState<number | null>(null);
  const [exportText, setExportText] = useState<string | null>(null);

  // Web console state
  const [branch, setBranch] = useState('');
  const [autoDeploy, setAutoDeploy] = useState(false);
  const [domainHost, setDomainHost] = useState('');
  const [domainOrder, setDomainOrder] = useState<DomainOrder | null>(null);
  const [domainPhone, setDomainPhone] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const d = isBot
        ? await client.getBotDeployment(numericId)
        : await client.getWebDeployment(numericId);
      setDep(d);
      if (isBot) {
        if (d.kind === 'bot' && d.bot && d.bot.envFields.length > 0) {
          setEnvFieldValues(
            Object.fromEntries(
              d.bot.envFields.map((f) => [
                f.env,
                f.type === 'boolean'
                  ? booleanFieldValueFromEnv(d.envVars, f)
                  : textFieldValueFromEnv(d.envVars, f),
              ]),
            ),
          );
        } else {
          setEnvFieldValues(null);
        }
        const [l, m, s] = await Promise.all([
          client.getBotLogs(numericId, 100),
          client.getBotMetrics(numericId).catch(() => null),
          client.getRestartSchedule(numericId).catch(() => null),
        ]);
        setLogs(l);
        setMetrics(m);
        setSchedule(s);
        if (s) {
          setSchedTime(s.restartTime);
          setSchedTz(s.timezone);
          setSchedEnabled(s.isEnabled);
          setSchedNote(s.note ?? '');
        }
      } else if (d.kind === 'web') {
        setBranch(d.branch);
        setAutoDeploy(d.autoDeploy ?? false);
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
    setSearchTotal(null);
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
    setNote(null);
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

  // ---- Bot console actions ----
  async function saveEnv() {
    const entered = Object.fromEntries(
      Object.entries(envValues).filter(([, v]) => v.trim() !== ''),
    );
    if (Object.keys(entered).length === 0) {
      setError('Type a new value for at least one variable. Blank fields are left unchanged.');
      return;
    }
    await run('Saving env…', () => client.updateBotEnv(numericId, entered));
    setEnvValues({});
    setNote('Env vars updated. Only the keys you typed were changed; the rest are untouched.');
  }

  // Bera AI env fields — PUT /deployments/{id}/env merges into the
  // stored env but does NOT restart the bot, so these take effect on the
  // next restart. The bot's WhatsApp commands flip the same settings
  // live without a restart. Deploy env is starting values only — the
  // bot's DB wins after the first run.
  async function saveEnvFields() {
    if (!envFieldValues || !bot) return;
    await run('Saving Bera AI settings…', () =>
      client.updateBotEnv(numericId, envVarsFromFieldValues(envFieldValues, bot.envFields)),
    );
    setNote(
      'Bera AI settings saved. Restart the bot for them to take effect — or flip them live from WhatsApp with the bot\u2019s own commands.',
    );
  }

  async function clone() {
    setBusy('Cloning…');
    setError(null);
    try {
      const c = await client.cloneBotDeployment(numericId);
      router.push(`/deployment/bot/${c.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Clone failed.');
    } finally {
      setBusy(null);
    }
  }

  async function saveWebhook() {
    await run('Saving webhook…', () =>
      client.updateBotWebhook(numericId, {
        webhookUrl: webhookUrl.trim() || undefined,
        events: webhookEvents
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    );
    setNote('Webhook saved (stored as WEBHOOK_URL / WEBHOOK_EVENTS env vars).');
  }

  async function testWebhook() {
    setBusy('Testing…');
    setError(null);
    try {
      const r = await client.testBotWebhook(numericId);
      setWebhookResult(
        r.success
          ? `Webhook test delivered (HTTP ${r.statusCode ?? '?'})`
          : `Webhook test failed (HTTP ${r.statusCode ?? '?'})`,
      );
    } catch (e) {
      setWebhookResult(e instanceof ApiError ? e.message : 'Webhook test failed.');
    } finally {
      setBusy(null);
    }
  }

  async function saveSchedule() {
    if (!/^\d{2}:\d{2}$/.test(schedTime.trim())) {
      setError('Restart time must be HH:MM, e.g. 03:00.');
      return;
    }
    await run('Saving schedule…', () =>
      client.saveRestartSchedule(numericId, {
        restartTime: schedTime.trim(),
        timezone: schedTz.trim() || 'Africa/Nairobi',
        isEnabled: schedEnabled,
        note: schedNote.trim() || undefined,
      }),
    );
    setNote('Restart schedule saved.');
  }

  async function deleteSchedule() {
    await run('Removing schedule…', () => client.deleteRestartSchedule(numericId));
    setSchedule(null);
    setNote('Restart schedule removed.');
  }

  async function savePhone() {
    if (!phone.trim()) {
      setError('Enter the WhatsApp phone number with country code, digits only.');
      return;
    }
    setBusy('Saving phone…');
    setError(null);
    try {
      const r = await client.setBotPhone(numericId, phone.trim());
      setNote(
        `Phone number ${r.phone ?? ''} saved${r.restarted ? ' — the bot was restarted to pick it up' : ' (bot was not running, so no restart was needed)'}.`,
      );
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save the phone number.');
    } finally {
      setBusy(null);
    }
  }

  async function loadPairCode() {
    setPairLoading(true);
    setError(null);
    try {
      setPairCode(await client.getPairingCode(numericId));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load the pairing code.');
    } finally {
      setPairLoading(false);
    }
  }

  async function searchLogs() {
    setLogsLoading(true);
    setError(null);
    try {
      const r = await client.searchBotLogs(numericId, {
        q: searchQ.trim() || undefined,
        type: searchType === 'all' ? undefined : searchType,
        limit: 100,
      });
      setLogs(r.logs);
      setSearchTotal(r.total);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Log search failed.');
    } finally {
      setLogsLoading(false);
    }
  }

  async function exportLogs() {
    setBusy('Exporting…');
    setError(null);
    try {
      const text = await client.exportBotLogs(numericId, 'txt');
      setExportText(text);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Log export failed.');
    } finally {
      setBusy(null);
    }
  }

  // ---- Web console actions ----
  async function saveWebSettings() {
    await run('Saving…', async () => {
      const r = await client.updateWebDeployment(numericId, {
        branch: branch.trim() || undefined,
        autoDeploy,
      });
      if (r.automationWarning) setNote(`Saved, but: ${r.automationWarning}`);
      else setNote('Web settings saved.');
    });
  }

  async function requestDomain() {
    if (!domainHost.trim()) {
      setError('Enter the domain name, e.g. example.com.');
      return;
    }
    setBusy('Requesting…');
    setError(null);
    try {
      const order = await client.createDomain(numericId, domainHost.trim().toLowerCase());
      setDomainOrder(order);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Domain request failed.');
    } finally {
      setBusy(null);
    }
  }

  async function payDomain() {
    if (!domainOrder || !domainPhone.trim()) {
      setError('Enter the M-Pesa phone number to pay for the domain.');
      return;
    }
    setBusy('Paying…');
    setError(null);
    try {
      const r = await client.payDomain(domainOrder.id, domainPhone.trim());
      setNote(`${r.message} Transaction ID: ${r.transactionId ?? 'unknown'}. Check the payment status in More → Payments — the domain is not verified until the order is paid.`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Domain payment failed.');
    } finally {
      setBusy(null);
    }
  }

  async function verifyDomain() {
    if (!domainOrder) return;
    setBusy('Verifying…');
    setError(null);
    try {
      const r = await client.verifyDomain(domainOrder.id);
      setNote(r.message || (r.verified ? 'Domain verified.' : 'Domain not verified yet.'));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Verification failed.');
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

  if (error && !dep) {
    return (
      <View style={shared.screen}>
        <View style={{ padding: 16 }}>
          <ErrCard message={error} onRetry={load} />
        </View>
      </View>
    );
  }

  if (!dep) return null;
  const uptime = metrics ? formatUptime(metrics.uptime) : null;
  const isRunning = dep.status === 'running';
  const isActive = dep.status === 'running' || dep.status === 'deploying';
  const bot = dep.kind === 'bot' ? dep.bot : null;
  const envKeys = bot
    ? [
        ...Object.keys(bot.requiredVars ?? {}),
        ...Object.keys(bot.optionalVars ?? {}),
      ].filter((k) => k !== 'SESSION_ID')
    : [];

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

      {error ? <ErrCard message={error} /> : null}
      {note ? (
        <View style={[shared.card, { marginTop: 16 }]}>
          <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>{note}</Text>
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
            <DetailRow label="Auto-deploy" value={dep.autoDeploy ? 'On' : 'Off'} />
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
        {isBot ? (
          <ActionButton label={busy === 'Cloning…' ? 'Cloning…' : 'Clone'} disabled={!!busy} onPress={clone} />
        ) : null}
      </View>
      <Text style={[shared.mutedText, { marginTop: 8 }]}>
        Restart is stop-then-start: the platform has no dedicated restart endpoint.
        {isBot
          ? ' Clone copies the bot without its SESSION_ID — add a new one to start the copy.'
          : ''}
      </Text>

      {dep.kind === 'web' && dep.publicUrl ? (
        <Pressable
          onPress={() => Linking.openURL(dep.publicUrl)}
          style={[shared.primaryButton, { marginTop: 16 }]}
        >
          <Text style={shared.primaryButtonText}>Open live URL</Text>
        </Pressable>
      ) : null}

      {isBot ? (
        <>
          <Text style={shared.sectionTitle}>Environment variables</Text>
          <View style={shared.card}>
            <Text style={shared.mutedText}>
              The API never returns env values for API keys, so only KEYS are shown and no
              current value is displayed. Type a new value to change it — blank fields are left
              unchanged. The server merges what you send into the existing env.
            </Text>
            {dep.kind === 'bot' && dep.sessionIdLocked ? (
              <Text style={[shared.mutedText, { marginTop: 8 }]}>
                SESSION_ID is locked and cannot be changed — delete and redeploy with a new
                session ID.
              </Text>
            ) : null}
            {envKeys.length === 0 ? (
              <Text style={[shared.mutedText, { marginTop: 8 }]}>
                This bot template lists no env var keys. Use Deploy new to set variables.
              </Text>
            ) : (
              envKeys.map((k) => (
                <View key={k} style={{ marginTop: 12 }}>
                  <Text style={shared.label}>{k}</Text>
                  <TextInput
                    style={shared.input}
                    value={envValues[k] ?? ''}
                    onChangeText={(v) => setEnvValues((prev) => ({ ...prev, [k]: v }))}
                    placeholder="New value (blank = unchanged)"
                    placeholderTextColor={colors.faint}
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry
                  />
                </View>
              ))
            )}
            <Pressable
              onPress={saveEnv}
              disabled={!!busy}
              style={[shared.outlineButton, { marginTop: 14, alignSelf: 'flex-start' }]}
            >
              <Text style={shared.outlineButtonText}>
                {busy === 'Saving env…' ? 'Saving…' : 'Save env vars'}
              </Text>
            </Pressable>
          </View>

          {bot && bot.envFields.length > 0 && envFieldValues ? (
            <>
              <Text style={shared.sectionTitle}>Bera AI settings</Text>
              <View style={shared.card}>
                <Text style={shared.mutedText}>
                  Saved as env vars (switches on = true, off = false; blank keys are
                  left unset). They take effect after the bot is restarted — the
                  bot&apos;s WhatsApp commands flip the same settings live without a
                  restart.
                  {dep.kind === 'bot' && dep.envVars === undefined
                    ? ' Current values are not shown (the API hides env values for this login), so these start from the field defaults.'
                    : ''}
                </Text>
                {bot.envFields.filter((f) => f.type === 'text').length > 0 ? (
                  <>
                    <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700', marginTop: 12 }}>
                      Your details
                    </Text>
                    {bot.envFields
                      .filter((f) => f.type === 'text')
                      .map((f) => (
                        <View key={f.env} style={{ marginTop: 10 }}>
                          <Text style={shared.label}>
                            {f.label}
                            {f.required ? ' *' : ''}
                          </Text>
                          <TextInput
                            style={shared.input}
                            value={
                              typeof envFieldValues[f.env] === 'string'
                                ? (envFieldValues[f.env] as string)
                                : ''
                            }
                            onChangeText={(v) =>
                              setEnvFieldValues((prev) => (prev ? { ...prev, [f.env]: v } : prev))
                            }
                            placeholder={f.desc}
                            placeholderTextColor={colors.faint}
                            autoCapitalize="none"
                            autoCorrect={false}
                            keyboardType={f.env.includes('NUMBER') ? 'phone-pad' : 'default'}
                          />
                        </View>
                      ))}
                  </>
                ) : null}
                {bot.envFields.filter((f) => f.type === 'boolean').length > 0 ? (
                  <>
                    <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700', marginTop: 12 }}>
                      Bot features
                    </Text>
                    {bot.envFields
                      .filter((f) => f.type === 'boolean')
                      .map((f) => (
                        <ToggleField
                          key={f.env}
                          label={f.label}
                          desc={f.desc}
                          envLine={`${f.env} · default ${f.default === true ? 'on' : 'off'}`}
                          value={
                            typeof envFieldValues[f.env] === 'boolean'
                              ? (envFieldValues[f.env] as boolean)
                              : f.default === true
                          }
                          onChange={(v) =>
                            setEnvFieldValues((prev) => (prev ? { ...prev, [f.env]: v } : prev))
                          }
                        />
                      ))}
                  </>
                ) : null}
                {bot.envFields.filter((f) => f.type === 'secret').length > 0 ? (
                  <>
                    <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700', marginTop: 12 }}>
                      AI keys
                    </Text>
                    <Text style={[shared.mutedText, { marginTop: 4 }]}>
                      Blank = unchanged. Type a new value to set or replace a key.
                    </Text>
                    {bot.envFields
                      .filter((f) => f.type === 'secret')
                      .map((f) => (
                        <View key={f.env} style={{ marginTop: 10 }}>
                          <Text style={shared.label}>{f.label}</Text>
                          <TextInput
                            style={shared.input}
                            value={
                              typeof envFieldValues[f.env] === 'string'
                                ? (envFieldValues[f.env] as string)
                                : ''
                            }
                            onChangeText={(v) =>
                              setEnvFieldValues((prev) => (prev ? { ...prev, [f.env]: v } : prev))
                            }
                            placeholder={f.desc}
                            placeholderTextColor={colors.faint}
                            autoCapitalize="none"
                            autoCorrect={false}
                            secureTextEntry
                          />
                        </View>
                      ))}
                  </>
                ) : null}
                <Pressable
                  onPress={saveEnvFields}
                  disabled={!!busy}
                  style={[shared.outlineButton, { marginTop: 14, alignSelf: 'flex-start' }]}
                >
                  <Text style={shared.outlineButtonText}>
                    {busy === 'Saving Bera AI settings…' ? 'Saving…' : 'Save Bera AI settings'}
                  </Text>
                </Pressable>
              </View>
            </>
          ) : null}

          <Text style={shared.sectionTitle}>Webhook</Text>
          <View style={shared.card}>
            <Field
              label="Webhook URL"
              value={webhookUrl}
              onChangeText={setWebhookUrl}
              placeholder="https://…"
              keyboardType="url"
            />
            <Field
              label="Events (comma-separated)"
              value={webhookEvents}
              onChangeText={setWebhookEvents}
              placeholder="crash,restart"
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <ActionButton label={busy === 'Saving webhook…' ? 'Saving…' : 'Save webhook'} disabled={!!busy} onPress={saveWebhook} />
              <ActionButton label={busy === 'Testing…' ? 'Testing…' : 'Test webhook'} disabled={!!busy} onPress={testWebhook} />
            </View>
            {webhookResult ? (
              <Text style={[shared.mutedText, { marginTop: 10 }]}>{webhookResult}</Text>
            ) : null}
            <Text style={[shared.mutedText, { marginTop: 8 }]}>
              Saved as WEBHOOK_URL / WEBHOOK_EVENTS env vars. Test needs a webhook URL set
              first — the server answers 400 without one.
            </Text>
          </View>

          <Text style={shared.sectionTitle}>Restart schedule</Text>
          <View style={shared.card}>
            <Text style={shared.mutedText}>
              {schedule
                ? `Current: ${schedule.restartTime} ${schedule.timezone} · ${schedule.isEnabled ? 'enabled' : 'disabled'}${schedule.nextRestartAt ? ` · next ${new Date(schedule.nextRestartAt).toLocaleString()}` : ''}`
                : 'No restart schedule set for this bot.'}
            </Text>
            <Field label="Restart time (HH:MM)" value={schedTime} onChangeText={setSchedTime} placeholder="03:00" />
            <Field label="Timezone" value={schedTz} onChangeText={setSchedTz} placeholder="Africa/Nairobi" />
            <Pressable
              onPress={() => setSchedEnabled((v) => !v)}
              style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
            >
              <Text style={shared.outlineButtonText}>
                {schedEnabled ? 'Enabled ✓' : 'Disabled'}
              </Text>
            </Pressable>
            <Field label="Note (optional)" value={schedNote} onChangeText={setSchedNote} placeholder="Why this schedule?" />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <ActionButton label={busy === 'Saving schedule…' ? 'Saving…' : 'Save schedule'} disabled={!!busy} onPress={saveSchedule} />
              {schedule ? (
                <ActionButton label={busy === 'Removing schedule…' ? 'Removing…' : 'Remove schedule'} disabled={!!busy} onPress={deleteSchedule} />
              ) : null}
            </View>
          </View>

          <Text style={shared.sectionTitle}>Phone number (pairing / link)</Text>
          <View style={shared.card}>
            <Field
              label="WhatsApp number"
              value={phone}
              onChangeText={setPhone}
              placeholder="254712345678"
              keyboardType="phone-pad"
            />
            <Text style={[shared.mutedText, { marginTop: 6 }]}>
              Saved as the PHONE_NUMBER env var. If the bot is running it is restarted so it
              picks up the new number.
            </Text>
            <Pressable
              onPress={savePhone}
              disabled={!!busy}
              style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
            >
              <Text style={shared.outlineButtonText}>
                {busy === 'Saving phone…' ? 'Saving…' : 'Save phone number'}
              </Text>
            </Pressable>
          </View>

          <Text style={shared.sectionTitle}>Pairing code</Text>
          <View style={shared.card}>
            <Text style={[shared.mutedText]}>
              The bot prints a pairing code when it is running without a
              WhatsApp session. BeraHost does not generate the code — this
              shows the latest one the bot logged. Save the phone number
              above and start the bot first, then fetch the code here.
            </Text>
            <Pressable
              onPress={loadPairCode}
              disabled={pairLoading}
              style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
            >
              <Text style={shared.outlineButtonText}>
                {pairLoading ? 'Fetching…' : pairCode ? 'Refresh pairing code' : 'Get pairing code'}
              </Text>
            </Pressable>
            {pairCode ? (
              pairCode.code ? (
                <>
                  <Copyable label="Pairing code — enter it promptly in WhatsApp" value={pairCode.code} mono />
                  <Text style={[shared.mutedText, { marginTop: 8 }]}>
                    For: {pairCode.phone ?? 'unknown number'}
                    {pairCode.detectedAt
                      ? ` · detected ${new Date(pairCode.detectedAt).toLocaleString()}`
                      : ''}
                  </Text>
                  <Text style={[shared.mutedText, { marginTop: 8 }]}>
                    In WhatsApp: Linked Devices → Link a device → Link with
                    phone number instead. The code stops working once the bot
                    connects — if it fails, refresh here for a fresh one.
                  </Text>
                </>
              ) : (
                <Text style={[shared.mutedText, { marginTop: 12 }]}>
                  No pairing code detected yet. The bot only prints one while
                  it is running without a session — check the bot is started
                  and wait a few seconds, then refresh.
                </Text>
              )
            ) : null}
          </View>
        </>
      ) : (
        <>
          <Text style={shared.sectionTitle}>Web settings</Text>
          <View style={shared.card}>
            <Field label="Branch" value={branch} onChangeText={setBranch} placeholder="main" />
            <Pressable
              onPress={() => setAutoDeploy((v) => !v)}
              style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
            >
              <Text style={shared.outlineButtonText}>
                Auto-deploy: {autoDeploy ? 'On ✓' : 'Off'}
              </Text>
            </Pressable>
            <Text style={[shared.mutedText, { marginTop: 8 }]}>
              Auto-deploy installs a GitHub webhook so pushes to this branch redeploy
              automatically.
            </Text>
            <Pressable
              onPress={saveWebSettings}
              disabled={!!busy}
              style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
            >
              <Text style={shared.outlineButtonText}>
                {busy === 'Saving…' ? 'Saving…' : 'Save web settings'}
              </Text>
            </Pressable>
          </View>

          <Text style={shared.sectionTitle}>Scanned variables</Text>
          <View style={shared.card}>
            {dep.kind === 'web' && dep.scannedVars.length > 0 ? (
              <Text style={{ color: colors.text, fontSize: 14, lineHeight: 22 }}>
                {dep.kind === 'web' ? dep.scannedVars.join(', ') : ''}
              </Text>
            ) : (
              <Text style={shared.mutedText}>
                No variables were detected when this repo was scanned.
              </Text>
            )}
            <Text style={[shared.mutedText, { marginTop: 8 }]}>
              Variables the platform found in this repository at deploy time.
            </Text>
          </View>

          <Text style={shared.sectionTitle}>Custom domain</Text>
          <View style={shared.card}>
            <Text style={shared.mutedText}>
              Custom domains are a Gold-plan feature and need the payments scope (KES 134).
            </Text>
            <Field
              label="Domain name"
              value={domainHost}
              onChangeText={setDomainHost}
              placeholder="example.com"
              keyboardType="url"
            />
            <Pressable
              onPress={requestDomain}
              disabled={!!busy}
              style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
            >
              <Text style={shared.outlineButtonText}>
                {busy === 'Requesting…' ? 'Requesting…' : 'Request domain'}
              </Text>
            </Pressable>
            {domainOrder ? (
              <>
                <Text style={[shared.mutedText, { marginTop: 12 }]}>
                  {domainOrder.message}
                  {' '}Amount: KES {domainOrder.amountKes}
                  {domainOrder.adminFree ? ' (free for admin)' : ''}.
                </Text>
                <Copyable label="Verification token — shown once, save it now" value={domainOrder.verificationToken ?? 'No token returned'} mono />
                <Text style={[shared.mutedText, { marginTop: 8 }]}>
                  Add a TXT record at _berahost.{domainOrder.hostname} with this token, then pay
                  (if not admin-free) and verify below.
                </Text>
                <Field
                  label="M-Pesa phone for the KES 134 domain payment"
                  value={domainPhone}
                  onChangeText={setDomainPhone}
                  placeholder="254712345678"
                  keyboardType="phone-pad"
                />
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                  <ActionButton label={busy === 'Paying…' ? 'Paying…' : 'Pay KES 134'} disabled={!!busy} onPress={payDomain} />
                  <ActionButton label={busy === 'Verifying…' ? 'Verifying…' : 'Verify domain'} disabled={!!busy} onPress={verifyDomain} />
                </View>
                <Text style={[shared.mutedText, { marginTop: 8 }]}>
                  Verification needs the order paid first — the server answers 400 until then.
                </Text>
              </>
            ) : null}
          </View>
        </>
      )}

      <Text style={shared.sectionTitle}>Logs</Text>
      {isBot ? (
        <View style={[shared.card, { padding: 12 }]}>
          <Field label="Search logs" value={searchQ} onChangeText={setSearchQ} placeholder="Search log lines…" />
          <Text style={[shared.label, { marginTop: 12 }]}>Type</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {LOG_TYPES.map((t) => (
              <Pressable
                key={t}
                onPress={() => setSearchType(t)}
                style={[
                  shared.outlineButton,
                  { borderColor: searchType === t ? colors.red : colors.border },
                ]}
              >
                <Text style={shared.outlineButtonText}>{t}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            <ActionButton label={logsLoading ? 'Searching…' : 'Search'} disabled={logsLoading} onPress={searchLogs} />
            <ActionButton label={logsLoading ? 'Refreshing…' : 'Refresh logs'} disabled={logsLoading} onPress={refreshLogs} />
            <ActionButton label={busy === 'Exporting…' ? 'Exporting…' : 'Export logs'} disabled={!!busy} onPress={exportLogs} />
          </View>
          {searchTotal !== null ? (
            <Text style={[shared.mutedText, { marginTop: 10 }]}>{searchTotal} matching log lines.</Text>
          ) : null}
          {logs.length === 0 ? (
            <View style={{ marginTop: 12 }}>
              <EmptyState title="No logs yet" body="This deployment has no stored log lines." />
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 320, marginTop: 12 }} nestedScrollEnabled>
              {logs.map((l) => (
                <Text key={l.id} style={{ color: colors.muted, fontSize: 12, lineHeight: 17, fontFamily: 'monospace' }}>
                  {l.logLine}
                </Text>
              ))}
            </ScrollView>
          )}
          {exportText !== null ? (
            <View style={{ marginTop: 16 }}>
              <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>
                Exported logs ({exportText.split('\n').length} lines, fetched as text from the server)
              </Text>
              <ScrollView style={{ maxHeight: 320, marginTop: 8 }} nestedScrollEnabled>
                <Text selectable style={{ color: colors.muted, fontSize: 12, lineHeight: 17, fontFamily: 'monospace' }}>
                  {exportText || '(empty)'}
                </Text>
              </ScrollView>
              <Pressable
                onPress={() => Clipboard.setStringAsync(exportText)}
                style={[shared.outlineButton, { marginTop: 10, alignSelf: 'flex-start' }]}
              >
                <Text style={shared.outlineButtonText}>Copy exported logs</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : (
        <EmptyState
          title="Logs not available for web deployments"
          body="The platform has no logs endpoint for web deployments, so nothing is shown here rather than invented log lines."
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
