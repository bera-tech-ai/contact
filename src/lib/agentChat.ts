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
