import { describe, expect, it } from 'vitest';
import {
  AGENT_CHAT_MAX_MESSAGES,
  AGENT_HELP_TEXT,
  QUICK_PROMPTS,
  detectIntent,
  newMessage,
  parseChatMessages,
  statusNarration,
  trimMessages,
} from '../src/lib/agentChat';
import { parseAgentBuild, parseAgentTestReport } from '../src/lib/api';

function fakeBuild(overrides: Record<string, unknown> = {}) {
  return parseAgentBuild({
    id: 1,
    prompt: 'A bakery landing page',
    name: 'Bakery',
    status: 'live',
    error: null,
    plan: null,
    envVarKeys: [],
    testResults: null,
    liveCheck: null,
    buildLog: null,
    parentId: null,
    builtinDb: false,
    apiUrl: null,
    repoUrl: 'https://github.com/x/bakery',
    repoFullName: 'x/bakery',
    webDeploymentId: 9,
    deploymentStatus: 'running',
    publicUrl: 'https://berahost-fbeiqtj7.manus.space/web/bakery',
    createdAt: '2026-12-11T00:00:00.000Z',
    updatedAt: null,
    ...overrides,
  })!;
}

describe('statusNarration', () => {
  it('narrates every server status in plain language', () => {
    expect(statusNarration('planning')).toContain('Planning');
    expect(statusNarration('generating')).toContain('Generating');
    expect(statusNarration('testing')).toContain('Testing');
    expect(statusNarration('publishing')).toContain('Publishing');
    expect(statusNarration('deploying')).toContain('Deploying');
    expect(statusNarration('verifying')).toContain('Verifying');
    expect(statusNarration('live')).toContain('live');
    expect(statusNarration('failed')).toContain('failed');
  });
  it('never invents a message for an unknown status', () => {
    expect(statusNarration('weird')).toBe('Build status: weird.');
  });
});

describe('detectIntent', () => {
  it('routes greetings and help to help', () => {
    expect(detectIntent('hello', {})).toBe('help');
    expect(detectIntent('what can you do?', {})).toBe('help');
    expect(detectIntent('niaje', {})).toBe('help');
  });
  it('routes a status question to status when a build exists', () => {
    const latest = fakeBuild({ status: 'generating' });
    expect(detectIntent('is it done yet?', { latestBuild: latest })).toBe('status');
    expect(detectIntent('how far is my build?', { latestBuild: latest })).toBe('status');
  });
  it('routes a follow-up on a live app to edit', () => {
    const latest = fakeBuild({ status: 'live' });
    expect(detectIntent('make the hero blue', { latestBuild: latest })).toBe('edit');
    expect(detectIntent('add a contact form', { latestBuild: latest })).toBe('edit');
  });
  it('does not route to edit while a build is still running', () => {
    const latest = fakeBuild({ status: 'generating' });
    expect(
      detectIntent('make the hero blue', { latestBuild: latest, latestInFlight: true }),
    ).toBe('new-build');
  });
  it('routes an explicit new request to a new build even with a live app', () => {
    const latest = fakeBuild({ status: 'live' });
    expect(detectIntent('build me a portfolio site', { latestBuild: latest })).toBe('new-build');
  });
  it('defaults to a new build with no context', () => {
    expect(detectIntent('a chama tracker app', {})).toBe('new-build');
  });
  it('routes "I confirm" to confirm — never a new build — while awaiting confirmation', () => {
    const latest = fakeBuild({ status: 'awaiting_confirm' });
    expect(detectIntent('I confirm', { latestBuild: latest })).toBe('confirm');
    expect(detectIntent('build it', { latestBuild: latest })).toBe('confirm');
    expect(detectIntent('yes build it', { latestBuild: latest })).toBe('confirm');
    expect(detectIntent('go ahead', { latestBuild: latest })).toBe('confirm');
    expect(detectIntent('yes', { latestBuild: latest })).toBe('confirm');
  });
  it('does not treat confirm words as confirm in any other status', () => {
    const live = fakeBuild({ status: 'live' });
    expect(detectIntent('I confirm', { latestBuild: live })).not.toBe('confirm');
    expect(detectIntent('build it', {})).toBe('new-build');
    expect(detectIntent('yes', {})).toBe('new-build');
  });
  it('routes "cancel" to cancel while awaiting confirmation', () => {
    const latest = fakeBuild({ status: 'awaiting_confirm' });
    expect(detectIntent('cancel', { latestBuild: latest })).toBe('cancel');
    expect(detectIntent("don't build it", { latestBuild: latest })).toBe('cancel');
    expect(detectIntent('cancel', { latestBuild: fakeBuild({ status: 'live' }) })).not.toBe('cancel');
  });
  it('routes "publish it" to publish — never a new build — while awaiting preview', () => {
    const latest = fakeBuild({ status: 'awaiting_preview' });
    expect(detectIntent('publish it', { latestBuild: latest })).toBe('publish');
    expect(detectIntent('go live', { latestBuild: latest })).toBe('publish');
    expect(detectIntent('looks good', { latestBuild: latest })).toBe('publish');
    expect(detectIntent('ship it', { latestBuild: latest })).toBe('publish');
    expect(detectIntent('cancel', { latestBuild: latest })).toBe('cancel');
  });
  it('does not treat publish words as publish in any other status', () => {
    const live = fakeBuild({ status: 'live' });
    expect(detectIntent('publish it', { latestBuild: live })).not.toBe('publish');
    expect(detectIntent('go live', { latestBuild: fakeBuild({ status: 'awaiting_confirm' }) })).not.toBe('publish');
    expect(detectIntent('publish it', {})).toBe('new-build');
  });
  it('narrates awaiting_preview and parses preview fields on the build', () => {
    expect(statusNarration('awaiting_preview')).toContain('Preview');
    const b = fakeBuild({
      status: 'awaiting_preview',
      previewUrl: 'https://berahost-fbeiqtj7.manus.space/api/agent-bera/builds/1/preview',
      previewExpiresAt: '2026-12-11T13:00:00.000Z',
    });
    expect(b.previewUrl).toBe('https://berahost-fbeiqtj7.manus.space/api/agent-bera/builds/1/preview');
    expect(b.previewExpiresAt).toBe('2026-12-11T13:00:00.000Z');
  });
});

describe('chat history helpers', () => {
  it('trims to the newest messages only', () => {
    const msgs = Array.from({ length: AGENT_CHAT_MAX_MESSAGES + 10 }, (_, i) =>
      newMessage('user', `m${i}`),
    );
    const trimmed = trimMessages(msgs);
    expect(trimmed).toHaveLength(AGENT_CHAT_MAX_MESSAGES);
    expect(trimmed[0].text).toBe('m10');
  });
  it('parses stored history defensively', () => {
    expect(parseChatMessages(null)).toEqual([]);
    expect(parseChatMessages([{ role: 'user', text: 'hi' }])).toHaveLength(1);
    expect(parseChatMessages([{ role: 'agent' }])).toHaveLength(0);
    expect(parseChatMessages('junk')).toEqual([]);
  });
  it('keeps quick prompts short and buildable', () => {
    expect(QUICK_PROMPTS.length).toBeGreaterThanOrEqual(4);
    for (const q of QUICK_PROMPTS) expect(q.prompt.length).toBeGreaterThanOrEqual(8);
  });
  it('help text states the honest limits', () => {
    expect(AGENT_HELP_TEXT).toContain('never invent a link');
  });
});

describe('parseAgentTestReport', () => {
  it('parses endpoint checks with pass counts', () => {
    const r = parseAgentTestReport({
      ok: false,
      results: [
        { name: 'GET /', ok: true, detail: '200' },
        { name: 'POST /api/orders', ok: false, detail: '500' },
      ],
      testedAt: '2026-12-11T00:00:00.000Z',
    });
    expect(r?.ok).toBe(false);
    expect(r?.results.filter((x) => x.ok)).toHaveLength(1);
    expect(r?.results[1].name).toBe('POST /api/orders');
  });
  it('returns null for a missing report', () => {
    expect(parseAgentTestReport(null)).toBeNull();
    expect(parseAgentTestReport({ ok: true })).toBeNull();
  });
});
