/**
 * Agent Bera chat — pure logic for the conversational tab.
 *
 * What the platform actually does (agentBera.ts): POST /agent-bera/builds
 * starts a build immediately (202, status "planning") — there is NO
 * plan-approval step on the server, and NO natural-language endpoint.
 * The chat is the app-side conversation around those same endpoints:
 *
 * - the user talks in plain language (English, Swahili, Sheng — the
 *   prompt is sent to the server as written, in any language);
 * - before anything is sent, the chat shows a confirmation card
 *   (prompt + options) and only "Build it" calls createAgentBuild;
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
import type { AgentBuild } from './api';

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

export type ChatIntent = 'help' | 'status' | 'edit' | 'new-build';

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
 * anything else → a new build (confirmed in chat before sending).
 * This is intent routing, not AI — the server gets the raw prompt.
 */
export function detectIntent(text: string, ctx: IntentContext): ChatIntent {
  const t = text.trim().toLowerCase();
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
 * Manus-style activity timeline (v1.1.3).
 *
 * Three stages — Build, Verification, Publish — derived only from what
 * the server actually returned for the build. Nothing is invented:
 * there is no "ran N commands / read N files" data on the API, so the
 * rows quote the real evidence instead — build-log line count,
 * endpoint-test pass counts, live-check HTTP status and check counts,
 * repo name and live URL. A stage with no evidence yet says so
 * ("No endpoint test results yet") instead of faking a row.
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
