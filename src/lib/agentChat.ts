/**
 * Agent Bera chat — pure logic for the conversational tab.
 *
 * What the platform actually does (agentBera.ts): POST /agent-bera/builds
 * plans a build only and stops at status "awaiting_confirm" (unless
 * confirm: true) — the user reads the plan and confirms with
 * POST /agent-bera/builds/:id/confirm before anything is generated,
 * tested, published or deployed. The chat is the app-side conversation
 * around those same endpoints:
 *
 * - the user talks in plain language (English, Swahili, Sheng — the
 *   prompt is sent to the server as written, in any language);
 * - before anything is sent, the chat shows a confirmation card
 *   (prompt + options) and only "Build it" calls createAgentBuild;
 * - a server-side awaiting_confirm build is confirmed from chat by
 *   typing (or tapping) "I confirm" / "Build it" — detectIntent
 *   routes that to the confirm endpoint, never to a new build;
 * - while a build runs, the tab polls GET /agent-bera/builds every 5s
 *   and narrates each status change in chat, exactly like Bera AI
 *   reports progress — never claiming success before the server does;
 * - a follow-up message on a live app is sent as an edit
 *   (POST /agent-bera/builds/:id/edit); on a failed build it offers
 *   Retry; errors are shown verbatim with the fix path.
 *
 * No step here is faked: if the server has not said it, the chat does
 * not say it. Pure functions, unit-tested; storage lives in storage.ts.
 */
import {
  parseAgentCommands,
  parseAgentFiles,
  parseAgentTestReport,
  type AgentBuild,
} from './api';

export type ChatRole = 'user' | 'agent';

export interface ChatMessage {
  id: string;
  role: ChatRole;
  text: string;
  /** Build this message is attached to (status card / confirm card). */
  buildId?: number;
  /** 'confirm' = build-confirmation card; 'build' = live build card. */
  kind?: 'confirm' | 'build' | 'info';
  createdAt: number;
}

export const AGENT_CHAT_MAX_MESSAGES = 60;

export const QUICK_PROMPTS: { label: string; prompt: string }[] = [
  { label: 'Landing page', prompt: 'A landing page for my small business with services, prices and a contact form' },
  { label: 'Portfolio', prompt: 'A personal portfolio website with my projects, skills and contact details' },
  { label: 'Restaurant menu', prompt: 'A restaurant website with a menu, photos section and opening hours' },
  { label: 'Chama tracker', prompt: 'A chama savings group tracker with members, contributions and meeting dates' },
  { label: 'Blog', prompt: 'A simple blog with a home page, article pages and a contact form' },
  { label: 'Shop', prompt: 'A small online shop with products, prices and a WhatsApp order button' },
];

export function newMessage(
  role: ChatRole,
  text: string,
  extra?: Partial<Pick<ChatMessage, 'buildId' | 'kind'>>,
): ChatMessage {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    role,
    text,
    ...extra,
    createdAt: Date.now(),
  };
}

/** Keep only the newest messages so SecureStore stays small. */
export function trimMessages(messages: ChatMessage[]): ChatMessage[] {
  if (messages.length <= AGENT_CHAT_MAX_MESSAGES) return messages;
  return messages.slice(messages.length - AGENT_CHAT_MAX_MESSAGES);
}

export function parseChatMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (m): m is Record<string, unknown> =>
        typeof m === 'object' && m !== null && typeof (m as Record<string, unknown>).text === 'string',
    )
    .map((m) => ({
      id: typeof m.id === 'string' ? m.id : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      role: m.role === 'user' ? 'user' : 'agent',
      text: String(m.text),
      buildId: typeof m.buildId === 'number' ? m.buildId : undefined,
      kind: m.kind === 'confirm' || m.kind === 'build' || m.kind === 'info' ? m.kind : undefined,
      createdAt: typeof m.createdAt === 'number' ? m.createdAt : Date.now(),
    }));
}

/** Plain-language narration for each server build status. */
export function statusNarration(status: string): string {
  switch (status) {
    case 'awaiting_confirm':
      return 'Waiting for your confirmation — tap "I confirm" to start building.';
    case 'awaiting_preview':
      return 'Preview ready — open it, try the app, then publish when you are happy with it.';
    case 'planning':
      return 'Planning your app — working out the pages and features.';
    case 'generating':
      return 'Generating the code for your app.';
    case 'testing':
      return 'Testing the app before it goes live.';
    case 'publishing':
      return 'Publishing the code to your GitHub account.';
    case 'deploying':
      return 'Deploying your app to BeraHost.';
    case 'verifying':
      return 'Verifying the live site actually loads.';
    case 'live':
      return 'Your app is live.';
    case 'failed':
      return 'The build failed.';
    default:
      return `Build status: ${status}.`;
  }
}

export type ChatIntent = 'help' | 'status' | 'edit' | 'new-build' | 'confirm' | 'cancel' | 'publish';

/**
 * Phrases that confirm a waiting build. Only ever matched when the
 * latest build is actually awaiting confirmation — anywhere else the
 * same words fall through to the normal routing below.
 */
export const CONFIRM_PHRASES = /^(i confirm|confirm|yes,?\s*(build it|please|go ahead)|build it|go ahead|proceed|yes please|yes|yeah|sure|ok,?\s*build it)\.?$/;
export const CANCEL_PHRASES = /^(cancel( (this|the) build)?|don't build (it|this)|do not build (it|this)|stop( (this|the) build)?|no,?\s*(don't|do not) build it)\.?$/;
/**
 * Phrases that publish a build waiting at its local preview. Only
 * ever matched when the latest build is actually awaiting_preview —
 * anywhere else the same words fall through to the normal routing
 * below (so "deploy it" in a bot conversation never publishes here).
 */
export const PUBLISH_PHRASES = /^(publish( (it|this|the app))?|yes,?\s*(publish (it|this)|go live)|go live|looks good,?\s*(publish (it|this))?|ship it|deploy it)\.?$/;

export interface IntentContext {
  /** Latest build the user is talking about, if any. */
  latestBuild?: AgentBuild | null;
  /** True while that build is still running on the server. */
  latestInFlight?: boolean;
}

/**
 * Work out what a chat message means, deterministically:
 * greetings/help → help; asking how a build is going → status;
 * a follow-up while the latest app is live → edit that app;
 * "I confirm" / "build it" while the latest build is awaiting
 * confirmation → confirm that build (never a new build — this was
 * the 2026-12-11 bug: the words were routed as a new build prompt
 * and a second "Building I confirm" card appeared);
 * "cancel" while it is awaiting confirmation (or still running) →
 * cancel that build; "publish it" / "go live" while the latest build
 * is waiting at its local preview → publish that build (never a new
 * build); anything else → a new build (confirmed in chat before
 * sending). This is intent routing, not AI — the server gets the raw
 * prompt.
 */
export function detectIntent(text: string, ctx: IntentContext): ChatIntent {
  const t = text.trim().toLowerCase();
  const latest = ctx.latestBuild;
  const awaiting = !!latest && latest.status === 'awaiting_confirm';
  const awaitingPreview = !!latest && latest.status === 'awaiting_preview';
  const cancellable = !!latest && (latest.status === 'awaiting_confirm' || latest.status === 'awaiting_preview' || !!ctx.latestInFlight);
  if (awaiting && CONFIRM_PHRASES.test(t)) {
    return 'confirm';
  }
  if (awaitingPreview && PUBLISH_PHRASES.test(t)) {
    return 'publish';
  }
  if (cancellable && CANCEL_PHRASES.test(t)) {
    return 'cancel';
  }
  if (/^(hi|hello|hey|habari|mambo|niaje|help|saidia|msaada)\b/.test(t) || t.includes('what can you')) {
    return 'help';
  }
  if (
    /(how (is|far)|status|progress|done yet|is it (live|ready|done)|imeisha|imekwisha)/.test(t) &&
    ctx.latestBuild
  ) {
    return 'status';
  }
  if (
    ctx.latestBuild &&
    !ctx.latestInFlight &&
    ctx.latestBuild.status === 'live' &&
    !/^(build|create|make)\s+(me\s+)?(a|an|another|new)\b/.test(t) &&
    !/^new\b/.test(t)
  ) {
    return 'edit';
  }
  return 'new-build';
}

export const AGENT_HELP_TEXT =
  'I build websites for you. Describe the site you want in your own words — English, Kiswahili or Sheng — and I will confirm the plan with you before building. While it builds I report each step, and when it is live I give you the link. If the app is already live, just tell me what to change and I will edit it. I never invent a link or claim success before the server says so.';

export const AGENT_GREETING =
  'Karibu! I am Agent Bera. Tell me the website you want — a shop, a portfolio, a landing page, anything — and I will build, test and deploy it for you. Try one of the ideas below, or just type it in your own words.';

/**
 * Manus-style activity timeline (v1.1.3; real-evidence wiring v1.1.4).
 *
 * Three stages — Build, Verification, Publish — derived only from what
 * the server actually returned for the build. Nothing is invented.
 * What the API really carries today (agentBera.ts serialize()):
 * - `buildLog`: timestamped prose lines, one per real agent step
 *   ("Plan: …", "Generated N files: …", "Endpoint tests: X/Y checks
 *   passed", "Published to github.com/…", "Live check passed at …").
 *   The executor runs NO shell commands, so there is no command count
 *   anywhere — a missing `commands` field renders "not recorded by
 *   server", never a staged number.
 * - `testResults`: endpoint checks with pass/fail + detail.
 * - `liveCheck`: url, ok, HTTP status, per-check results.
 * - `createdAt` / `updatedAt`: the real elapsed "Worked for" time.
 * Files the agent touched come from the log's own "Generated N files:
 * a, b, c" / "Edited files: a, b" lines when present, or from a future
 * `filesTouched` API field; otherwise "not recorded by server".
 * A stage with no evidence yet says so instead of faking a row.
 */
export type TimelineStageState = 'done' | 'active' | 'pending' | 'failed';

export interface TimelineStage {
  id: 'build' | 'verify' | 'publish';
  label: string;
  state: TimelineStageState;
  /** Honest detail lines, each from real server data only. */
  details: string[];
}

const STATUS_ORDER: Record<string, number> = {
  planning: 0,
  generating: 1,
  testing: 2,
  awaiting_preview: 2,
  publishing: 3,
  deploying: 4,
  verifying: 5,
  live: 6,
};

/** "12s", "1m 04s", "2h 03m" — the "Worked for …" label on agent turns. */
export function formatElapsedMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0s';
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${String(m % 60).padStart(2, '0')}m`;
}

/** Non-empty lines in the server build log (0 when the server sent none). */
export function buildLogLineCount(log: string | null): number {
  if (!log) return 0;
  return log.split('\n').filter((l) => l.trim().length > 0).length;
}

/**
 * One timestamped line from the build's own log. The platform writes
 * lines as "[ISO timestamp] text"; a line without that prefix keeps
 * time null instead of inventing one.
 */
export interface LogLine {
  /** Local HH:MM:SS, the raw timestamp when unparseable, or null. */
  time: string | null;
  text: string;
}

export function parseBuildLog(log: string | null | undefined): LogLine[] {
  if (!log) return [];
  return log
    .split('\n')
    .map((raw) => {
      const m = raw.match(/^\[([^\]]+)\]\s*(.*)$/);
      if (!m) return { time: null, text: raw.trim() };
      const t = new Date(m[1]);
      return {
        time: Number.isNaN(t.getTime())
          ? m[1]
          : t.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        text: m[2].trim(),
      };
    })
    .filter((l) => l.text.length > 0);
}

export type LogLineClass = 'Plan' | 'Build' | 'Verify' | 'Fix' | 'Publish' | 'Log';

/** Same classification as the web dashboard (agent-bera.tsx): keyword rules on the real log text. */
export function classifyLogLine(text: string): LogLineClass {
  if (/^Plan:/.test(text)) return 'Plan';
  if (/^Generated \d+ files:/.test(text)) return 'Build';
  if (/^Endpoint tests/.test(text)) return 'Verify';
  if (/^Repair round/.test(text)) return 'Fix';
  if (/^Published to|^Updated github\.com/.test(text)) return 'Publish';
  if (/^Live check/.test(text)) return 'Verify';
  if (/^Explored the external API/.test(text)) return 'Plan';
  if (/^Environment variables provided/.test(text)) return 'Plan';
  if (/^Edit requested/.test(text)) return 'Plan';
  if (/^Post-deploy repair/.test(text)) return 'Verify';
  return 'Log';
}

/**
 * Summary counts built only from what the log and the API actually
 * carry: files generated (log), endpoints tested (testResults), URLs
 * explored (log), publish target (repoUrl). No command count — the log
 * records no shell commands.
 */
export function buildLogSummary(build: AgentBuild): string[] {
  const summary: string[] = [];
  const gen = (build.buildLog ?? '').match(/Generated (\d+) files:/);
  if (gen) summary.push(`Generated ${gen[1]} files`);
  if (build.testResults) {
    const passed = build.testResults.results.filter((r) => r.ok).length;
    summary.push(`Tested ${build.testResults.results.length} endpoints · ${passed} passed`);
  }
  const explored = (build.buildLog ?? '').match(/learned from (\d+) URL/);
  if (explored) summary.push(`Explored ${explored[1]} URLs`);
  if (build.repoUrl) summary.push(`Published to ${build.repoUrl.replace(/^https?:\/\//, '')}`);
  return summary;
}

/**
 * Files the agent touched, as the log itself names them ("Generated N
 * files: a, b, c" / "Edited files: a, b"). Empty when the log names
 * none — the caller must then say "not recorded by server".
 */
export function filesTouchedFromLog(log: string | null | undefined): string[] {
  if (!log) return [];
  const out: string[] = [];
  for (const line of parseBuildLog(log)) {
    const m = line.text.match(/^(?:Generated \d+ files:|Edited files:)\s*(.+)$/);
    if (!m) continue;
    for (const part of m[1].split(',')) {
      const name = part.trim().replace(/[.)]+$/, '');
      if (name && name !== 'no changes to the app' && !out.includes(name)) out.push(name);
    }
  }
  return out;
}

/** Honest command line: real commands with exit codes, or "not recorded by server". */
export function commandsDetail(build: AgentBuild): string {
  if (!build.commands) return 'Commands: not recorded by server';
  if (build.commands.length === 0) return 'Commands: none recorded';
  const failed = build.commands.filter((c) => c.exitCode !== null && c.exitCode !== 0).length;
  const exits = build.commands
    .map((c) => (c.exitCode === null ? '?' : String(c.exitCode)))
    .join(', ');
  return `Ran ${build.commands.length} command${build.commands.length === 1 ? '' : 's'} · exit codes: ${exits}${failed > 0 ? ` · ${failed} failed` : ''}`;
}

/** Honest files line: API field first, else names from the log, else "not recorded by server". */
export function filesDetail(build: AgentBuild): string {
  const fromApi = build.filesTouched ?? [];
  if (fromApi.length > 0) {
    const shown = fromApi.slice(0, 3).join(', ');
    return `Files touched: ${fromApi.length} — ${shown}${fromApi.length > 3 ? '…' : ''}`;
  }
  const fromLog = filesTouchedFromLog(build.buildLog);
  if (fromLog.length > 0) {
    const shown = fromLog.slice(0, 3).join(', ');
    return `Files generated: ${fromLog.length} (from build log) — ${shown}${fromLog.length > 3 ? '…' : ''}`;
  }
  return 'Files touched: not recorded by server';
}

/**
 * Total time a build took (live/failed: createdAt → updatedAt) or has run
 * so far (in flight: createdAt → now). Null when the server gave no
 * usable createdAt. Never negative.
 */
export function buildElapsedMs(build: AgentBuild, nowMs = Date.now()): number | null {
  const start = Date.parse(build.createdAt);
  if (!Number.isFinite(start)) return null;
  if (build.status === 'live' || build.status === 'failed') {
    const end = build.updatedAt ? Date.parse(build.updatedAt) : NaN;
    if (Number.isFinite(end) && end >= start) return end - start;
  }
  return Math.max(0, nowMs - start);
}

/** Elapsed time of one agent turn against its build's server createdAt. */
export function turnElapsedMs(build: AgentBuild, turnCreatedAt: number): number | null {
  const start = Date.parse(build.createdAt);
  if (!Number.isFinite(start)) return null;
  return Math.max(0, turnCreatedAt - start);
}

export type { AgentStreamEvent } from './agentStream';

/**
 * Merge one SSE stream event into a build (pure; returns the same
 * object when nothing changed). Only fields the event actually carries
 * are applied — a `command` event appends that command (with its exit
 * code), a `file` event appends that file, a `test` event sets the
 * test report, `publish` sets the repo, `live` sets the URL and the
 * live status, `error` sets the error and the failed status, and a
 * `logLine` appends one timestamped line to the local copy of the
 * build log. Status only ever moves forward along the pipeline
 * (planning → generating → testing → publishing → deploying →
 * verifying → live), except that `error`/`live` set their terminal
 * state. The next REST refresh re-syncs everything from the server,
 * so local appends are transient and self-correcting.
 */
const STREAM_STATUS_ORDER: Record<string, number> = {
  planning: 0,
  generating: 1,
  testing: 2,
  awaiting_preview: 2,
  publishing: 3,
  deploying: 4,
  verifying: 5,
  live: 6,
};

export function applyStreamEvent(
  build: AgentBuild,
  event: import('./agentStream').AgentStreamEvent,
): AgentBuild {
  const d = event.data;
  let next: AgentBuild | null = null;
  const set = (patch: Partial<AgentBuild>): void => {
    next = { ...(next ?? build), ...patch };
  };
  const cur = (): AgentBuild => next ?? build;
  const advanceTo = (status: string): void => {
    const from = STREAM_STATUS_ORDER[cur().status] ?? -1;
    const to = STREAM_STATUS_ORDER[status] ?? -1;
    if (to > from) set({ status });
  };

  if (typeof d.status === 'string' && d.status) {
    // An explicit status in the payload wins, except it never walks a
    // finished build backwards.
    const s = d.status;
    if (s === 'failed' || s === 'live') set({ status: s });
    else advanceTo(s);
  }
  if (typeof d.error === 'string' && d.error) set({ error: d.error });
  if (typeof d.message === 'string' && event.type === 'error' && d.message) {
    set({ error: d.message });
  }
  if (typeof d.publicUrl === 'string' && d.publicUrl) set({ publicUrl: d.publicUrl });
  if (typeof d.repoUrl === 'string' && d.repoUrl) set({ repoUrl: d.repoUrl });
  if (typeof d.repoFullName === 'string' && d.repoFullName) set({ repoFullName: d.repoFullName });
  if (typeof d.deploymentStatus === 'string' && d.deploymentStatus) {
    set({ deploymentStatus: d.deploymentStatus });
  }
  if (d.testResults !== undefined) {
    const report = parseAgentTestReport(d.testResults);
    if (report) set({ testResults: report });
  }
  if (d.liveCheck !== undefined && typeof d.liveCheck === 'object' && d.liveCheck !== null) {
    const lc = d.liveCheck as Record<string, unknown>;
    set({
      liveCheck: {
        url: typeof lc.url === 'string' ? lc.url : cur().liveCheck?.url,
        ok: typeof lc.ok === 'boolean' ? lc.ok : cur().liveCheck?.ok,
        status: typeof lc.status === 'number' ? lc.status : cur().liveCheck?.status,
        checks: Array.isArray(lc.checks)
          ? lc.checks
              .filter((c): c is Record<string, unknown> => typeof c === 'object' && c !== null)
              .map((c) => ({
                name: typeof c.name === 'string' ? c.name : 'check',
                ok: c.ok === true,
                detail: typeof c.detail === 'string' ? c.detail : '',
              }))
          : cur().liveCheck?.checks,
      },
    });
  }
  if (typeof d.logLine === 'string' && d.logLine) {
    const stamp = typeof d.at === 'string' ? d.at : new Date().toISOString();
    const line = `[${stamp}] ${d.logLine}`;
    set({ buildLog: cur().buildLog ? `${cur().buildLog}\n${line}` : line });
  }
  if (typeof d.buildLog === 'string' && d.buildLog) set({ buildLog: d.buildLog });
  if (d.command !== undefined) {
    // Either the whole data object IS the command ({command, exitCode})
    // or it nests one ({command: {command, exitCode}}).
    const parsed = parseAgentCommands([typeof d.command === 'string' ? d : d.command]);
    if (parsed && parsed.length > 0) {
      set({ commands: [...(cur().commands ?? []), ...parsed] });
    }
  }
  if (Array.isArray(d.commands)) {
    const parsed = parseAgentCommands(d.commands);
    if (parsed) set({ commands: parsed });
  }
  if (d.file !== undefined) {
    const parsed = parseAgentFiles([d.file]);
    if (parsed && parsed.length > 0) {
      set({ filesTouched: [...(cur().filesTouched ?? []), ...parsed] });
    }
  } else if (typeof d.path === 'string') {
    const parsed = parseAgentFiles([d]);
    if (parsed && parsed.length > 0) {
      set({ filesTouched: [...(cur().filesTouched ?? []), ...parsed] });
    }
  }
  if (Array.isArray(d.filesTouched) || Array.isArray(d.files)) {
    const parsed = parseAgentFiles(d.filesTouched ?? d.files);
    if (parsed) set({ filesTouched: parsed });
  }

  switch (event.type) {
    case 'plan':
      advanceTo('planning');
      break;
    case 'command':
    case 'file':
      advanceTo('generating');
      break;
    case 'test':
    case 'build':
      advanceTo('testing');
      break;
    case 'preview':
      advanceTo('awaiting_preview');
      if (typeof d.previewUrl === 'string') set({ previewUrl: d.previewUrl });
      if (typeof d.previewExpiresAt === 'string') set({ previewExpiresAt: d.previewExpiresAt });
      break;
    case 'publish':
      advanceTo('publishing');
      break;
    case 'live':
      set({ status: 'live' });
      break;
    case 'error':
      set({ status: 'failed' });
      if (!cur().error) set({ error: 'The build failed.' });
      break;
    default:
      break;
  }
  return next ?? build;
}

export function buildTimeline(build: AgentBuild): TimelineStage[] {
  const idx = STATUS_ORDER[build.status] ?? -1;
  const failed = build.status === 'failed';
  const live = build.status === 'live';
  const tests = build.testResults;
  const passedTests = tests ? tests.results.filter((r) => r.ok).length : 0;
  const liveChecks = build.liveCheck?.checks ?? [];
  const passedLive = liveChecks.filter((c) => c.ok).length;
  const logLines = buildLogLineCount(build.buildLog);

  const buildDone = live || idx >= 2 || !!tests || !!build.repoUrl || !!build.publicUrl;
  const verifyDone = live || (tests?.ok === true && build.liveCheck?.ok === true);
  const publishDone = live || !!build.publicUrl;

  const buildState: TimelineStageState = buildDone
    ? 'done'
    : failed
      ? 'failed'
      : idx === 0 || idx === 1
        ? 'active'
        : 'pending';
  const verifyState: TimelineStageState = verifyDone
    ? 'done'
    : idx === 2 || idx === 5
      ? 'active'
      : failed && (tests?.ok === false || build.liveCheck?.ok === false || (buildDone && !tests))
        ? 'failed'
        : 'pending';
  const publishState: TimelineStageState = publishDone
    ? 'done'
    : idx === 3 || idx === 4
      ? 'active'
      : failed && !!build.repoUrl && !build.publicUrl
        ? 'failed'
        : 'pending';

  const liveCheckDetail = build.liveCheck
    ? `Live check: ${
        build.liveCheck.ok === true
          ? 'passed'
          : build.liveCheck.ok === false
            ? 'reported problems'
            : 'no result yet'
      }${build.liveCheck.status != null ? ` · HTTP ${build.liveCheck.status}` : ''}${
        liveChecks.length > 0 ? ` · ${passedLive}/${liveChecks.length} checks passed` : ''
      }`
    : 'No live check yet';

  return [
    {
      id: 'build',
      label: 'Build',
      state: buildState,
      details: [
        `Status: ${build.status}`,
        commandsDetail(build),
        filesDetail(build),
        build.buildLog
          ? `Build log: ${logLines} line${logLines === 1 ? '' : 's'}`
          : 'No build log returned yet',
      ],
    },
    {
      id: 'verify',
      label: 'Verification',
      state: verifyState,
      details: [
        tests
          ? `${passedTests}/${tests.results.length} endpoint checks passed`
          : 'No endpoint test results yet',
        liveCheckDetail,
      ],
    },
    {
      id: 'publish',
      label: 'Publish',
      state: publishState,
      details: [
        build.repoFullName ? `GitHub: ${build.repoFullName}` : 'Not published to GitHub yet',
        build.publicUrl
          ? `Live at ${build.publicUrl}`
          : build.deploymentStatus
            ? `Deployment: ${build.deploymentStatus}`
            : 'No deployment yet',
      ],
    },
  ];
}
