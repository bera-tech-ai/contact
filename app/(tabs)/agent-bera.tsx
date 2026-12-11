import { useFocusEffect, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Field } from '../../src/components/kit';
import { GithubConnectCard } from '../../src/components/GithubConnectCard';
import { AgentActivity, AgentTimeline } from '../../src/components/AgentTimeline';
import { shared } from '../../src/components/styles';
import { StatusBadge } from '../../src/components/StatusBadge';
import {
  AGENT_BUILD_IN_FLIGHT,
  ApiError,
  parseEnvText,
  relativeTime,
  type AgentBuild,
  type GithubStatus,
} from '../../src/lib/api';
import {
  AGENT_GREETING,
  AGENT_HELP_TEXT,
  QUICK_PROMPTS,
  applyStreamEvent,
  detectIntent,
  formatElapsedMs,
  newMessage,
  statusNarration,
  trimMessages,
  turnElapsedMs,
  type ChatMessage,
} from '../../src/lib/agentChat';
import {
  AgentStreamClient,
  type AgentStreamStatus,
} from '../../src/lib/agentStream';
import { loadChatHistory, saveChatHistory, clearChatHistory } from '../../src/lib/storage';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

interface PendingBuild {
  prompt: string;
  useBuiltinDb: boolean;
  apiUrl: string;
  envText: string;
}

const IN_FLIGHT = AGENT_BUILD_IN_FLIGHT as readonly string[];

/**
 * Agent Bera, as a Manus-style chat — the way Bera AI works on WhatsApp.
 *
 * Top of the tab is the task list: every past Agent Bera build with its
 * status badge, tap to open the detail. The big "+ New task" button
 * focuses the composer. Below, the chat: the user talks in plain
 * language (English, Kiswahili or Sheng — the prompt goes to the server
 * exactly as written). Before anything is built, the chat shows a
 * confirmation card and only "Build it" calls POST /agent-bera/builds;
 * the server itself plans first and stops at "awaiting_confirm", so a
 * build created on the server is confirmed from this tab with
 * POST /agent-bera/builds/:id/confirm — either the "I confirm" button
 * on its card or the words "I confirm" / "Build it" in chat
 * (detectIntent routes those to the confirm endpoint, never to a new
 * build). While a build runs, this tab
 * subscribes to the server's SSE stream for that build (agentStream.ts)
 * and merges events live; the 5s REST poll is only the fallback when
 * the stream is unavailable on the host. Each status change (planning →
 * generating → testing → publishing → deploying → verifying →
 * live/failed) is narrated exactly as the server reports it — never
 * claiming success early. Each agent turn shows "Worked for Xs" (from the
 * server's createdAt to the turn) and an activity timeline — Build →
 * Verification → Publish — plus the build's own log lines as activity
 * rows, each with its real timestamp and classification. Every row is
 * real server evidence only: the timestamped build log, endpoint-test
 * counts, live-check result, repo, live URL, and — once the platform
 * records them — shell commands with exit codes and files touched.
 * The platform executor records no shell commands today, so a missing
 * field renders "not recorded by server", never a staged count.
 *
 * Honest limits: no log streaming endpoint exists — polling is the
 * mechanism. No natural-language endpoint exists — intent routing here
 * is simple keyword rules (see agentChat.ts), the server gets the raw
 * prompt. Build cards show Deploy/Redeploy/Retry and the live URL from
 * the server, nothing invented.
 */
export default function AgentBeraScreen() {
  const router = useRouter();
  const { client, apiKey, hostId } = useSession();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [builds, setBuilds] = useState<AgentBuild[]>([]);
  const [historyReady, setHistoryReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingBuild | null>(null);
  const [pendingMsgId, setPendingMsgId] = useState<string | null>(null);
  const [showOptions, setShowOptions] = useState(false);
  // GitHub connection, inline on this tab (same calls as More → GitHub).
  // State lives here so the card renders in two places — under the
  // header and inside the pending-build card — without going stale.
  const [githubStatus, setGithubStatus] = useState<GithubStatus | null>(null);
  const [githubLoading, setGithubLoading] = useState(true);
  const [githubError, setGithubError] = useState<string | null>(null);
  const [githubToken, setGithubToken] = useState('');
  const [githubBusy, setGithubBusy] = useState<string | null>(null);
  const [githubNote, setGithubNote] = useState<string | null>(null);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const inputRef = useRef<TextInput>(null);
  const streamsRef = useRef(new Map<number, AgentStreamClient>());
  const [streamByBuild, setStreamByBuild] = useState<Record<number, AgentStreamStatus>>({});
  const prevStatusRef = useRef<Record<number, string>>({});
  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;

  const buildsById = useCallback(
    (id: number) => builds.find((b) => b.id === id) ?? null,
    [builds],
  );

  /** Latest build this chat is talking about (most recent build card). */
  const latestChatBuild = useCallback((): AgentBuild | null => {
    for (let i = messagesRef.current.length - 1; i >= 0; i--) {
      const m = messagesRef.current[i];
      if (m.buildId) {
        const b = buildsById(m.buildId);
        if (b) return b;
      }
    }
    return null;
  }, [buildsById]);

  const append = useCallback((msg: ChatMessage) => {
    setMessages((prev) => trimMessages([...prev, msg]));
  }, []);

  // ---- Load: chat history + builds ----
  useEffect(() => {
    (async () => {
      const saved = await loadChatHistory(hostId);
      if (saved.length > 0) {
        setMessages(saved);
      } else {
        setMessages([newMessage('agent', AGENT_GREETING, { kind: 'info' })]);
      }
      setHistoryReady(true);
    })();
  }, [hostId]);

  useEffect(() => {
    if (historyReady) void saveChatHistory(hostId, messages);
  }, [messages, historyReady, hostId]);

  const loadBuilds = useCallback(async () => {
    if (!apiKey) return;
    try {
      const list = await client.listAgentBuilds();
      setBuilds(list);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof ApiError ? e.message : 'Could not load Agent Bera builds.');
    }
  }, [client, apiKey]);

  // ---- GitHub connect/disconnect, inline (same endpoints as More → GitHub) ----
  const loadGithub = useCallback(async () => {
    if (!apiKey) return;
    setGithubError(null);
    try {
      setGithubStatus(await client.githubStatus());
    } catch (e) {
      setGithubError(e instanceof ApiError ? e.message : 'Could not load GitHub status.');
    } finally {
      setGithubLoading(false);
    }
  }, [client, apiKey]);

  useFocusEffect(
    useCallback(() => {
      loadBuilds();
      void loadGithub();
    }, [loadBuilds, loadGithub]),
  );

  async function connectGithub() {
    const value = githubToken.trim();
    if (value.length < 20 || /\s/.test(value)) {
      setGithubError('That does not look like a GitHub token. Paste the whole token with no spaces.');
      return;
    }
    setGithubBusy('Connecting…');
    setGithubError(null);
    setGithubNote(null);
    try {
      // Sent once over HTTPS; the server verifies it against GitHub and
      // stores it encrypted. Never stored in this app — cleared on success.
      const s = await client.connectGithubWithToken(value);
      setGithubToken('');
      setGithubStatus(s);
      setGithubNote(`Connected as ${s.login ?? 'GitHub user'}.`);
    } catch (e) {
      setGithubError(e instanceof ApiError ? e.message : 'Could not connect GitHub.');
    } finally {
      setGithubBusy(null);
    }
  }

  function confirmDisconnectGithub() {
    Alert.alert(
      'Disconnect GitHub',
      'This removes the GitHub link from your BeraHost account and revokes the stored token where possible. Deployments already made keep working, but new GitHub deploys will need a fresh connection.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: async () => {
            setGithubBusy('Disconnecting…');
            setGithubError(null);
            setGithubNote(null);
            try {
              const r = await client.disconnectGithub();
              setGithubNote(r.message);
              await loadGithub();
            } catch (e) {
              setGithubError(e instanceof ApiError ? e.message : 'Could not disconnect GitHub.');
            } finally {
              setGithubBusy(null);
            }
          },
        },
      ],
    );
  }

  function githubCard() {
    return (
      <GithubConnectCard
        status={githubStatus}
        loading={githubLoading}
        error={githubError}
        token={githubToken}
        onTokenChange={setGithubToken}
        busy={githubBusy}
        note={githubNote}
        onConnect={connectGithub}
        onDisconnect={confirmDisconnectGithub}
        onRetry={() => void loadGithub()}
      />
    );
  }

  // ---- Real-time stream per in-flight build; REST poll is the fallback ----
  // Each in-flight build gets one SSE stream (agentStream.ts). Events
  // merge into `builds` via applyStreamEvent, so the narration effect
  // below sees them exactly like a poll refresh. A stream that reports
  // `fallback` (endpoint not on this host yet, or reconnects exhausted)
  // leaves that build on the 5s REST poll. No polling while a build's
  // stream is live, connecting, or reconnecting.
  useEffect(() => {
    if (!apiKey) return;
    const wanted = new Set(builds.filter((b) => IN_FLIGHT.includes(b.status)).map((b) => b.id));
    for (const [id, stream] of streamsRef.current) {
      if (!wanted.has(id)) {
        stream.close();
        streamsRef.current.delete(id);
        setStreamByBuild((prev) => {
          if (!(id in prev)) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }
    }
    for (const id of wanted) {
      if (streamsRef.current.has(id)) continue;
      const stream = client.streamAgentBuild(id, {
        onEvent: (event) => {
          setBuilds((prev) => prev.map((b) => (b.id === id ? applyStreamEvent(b, event) : b)));
        },
        onStatus: (status) => {
          setStreamByBuild((prev) => (prev[id] === status ? prev : { ...prev, [id]: status }));
        },
      });
      streamsRef.current.set(id, stream);
      stream.start();
    }
  }, [builds, apiKey, client]);

  // Close every stream when the tab unmounts.
  useEffect(
    () => () => {
      for (const stream of streamsRef.current.values()) stream.close();
      streamsRef.current.clear();
    },
    [],
  );

  // ---- REST poll ONLY for in-flight builds without a working stream ----
  const needsPoll = builds.some(
    (b) =>
      IN_FLIGHT.includes(b.status) &&
      streamByBuild[b.id] !== 'live' &&
      streamByBuild[b.id] !== 'connecting' &&
      streamByBuild[b.id] !== 'reconnecting',
  );
  useEffect(() => {
    if (!needsPoll) return;
    const t = setInterval(() => {
      void loadBuilds();
    }, 5000);
    return () => clearInterval(t);
  }, [needsPoll, loadBuilds]);

  // ---- Narrate status changes (from stream events or poll refreshes) ----

  useEffect(() => {
    for (const b of builds) {
      const prev = prevStatusRef.current[b.id];
      if (prev === undefined) {
        prevStatusRef.current[b.id] = b.status;
        continue;
      }
      if (prev === b.status) continue;
      prevStatusRef.current[b.id] = b.status;
      const inChat = messagesRef.current.some((m) => m.buildId === b.id);
      if (!inChat) continue;
      if (b.status === 'live') {
        append(
          newMessage(
            'agent',
            `It's live — ${b.name} is up at ${b.publicUrl ?? 'the link below'}. Open it from the card, or tell me what to change and I'll edit it.`,
            { buildId: b.id, kind: 'build' },
          ),
        );
      } else if (b.status === 'failed') {
        append(
          newMessage(
            'agent',
            `The build failed.${b.error ? ` The server said: ${b.error}` : ''} You can retry it from the card, or tell me what to change.`,
            { buildId: b.id, kind: 'build' },
          ),
        );
      } else if (IN_FLIGHT.includes(b.status)) {
        append(newMessage('agent', `${b.name}: ${statusNarration(b.status)}`, { buildId: b.id }));
      }
    }
  }, [builds, append]);

  useEffect(() => {
    if (messages.length > 0) {
      listRef.current?.scrollToEnd({ animated: true });
    }
  }, [messages.length]);

  // ---- Fix paths for the errors the server actually returns ----
  function fixPath(e: ApiError): string {
    if (e.status === 402) {
      return ' Fix: an active subscription is needed — subscribe from More → Payments, then try again.';
    }
    if (e.status === 409 && e.message.includes('GitHub')) {
      return ' Fix: connect GitHub in the GitHub card on this screen, then try again.';
    }
    return '';
  }

  async function startBuild(p: PendingBuild) {
    const { env, errors } = parseEnvText(p.envText);
    if (errors.length > 0) {
      append(newMessage('agent', `I couldn't use those environment variables:\n${errors.join('\n')}`));
      return;
    }
    setBusy(true);
    try {
      const b = await client.createAgentBuild({
        prompt: p.prompt.trim(),
        envVars: Object.keys(env).length > 0 ? env : undefined,
        useBuiltinDb: p.useBuiltinDb,
        apiUrl: p.apiUrl.trim() || undefined,
      });
      prevStatusRef.current[b.id] = b.status;
      if (pendingMsgId) {
        setMessages((prev) => prev.filter((m) => m.id !== pendingMsgId));
        setPendingMsgId(null);
      }
      setPending(null);
      setShowOptions(false);
      append(
        newMessage('agent', `Building ${b.name} — I'll report each step here.`, {
          buildId: b.id,
          kind: 'build',
        }),
      );
      setBuilds((prev) => [b, ...prev]);
    } catch (e) {
      append(
        newMessage(
          'agent',
          e instanceof ApiError ? `I couldn't start the build: ${e.message}${fixPath(e)}` : 'I couldn\'t start the build.',
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  async function sendEdit(build: AgentBuild, instruction: string) {
    setBusy(true);
    try {
      const edit = await client.editAgentBuild(build.id, instruction);
      prevStatusRef.current[edit.id] = edit.status;
      append(
        newMessage('agent', `Editing ${build.name} — ${instruction}`, {
          buildId: edit.id,
          kind: 'build',
        }),
      );
      setBuilds((prev) => [edit, ...prev]);
    } catch (e) {
      append(
        newMessage(
          'agent',
          e instanceof ApiError ? `I couldn't start the edit: ${e.message}${fixPath(e)}` : 'I couldn\'t start the edit.',
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  /**
   * Confirm a server-side awaiting_confirm build. A 404 means the
   * host has not been redeployed with the confirm-first platform yet
   * — say so plainly instead of silently creating a new build.
   * A 400 means the build already left awaiting_confirm (the list
   * refresh below will show its real status).
   */
  async function sendConfirm(build: AgentBuild) {
    setBusy(true);
    try {
      const confirmed = await client.confirmAgentBuild(build.id);
      prevStatusRef.current[confirmed.id] = confirmed.status;
      setBuilds((prev) => prev.map((b) => (b.id === confirmed.id ? confirmed : b)));
      append(
        newMessage('agent', `Confirmed — building ${confirmed.name} now. ${statusNarration(confirmed.status)}`, {
          buildId: confirmed.id,
          kind: 'build',
        }),
      );
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        append(
          newMessage(
            'agent',
            `Confirm failed — the server doesn't have the confirm endpoint yet. The platform needs a redeploy before confirming works; your build is still waiting at "awaiting_confirm".`,
            { buildId: build.id, kind: 'build' },
          ),
        );
      } else {
        append(
          newMessage(
            'agent',
            e instanceof ApiError
              ? `Confirm failed: ${e.message} The build is still ${build.status}.`
              : 'Confirm failed — the build is still waiting.',
            { buildId: build.id, kind: 'build' },
          ),
        );
      }
      void loadBuilds();
    } finally {
      setBusy(false);
    }
  }

  /** Publish a build waiting at its local preview — same honest 404 handling. */
  async function sendPublish(build: AgentBuild) {
    setBusy(true);
    try {
      const published = await client.publishAgentBuild(build.id);
      prevStatusRef.current[published.id] = published.status;
      setBuilds((prev) => prev.map((b) => (b.id === published.id ? published : b)));
      append(
        newMessage('agent', `Publishing ${published.name} now — GitHub first, then deploy. ${statusNarration(published.status)}`, {
          buildId: published.id,
          kind: 'build',
        }),
      );
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        append(
          newMessage(
            'agent',
            `Publish failed — the server doesn't have the publish endpoint yet. The platform needs a redeploy before preview publishing works; your build is still waiting at "awaiting_preview".`,
            { buildId: build.id, kind: 'build' },
          ),
        );
      } else {
        append(
          newMessage(
            'agent',
            e instanceof ApiError
              ? `Publish failed: ${e.message} The build is still ${build.status}.`
              : 'Publish failed — the build is still waiting at its preview.',
            { buildId: build.id, kind: 'build' },
          ),
        );
      }
      void loadBuilds();
    } finally {
      setBusy(false);
    }
  }

  /** Cancel a waiting (or running) build — same honest 404 handling. */
  async function sendCancel(build: AgentBuild) {
    setBusy(true);
    try {
      const cancelled = await client.cancelAgentBuild(build.id);
      prevStatusRef.current[cancelled.id] = cancelled.status;
      setBuilds((prev) => prev.map((b) => (b.id === cancelled.id ? cancelled : b)));
      append(
        newMessage('agent', `${cancelled.name} is ${cancelled.status}.`, {
          buildId: cancelled.id,
          kind: 'build',
        }),
      );
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        append(
          newMessage(
            'agent',
            `Cancel failed — the server doesn't have the cancel endpoint yet. The platform needs a redeploy; your build is still ${build.status}.`,
            { buildId: build.id, kind: 'build' },
          ),
        );
      } else {
        append(
          newMessage(
            'agent',
            e instanceof ApiError ? `Cancel failed: ${e.message}` : 'Cancel failed.',
            { buildId: build.id, kind: 'build' },
          ),
        );
      }
      void loadBuilds();
    } finally {
      setBusy(false);
    }
  }

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setInput('');
    append(newMessage('user', trimmed));
    const latest = latestChatBuild();
    const inFlight = !!latest && IN_FLIGHT.includes(latest.status);
    const intent = detectIntent(trimmed, { latestBuild: latest, latestInFlight: inFlight });

    if (intent === 'confirm') {
      const b = latest!;
      // A local (not yet created) build waiting on the app-side card
      // is confirmed by starting it — the server has nothing to confirm.
      if (pending) {
        await startBuild(pending);
        return;
      }
      await sendConfirm(b);
      return;
    }
    if (intent === 'publish') {
      await sendPublish(latest!);
      return;
    }
    if (intent === 'cancel') {
      await sendCancel(latest!);
      return;
    }
    if (intent === 'help') {
      append(newMessage('agent', AGENT_HELP_TEXT, { kind: 'info' }));
      return;
    }
    if (intent === 'status') {
      const b = latest!;
      append(
        newMessage(
          'agent',
          `${b.name} is ${b.status}.${b.status === 'live' && b.publicUrl ? ` Live at ${b.publicUrl}.` : ''}${b.error ? ` Last error: ${b.error}` : ''}`,
          { buildId: b.id, kind: 'build' },
        ),
      );
      return;
    }
    if (intent === 'edit') {
      const b = latest!;
      if (inFlight) {
        append(
          newMessage('agent', `${b.name} is still ${b.status} — let it finish first, then tell me what to change.`),
        );
        return;
      }
      await sendEdit(b, trimmed);
      return;
    }
    // New build: needs a sentence, then a confirmation card — nothing is
    // sent to the server until the user taps "Build it".
    if (trimmed.length < 8) {
      append(
        newMessage('agent', 'Tell me a bit more — a sentence or two about the website you want, so I build the right thing.'),
      );
      return;
    }
    if (pending) {
      append(newMessage('agent', 'You already have a build waiting for confirmation above — tap "Build it" or "Change it" first.'));
      return;
    }
    const p: PendingBuild = { prompt: trimmed, useBuiltinDb: false, apiUrl: '', envText: '' };
    setPending(p);
    const msg = newMessage(
      'agent',
      `Here's what I'll build:\n${trimmed}\n\nBuilt-in database: off. No extra environment variables. Check it, change the options below if you need them, then tap "Build it".`,
      { kind: 'confirm' },
    );
    setPendingMsgId(msg.id);
    append(msg);
  }

  async function runBuildAction(label: string, build: AgentBuild, fn: () => Promise<AgentBuild>) {
    setBusy(true);
    try {
      const updated = await fn();
      prevStatusRef.current[updated.id] = updated.status;
      setBuilds((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      append(newMessage('agent', `${label} started for ${updated.name} — status is now ${updated.status}.`, { buildId: updated.id, kind: 'build' }));
    } catch (e) {
      append(
        newMessage('agent', e instanceof ApiError ? `${label} failed: ${e.message}${fixPath(e)}` : `${label} failed.`),
      );
    } finally {
      setBusy(false);
    }
  }

  function confirmRedeploy(build: AgentBuild) {
    Alert.alert(
      'Redeploy this app?',
      'The existing deployment is re-cloned from its repository as it stands now. No new repository or deployment is created.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Redeploy', onPress: () => runBuildAction('Redeploy', build, () => client.redeployAgentBuild(build.id)) },
      ],
    );
  }

  async function clearChat() {
    await clearChatHistory(hostId);
    setMessages([newMessage('agent', AGENT_GREETING, { kind: 'info' })]);
    setPending(null);
    setPendingMsgId(null);
  }

  function renderBuildCard(buildId: number) {
    const b = buildsById(buildId);
    if (!b) return null;
    const inFlight = IN_FLIGHT.includes(b.status);
    const canRetry = b.status === 'failed' && !b.repoUrl;
    return (
      <View style={[shared.card, { marginTop: 8 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700', flex: 1 }} numberOfLines={1}>
            {b.name}
          </Text>
          <StatusBadge status={b.status} />
        </View>
        {b.plan ? (
          <Text style={[shared.mutedText, { marginTop: 6 }]} numberOfLines={3}>
            {b.plan}
          </Text>
        ) : null}
        {b.publicUrl ? (
          <Text style={[shared.mutedText, { marginTop: 4 }]} numberOfLines={1}>
            {b.publicUrl}
          </Text>
        ) : null}
        {b.error ? (
          <Text style={[shared.errorText, { marginTop: 4 }]}>{b.error}</Text>
        ) : null}
        {inFlight ? (
          <Text style={[shared.mutedText, { marginTop: 6 }]}>Building — this chat updates every 5 seconds.</Text>
        ) : null}
        {b.status === 'awaiting_confirm' ? (
          <Text style={[shared.mutedText, { marginTop: 6 }]}>
            Waiting for your confirmation — nothing is built until you confirm.
          </Text>
        ) : null}
        {b.status === 'awaiting_preview' ? (
          <Text style={[shared.mutedText, { marginTop: 6 }]}>
            Preview ready — the app passed its tests and is running locally. Open it, try it, then publish or cancel. Nothing is published yet.
            {b.previewExpiresAt ? ` Preview expires ${new Date(b.previewExpiresAt).toLocaleTimeString()}.` : ''}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {b.status === 'awaiting_confirm' ? (
            <>
              <Pressable onPress={() => sendConfirm(b)} disabled={busy} style={[shared.primaryButton, { flex: 1, opacity: busy ? 0.6 : 1 }]}>
                <Text style={shared.primaryButtonText}>{busy ? 'Confirming…' : 'I confirm'}</Text>
              </Pressable>
              <Pressable onPress={() => sendCancel(b)} disabled={busy} style={shared.outlineButton}>
                <Text style={shared.outlineButtonText}>Cancel</Text>
              </Pressable>
            </>
          ) : null}
          {b.status === 'awaiting_preview' && b.previewUrl ? (
            <>
              <Pressable
                onPress={() =>
                  Linking.openURL(
                    b.previewUrl!.includes('?')
                      ? `${b.previewUrl}&apiKey=${encodeURIComponent(apiKey ?? '')}`
                      : `${b.previewUrl}?apiKey=${encodeURIComponent(apiKey ?? '')}`,
                  )
                }
                style={[shared.outlineButton, { flex: 1 }]}
              >
                <Text style={shared.outlineButtonText}>Open preview</Text>
              </Pressable>
              <Pressable onPress={() => sendPublish(b)} disabled={busy} style={[shared.primaryButton, { flex: 1, opacity: busy ? 0.6 : 1 }]}>
                <Text style={shared.primaryButtonText}>{busy ? 'Publishing…' : 'Publish & deploy'}</Text>
              </Pressable>
              <Pressable onPress={() => sendCancel(b)} disabled={busy} style={shared.outlineButton}>
                <Text style={shared.outlineButtonText}>Cancel</Text>
              </Pressable>
            </>
          ) : null}
          {b.publicUrl ? (
            <Pressable onPress={() => Linking.openURL(b.publicUrl!)} style={shared.outlineButton}>
              <Text style={shared.outlineButtonText}>Open live site</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={() => router.push(`/agent-bera/${b.id}`)} style={shared.outlineButton}>
            <Text style={shared.outlineButtonText}>Details & log</Text>
          </Pressable>
          {b.webDeploymentId ? (
            <Pressable onPress={() => confirmRedeploy(b)} disabled={busy} style={shared.outlineButton}>
              <Text style={shared.outlineButtonText}>Redeploy</Text>
            </Pressable>
          ) : null}
          {canRetry ? (
            <Pressable
              onPress={() => runBuildAction('Retry', b, () => client.retryAgentBuild(b.id))}
              disabled={busy}
              style={shared.outlineButton}
            >
              <Text style={shared.outlineButtonText}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  function renderConfirmCard(msg: ChatMessage) {
    if (!pending) return null;
    return (
      <View style={[shared.card, { marginTop: 8, borderColor: colors.red }]}>
        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>Confirm this build</Text>
        <Text style={[shared.mutedText, { marginTop: 6 }]}>{pending.prompt}</Text>
        <Pressable
          onPress={() => setShowOptions((v) => !v)}
          style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
        >
          <Text style={shared.outlineButtonText}>{showOptions ? 'Hide options' : 'Options: database, API, env vars'}</Text>
        </Pressable>
        {showOptions ? (
          <View style={{ marginTop: 4 }}>
            <Pressable
              onPress={() => setPending({ ...pending, useBuiltinDb: !pending.useBuiltinDb })}
              style={[shared.outlineButton, { marginTop: 10, borderColor: pending.useBuiltinDb ? colors.red : colors.border }]}
            >
              <Text style={shared.outlineButtonText}>
                {pending.useBuiltinDb ? '✓ Built-in database: on' : 'Built-in database: off'}
              </Text>
            </Pressable>
            <Text style={[shared.mutedText, { marginTop: 6 }]}>
              A built-in database cannot be combined with your own DATABASE_URL.
            </Text>
            <Field
              label="External API URL (optional)"
              value={pending.apiUrl}
              onChangeText={(v) => setPending({ ...pending, apiUrl: v })}
              placeholder="https://api.example.com"
              keyboardType="url"
            />
            <Field
              label="Environment variables (optional, KEY=value per line)"
              value={pending.envText}
              onChangeText={(v) => setPending({ ...pending, envText: v })}
              placeholder={'API_KEY=<redacted>'}
              multiline
            />
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
          <Pressable
            onPress={() => startBuild(pending)}
            disabled={busy}
            style={[shared.primaryButton, { flex: 1, opacity: busy ? 0.6 : 1 }]}
          >
            <Text style={shared.primaryButtonText}>{busy ? 'Starting…' : 'Build it'}</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setInput(pending.prompt);
              setMessages((prev) => prev.filter((m) => m.id !== msg.id));
              setPending(null);
              setPendingMsgId(null);
              setShowOptions(false);
            }}
            disabled={busy}
            style={[shared.outlineButton, { alignSelf: 'center' }]}
          >
            <Text style={shared.outlineButtonText}>Change it</Text>
          </Pressable>
        </View>
        <Text style={[shared.mutedText, { marginTop: 8 }]}>
          Needs an active subscription and a connected GitHub account — the server answers 402 /
          409 otherwise, and I will show you exactly what it says.
        </Text>
        {githubStatus && !githubStatus.connected ? (
          <>
            <Text style={[shared.errorText, { marginTop: 8 }]}>
              GitHub is not connected yet — publishing will fail until you connect it below.
            </Text>
            {githubCard()}
          </>
        ) : null}
      </View>
    );
  }

  function renderMessage({ item }: { item: ChatMessage }) {
    const mine = item.role === 'user';
    const build = !mine && item.buildId ? buildsById(item.buildId) : null;
    const elapsed = build ? turnElapsedMs(build, item.createdAt) : null;
    return (
      <View style={{ marginBottom: 12, alignItems: mine ? 'flex-end' : 'flex-start' }}>
        <View
          style={{
            maxWidth: '88%',
            backgroundColor: mine ? colors.red : colors.surface,
            borderColor: colors.border,
            borderWidth: 1,
            borderRadius: 14,
            borderBottomRightRadius: mine ? 4 : 14,
            borderBottomLeftRadius: mine ? 14 : 4,
            padding: 12,
          }}
        >
          <Text style={{ color: mine ? '#FFFFFF' : colors.text, fontSize: 15, lineHeight: 21 }}>
            {item.text}
          </Text>
        </View>
        {item.kind === 'confirm' ? renderConfirmCard(item) : null}
        {item.kind === 'build' && item.buildId ? renderBuildCard(item.buildId) : null}
        {build ? (
          <View
            style={{
              maxWidth: '88%',
              marginTop: 6,
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderWidth: 1,
              borderRadius: 12,
              padding: 10,
            }}
          >
            {elapsed !== null && elapsed >= 1000 ? (
              <Text style={{ color: colors.faint, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>
                Worked for {formatElapsedMs(elapsed)}
              </Text>
            ) : null}
            <AgentTimeline build={build} />
            <AgentActivity build={build} maxLines={5} />
          </View>
        ) : null}
      </View>
    );
  }

  /** Task list above the chat: past builds with status badges, tap for detail. */
  function renderTaskList() {
    return (
      <View style={{ marginBottom: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700', flex: 1 }}>
            Tasks{builds.length > 0 ? ` (${builds.length})` : ''}
          </Text>
          <Pressable
            onPress={() => {
              inputRef.current?.focus();
              listRef.current?.scrollToEnd({ animated: true });
            }}
            style={{
              backgroundColor: colors.red,
              borderRadius: 999,
              paddingHorizontal: 14,
              paddingVertical: 8,
            }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>+ New task</Text>
          </Pressable>
        </View>
        {builds.length === 0 ? (
          <Text style={[shared.mutedText, { marginTop: 8 }]}>
            No Agent Bera tasks yet — describe a website below and I&apos;ll build it.
          </Text>
        ) : (
          <View style={{ marginTop: 8, gap: 8 }}>
            {builds.map((b) => (
              <Pressable
                key={b.id}
                onPress={() => router.push(`/agent-bera/${b.id}`)}
                style={[shared.card, { marginTop: 0, padding: 12 }]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700', flex: 1 }} numberOfLines={1}>
                    {b.name}
                  </Text>
                  <StatusBadge status={b.status} />
                </View>
                <Text style={[shared.mutedText, { marginTop: 4 }]} numberOfLines={1}>
                  {b.prompt}
                </Text>
                <Text style={{ color: colors.faint, fontSize: 12, marginTop: 2 }}>
                  {relativeTime(b.createdAt)}
                  {b.publicUrl ? ` · ${b.publicUrl}` : ''}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={[shared.screen, { flex: 1 }]}>
      <View style={{ padding: 16, paddingBottom: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={[shared.heading, { flex: 1 }]}>Agent Bera</Text>
          <Pressable onPress={clearChat} style={shared.outlineButton}>
            <Text style={shared.outlineButtonText}>Clear chat</Text>
          </Pressable>
        </View>
        <Text style={shared.subheading}>
          Talk to Agent Bera like Bera AI — describe a website and it builds, tests and deploys
          it, reporting each step honestly.
        </Text>
        {githubCard()}
        {builds.some((b) => IN_FLIGHT.includes(b.status)) ? (
          <Text style={{ color: colors.faint, fontSize: 12, marginTop: 6 }}>
            {builds.some((b) => IN_FLIGHT.includes(b.status) && streamByBuild[b.id] === 'live')
              ? '● Live updates — streaming from the server'
              : builds.some(
                    (b) =>
                      IN_FLIGHT.includes(b.status) &&
                      (streamByBuild[b.id] === 'connecting' || streamByBuild[b.id] === 'reconnecting'),
                  )
                ? 'Reconnecting live updates…'
                : 'Live stream unavailable — refreshing every 5s'}
          </Text>
        ) : null}
        {loadError ? (
          <View style={[shared.card, { marginTop: 12, borderColor: colors.red }]}>
            <Text style={shared.errorText}>{loadError}</Text>
          </View>
        ) : null}
      </View>

      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        renderItem={renderMessage}
        ListHeaderComponent={renderTaskList}
        contentContainerStyle={{ padding: 16, paddingBottom: 8 }}
        ListEmptyComponent={
          !historyReady ? <ActivityIndicator color={colors.red} style={{ marginTop: 40 }} /> : null
        }
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 44 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, alignItems: 'center' }}>
        {QUICK_PROMPTS.map((q) => (
          <Pressable
            key={q.label}
            onPress={() => send(q.prompt)}
            disabled={busy}
            style={[shared.outlineButton, { opacity: busy ? 0.6 : 1 }]}
          >
            <Text style={shared.outlineButtonText}>{q.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={{ flexDirection: 'row', gap: 8, padding: 12, paddingBottom: 16, alignItems: 'flex-end' }}>
        <TextInput
          ref={inputRef}
          style={[shared.input, { flex: 1, minHeight: 48, maxHeight: 120 }]}
          value={input}
          onChangeText={setInput}
          placeholder="Describe a website, or tell me what to change…"
          placeholderTextColor={colors.faint}
          multiline
        />
        <Pressable
          onPress={() => send(input)}
          disabled={busy || !input.trim()}
          style={[shared.primaryButton, { paddingHorizontal: 20, opacity: busy || !input.trim() ? 0.6 : 1 }]}
        >
          <Text style={shared.primaryButtonText}>Send</Text>
        </Pressable>
      </View>
    </View>
  );
}
