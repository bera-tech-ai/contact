import { describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  BeraHostClient,
  apiBaseUrl,
  deploymentName,
  formatUptime,
  parseBotDeployment,
  parseBotLog,
  parseBot,
  parseEnvText,
  parseBoolText,
  isSecretVar,
  mergeEnvFields,
  validateEnvFields,
  varMeta,
  parseEnvFields,
  booleanFieldValueFromEnv,
  textFieldValueFromEnv,
  envVarsFromFieldValues,
  parseMetrics,
  parsePairingCode,
  parseGithubStatus,
  parsePlatformStatus,
  parseRedeemResult,
  parseSubscriptionStatus,
  parseWebDeployment,
} from '../src/lib/api';

describe('apiBaseUrl', () => {
  it('appends /api and strips a trailing slash', () => {
    expect(apiBaseUrl('https://berahost-fbeiqtj7.manus.space')).toBe(
      'https://berahost-fbeiqtj7.manus.space/api',
    );
    expect(apiBaseUrl('https://berahost-gbyspbc3.manus.space/')).toBe(
      'https://berahost-gbyspbc3.manus.space/api',
    );
  });
});

describe('parseBotDeployment', () => {
  it('parses a full Deployment shape (openapi.yaml#/components/schemas/Deployment)', () => {
    const d = parseBotDeployment({
      id: 11,
      userId: 2,
      botId: 3,
      containerId: null,
      pid: 1234,
      sessionIdLocked: true,
      status: 'running',
      platform: 'whatsapp',
      customName: 'Bera AI',
      lastActive: '2026-12-11T08:00:00.000Z',
      storageUsedMb: 120,
      storageLimitMb: 512,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-11T08:00:00.000Z',
      bot: {
        id: 3,
        name: 'Bera AI',
        repoUrl: 'https://github.com/bera-tech-ai/cloud-bera',
        platform: 'whatsapp',
        isFeatured: true,
        version: 1,
        createdAt: '2026-11-01T00:00:00.000Z',
      },
    });
    expect(d?.kind).toBe('bot');
    expect(d?.status).toBe('running');
    expect(d?.bot?.name).toBe('Bera AI');
    expect(deploymentName(d!)).toBe('Bera AI');
  });

  it('returns null for non-objects and records without an id', () => {
    expect(parseBotDeployment(null)).toBeNull();
    expect(parseBotDeployment({ status: 'running' })).toBeNull();
    expect(parseBotDeployment('running')).toBeNull();
  });

  it('tolerates missing optional fields', () => {
    const d = parseBotDeployment({ id: 1, status: 'deploying' });
    expect(d?.status).toBe('deploying');
    expect(d?.bot).toBeNull();
    expect(deploymentName(d!)).toBe('Bot #1');
  });
});

describe('parseWebDeployment', () => {
  it('parses the web serialize() shape (webDeployments.ts)', () => {
    const d = parseWebDeployment({
      id: 76,
      repoUrl: 'https://github.com/bera-tech-ai/cinemax-predict',
      branch: 'main',
      customName: 'Cinemax Predict',
      slug: 'site-02138d90cdecf2',
      publicUrl: 'https://berahost-fbeiqtj7.manus.space/web/site-02138d90cdecf2',
      scannedVars: ['DATABASE_URL'],
      status: 'running',
      createdAt: '2026-12-08T00:00:00.000Z',
      updatedAt: null,
      expiresAt: null,
    });
    expect(d?.kind).toBe('web');
    expect(d?.publicUrl).toContain('/web/site-02138d90cdecf2');
    expect(d?.scannedVars).toEqual(['DATABASE_URL']);
    expect(deploymentName(d!)).toBe('Cinemax Predict');
  });

  it('falls back to slug when there is no custom name', () => {
    const d = parseWebDeployment({ id: 5, slug: 'site-abc', status: 'queued' });
    expect(deploymentName(d!)).toBe('site-abc');
  });
});

describe('parseBot envFields', () => {
  it('parses typed fields from a Bera AI bot payload, defaults to [] otherwise', () => {
    const b = parseBot({
      id: 3,
      name: 'Bera AI',
      envFields: [
        { env: 'OWNER_NUMBER', type: 'text', label: 'Owner number', desc: 'Your number', required: true },
        { env: 'AUTO_STATUS_VIEW', type: 'boolean', label: 'Status view', desc: 'Auto-view statuses', default: true },
        { env: 'CHATBERA', type: 'boolean', label: 'ChatBera', desc: 'AI replies as you', default: true },
        { env: 'GROQ_API_KEY', type: 'secret', label: 'Groq API key', desc: 'AI provider key' },
        { env: 'BAD', type: 'toggle', label: 'Bad type', desc: 'dropped' },
        { env: 'NO_LABEL', type: 'text', desc: 'dropped' },
      ],
    });
    expect(b?.envFields).toHaveLength(4);
    expect(b?.envFields[0]).toEqual({
      env: 'OWNER_NUMBER',
      type: 'text',
      label: 'Owner number',
      desc: 'Your number',
      required: true,
    });
    expect(b?.envFields[1]).toEqual({
      env: 'AUTO_STATUS_VIEW',
      type: 'boolean',
      label: 'Status view',
      desc: 'Auto-view statuses',
      default: true,
    });
    expect(parseBot({ id: 4, name: 'Other' })?.envFields).toEqual([]);
    expect(parseEnvFields('nope')).toEqual([]);
    expect(parseEnvFields([{ env: 'X' }])).toEqual([]);
  });

  it('booleanFieldValueFromEnv falls back to default; textFieldValueFromEnv falls back to default', () => {
    const view = { env: 'AUTO_STATUS_VIEW', type: 'boolean', label: 'Status view', desc: '', default: true } as const;
    const like = { env: 'AUTO_STATUS_LIKE', type: 'boolean', label: 'Status like', desc: '', default: false } as const;
    const prefix = { env: 'PREFIX', type: 'text', label: 'Prefix', desc: '', default: '.' } as const;
    const owner = { env: 'OWNER_NUMBER', type: 'text', label: 'Owner', desc: '', required: true } as const;
    expect(booleanFieldValueFromEnv({}, view)).toBe(true);
    expect(booleanFieldValueFromEnv({}, like)).toBe(false);
    expect(booleanFieldValueFromEnv({ AUTO_STATUS_VIEW: '0' }, view)).toBe(false);
    expect(booleanFieldValueFromEnv({ AUTO_STATUS_LIKE: '1' }, like)).toBe(true);
    expect(booleanFieldValueFromEnv({ AUTO_STATUS_VIEW: 'false' }, view)).toBe(false);
    expect(textFieldValueFromEnv({}, prefix)).toBe('.');
    expect(textFieldValueFromEnv({ PREFIX: '!' }, prefix)).toBe('!');
    expect(textFieldValueFromEnv({}, owner)).toBe('');
  });

  it('envVarsFromFieldValues encodes booleans as true/false and drops empty text', () => {
    const fields = [
      { env: 'OWNER_NUMBER', type: 'text', label: 'Owner', desc: '' },
      { env: 'PREFIX', type: 'text', label: 'Prefix', desc: '', default: '.' },
      { env: 'AUTO_STATUS_VIEW', type: 'boolean', label: 'View', desc: '', default: true },
      { env: 'AUTO_STATUS_LIKE', type: 'boolean', label: 'Like', desc: '', default: false },
      { env: 'GROQ_API_KEY', type: 'secret', label: 'Groq', desc: '' },
    ] as const;
    expect(
      envVarsFromFieldValues(
        { OWNER_NUMBER: '254712345678', PREFIX: '', AUTO_STATUS_VIEW: true, AUTO_STATUS_LIKE: false, GROQ_API_KEY: '' },
        fields as never,
      ),
    ).toEqual({
      OWNER_NUMBER: '254712345678',
      AUTO_STATUS_VIEW: 'true',
      AUTO_STATUS_LIKE: 'false',
    });
  });

  it('parseBoolText accepts true/false and 1/0/on/off/yes/no, rejects the rest', () => {
    expect(parseBoolText('true')).toBe(true);
    expect(parseBoolText(' False ')).toBe(false);
    expect(parseBoolText('1')).toBe(true);
    expect(parseBoolText('off')).toBe(false);
    expect(parseBoolText('yes')).toBe(true);
    expect(parseBoolText('maybe')).toBe(null);
    expect(parseBoolText('')).toBe(null);
  });
});

describe('parseBotLog', () => {
  it('parses BotLog rows', () => {
    const l = parseBotLog({
      id: 9,
      deploymentId: 11,
      logLine: '[BERAHOST] Launching bot...',
      logType: 'info',
      createdAt: '2026-12-11T08:00:00.000Z',
    });
    expect(l?.logLine).toBe('[BERAHOST] Launching bot...');
  });
});

describe('parseMetrics', () => {
  it('parses the metrics shape (deployments.ts:382) including uptime seconds', () => {
    const m = parseMetrics({
      deploymentId: 11,
      pid: 1234,
      status: 'running',
      cpu: 2.5,
      memMb: 180,
      threads: 12,
      logsLastHour: 42,
      uptime: 1065600,
    });
    expect(m?.uptime).toBe(1065600);
    expect(formatUptime(m!.uptime)).toBe('12d 8h');
  });

  it('uptime 0 means no uptime to show', () => {
    expect(formatUptime(0)).toBeNull();
    expect(formatUptime(3600)).toBe('1h 0m');
    expect(formatUptime(90)).toBe('1m');
  });
});

describe('parseSubscriptionStatus', () => {
  it('parses subscriptions.ts:11 shape', () => {
    const s = parseSubscriptionStatus({
      plan: 'gold',
      planDetails: {
        id: 'gold',
        name: 'Gold',
        priceKes: 800,
        maxBots: 30,
        maxWebApps: 30,
        maxDeployments: 60,
        features: ['Up to 30 bots + 30 web apps'],
      },
      expiresAt: '2027-01-10T00:00:00.000Z',
      isActive: true,
      billing: 'monthly',
    });
    expect(s?.plan).toBe('gold');
    expect(s?.planDetails?.maxBots).toBe(30);
    expect(s?.isActive).toBe(true);
  });
});

describe('parsePlatformStatus', () => {
  it('parses the public /api/status shape (health.ts:13)', () => {
    const s = parsePlatformStatus({
      checkedAt: '2026-12-11T08:00:00.000Z',
      services: [
        { id: 'database', name: 'Database', status: 'operational', detail: 'Database probe succeeded.' },
        { id: 'bot-hosting', name: 'Bot hosting', status: 'not_monitored', detail: 'x' },
      ],
    });
    expect(s?.services).toHaveLength(2);
    expect(s?.services[0].status).toBe('operational');
  });

  it('rejects a body without services', () => {
    expect(parsePlatformStatus({ checkedAt: 'x' })).toBeNull();
  });
});

describe('parseEnvText', () => {
  it('parses KEY=value lines, keeps = inside values, skips blanks/comments', () => {
    const { env, errors } = parseEnvText(
      '# comment\nSESSION_ID=abc=def\nPORT=3000\n\nEMPTY=\n',
    );
    expect(env).toEqual({ SESSION_ID: 'abc=def', PORT: '3000', EMPTY: '' });
    expect(errors).toEqual([]);
  });

  it('flags bad lines instead of silently dropping them', () => {
    const { env, errors } = parseEnvText('NOEQUALS\n1BAD=x\nGOOD=y\n');
    expect(env).toEqual({ GOOD: 'y' });
    expect(errors).toHaveLength(2);
  });
});

describe('deploy env fields', () => {
  it('varMeta extracts labelled vars and drops bad keys', () => {
    expect(
      varMeta({ OWNER_NUMBER: 'Your WhatsApp number', NICK_API: '', '1BAD': 'x' }),
    ).toEqual([
      { key: 'OWNER_NUMBER', desc: 'Your WhatsApp number' },
      { key: 'NICK_API', desc: '' },
    ]);
    expect(varMeta(null)).toEqual([]);
  });

  it('isSecretVar masks tokens/keys/session ids', () => {
    expect(isSecretVar('GITHUB_TOKEN')).toBe(true);
    expect(isSecretVar('SESSION_ID')).toBe(true);
    expect(isSecretVar('OWNER_NUMBER')).toBe(false);
  });

  it('validateEnvFields requires required keys and digits-only numbers', () => {
    expect(validateEnvFields({}, ['OWNER_NUMBER'])).toEqual([
      'OWNER_NUMBER is required — fill it in before deploying.',
    ]);
    expect(validateEnvFields({ OWNER_NUMBER: '254712345678' }, ['OWNER_NUMBER'])).toEqual([]);
    expect(validateEnvFields({ OWNER_NUMBER: 'abc' }, ['OWNER_NUMBER'])).toHaveLength(1);
  });

  it('mergeEnvFields drops empties and lets advanced text win', () => {
    expect(mergeEnvFields({ A: '1', B: '  ' }, { A: '2', C: '3' })).toEqual({
      A: '2',
      C: '3',
    });
  });
});

describe('BeraHostClient', () => {
  it('sends x-api-key and hits {host}/api paths', async () => {
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toBe('https://berahost-fbeiqtj7.manus.space/api/deployments');
      expect((init.headers as Record<string, string>)['x-api-key']).toBe('test-key');
      return new Response('[]', { status: 200 });
    });
    const client = new BeraHostClient({
      hostUrl: 'https://berahost-fbeiqtj7.manus.space',
      apiKey: 'test-key',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(client.listBotDeployments()).resolves.toEqual([]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('surfaces the server error message with its status code', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'Invalid or expired API key' }), { status: 401 }),
    );
    const client = new BeraHostClient({
      hostUrl: 'https://berahost-fbeiqtj7.manus.space',
      apiKey: 'bad-key',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(client.listBotDeployments()).rejects.toMatchObject({
      status: 401,
      message: 'Invalid or expired API key',
    } satisfies Partial<ApiError>);
  });

  it('reports unreachable hosts as status 0 instead of crashing', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('network down');
    });
    const client = new BeraHostClient({
      hostUrl: 'https://berahost-fbeiqtj7.manus.space',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(client.health()).rejects.toMatchObject({ status: 0 });
  });

  it('restart is stop-then-start (no dedicated endpoint exists)', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      calls.push(url);
      return new Response(
        JSON.stringify({ id: 1, status: 'deploying', sessionIdLocked: true }),
        { status: 200 },
      );
    });
    const client = new BeraHostClient({
      hostUrl: 'https://berahost-fbeiqtj7.manus.space',
      apiKey: 'k',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await client.restartBotDeployment(1);
    expect(calls).toEqual([
      'https://berahost-fbeiqtj7.manus.space/api/deployments/1/stop',
      'https://berahost-fbeiqtj7.manus.space/api/deployments/1/start',
    ]);
  });
});

describe('v1.1.0 parsers', () => {
  it('parses API keys and the once-only created key (apikeys.ts)', async () => {
    const { parseApiKey, parseCreatedApiKey } = await import('../src/lib/api');
    const k = parseApiKey({
      id: 4,
      userId: 2,
      name: 'Phone',
      scopes: ['read', 'write'],
      lastUsed: '2026-12-11T08:00:00.000Z',
      expiresAt: null,
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    expect(k?.scopes).toEqual(['read', 'write']);
    expect(k?.lastUsed).toContain('2026-12-11');
    expect(parseApiKey({ name: 'no id' })).toBeNull();
    const created = parseCreatedApiKey({
      id: 5,
      key: 'bh_test_secret',
      name: 'Phone',
      scopes: ['read'],
      expiresAt: null,
      createdAt: '2026-12-11T00:00:00.000Z',
    });
    expect(created?.key).toBe('bh_test_secret');
    // No secret without an id + key pair.
    expect(parseCreatedApiKey({ id: 5 })).toBeNull();
  });

  it('parses referral info incl. program + rewards (referrals.ts:9)', async () => {
    const { parseReferralInfo } = await import('../src/lib/api');
    const r = parseReferralInfo({
      referralCode: 'ABC123',
      totalReferrals: 2,
      qualifiedReferrals: 1,
      referrals: [{ id: 7, createdAt: '2026-12-01T00:00:00.000Z', qualifiedAt: null }],
      program: { enabled: true, referralsRequired: 3, rewardPlan: 'starter', rewardDurationDays: 30 },
      progressTowardReward: 1,
      rewards: [{ id: 1, plan: 'starter', durationDays: 30, status: 'available', createdAt: '2026-12-10T00:00:00.000Z', claimedAt: null, expiresAt: null }],
    });
    expect(r?.referralCode).toBe('ABC123');
    expect(r?.program?.referralsRequired).toBe(3);
    expect(r?.rewards[0].status).toBe('available');
    expect(r?.progressTowardReward).toBe(1);
  });

  it('parses payment history rows (payments.ts:128)', async () => {
    const { parsePayment } = await import('../src/lib/api');
    const p = parsePayment({
      id: 9,
      payheroTxnId: 'PH-1',
      phone: '254712345678',
      amountKes: 800,
      package: 'sub:gold',
      status: 'success',
      createdAt: '2026-12-10T00:00:00.000Z',
    });
    expect(p?.amountKes).toBe(800);
    expect(p?.package).toBe('sub:gold');
    expect(p?.status).toBe('success');
    expect(parsePayment({ amountKes: 1 })).toBeNull();
  });

  it('parses restart schedules incl. null (no schedule) (scheduled.ts:21)', async () => {
    const { parseRestartSchedule } = await import('../src/lib/api');
    const s = parseRestartSchedule({
      id: 3,
      deploymentId: 11,
      restartTime: '03:00',
      timezone: 'Africa/Nairobi',
      isEnabled: true,
      lastRestartAt: null,
      nextRestartAt: '2026-12-12T00:00:00.000Z',
      note: 'nightly',
    });
    expect(s?.restartTime).toBe('03:00');
    expect(s?.isEnabled).toBe(true);
    expect(parseRestartSchedule(null)).toBeNull();
  });

  it('parses log search results (logsearch.ts:9)', async () => {
    const { parseLogSearchResult } = await import('../src/lib/api');
    const r = parseLogSearchResult({
      query: 'error',
      total: 1,
      logs: [{ id: 1, deploymentId: 11, logLine: 'boom', logType: 'error', createdAt: '2026-12-11T00:00:00.000Z' }],
    });
    expect(r?.total).toBe(1);
    expect(r?.logs[0].logLine).toBe('boom');
  });

  it('parses Agent Bera builds with env keys only, never values (agentBera.ts serialize)', async () => {
    const { parseAgentBuild } = await import('../src/lib/api');
    const b = parseAgentBuild({
      id: 2,
      prompt: 'A bakery site',
      name: 'A bakery site',
      status: 'live',
      error: null,
      plan: 'gold',
      envVarKeys: ['DATABASE_URL'],
      testResults: null,
      liveCheck: { url: 'https://x/web/site-1', ok: true },
      buildLog: 'ok',
      parentId: null,
      builtinDb: false,
      apiUrl: null,
      repoUrl: 'https://github.com/u/r',
      repoFullName: 'u/r',
      webDeploymentId: 76,
      deploymentStatus: 'running',
      publicUrl: 'https://berahost-fbeiqtj7.manus.space/web/site-1',
      createdAt: '2026-12-11T00:00:00.000Z',
      updatedAt: null,
    });
    expect(b?.envVarKeys).toEqual(['DATABASE_URL']);
    expect(b?.publicUrl).toContain('/web/site-1');
    expect((b as unknown as Record<string, unknown>).envVars).toBeUndefined();
  });

  it('parses support tickets, teams, leaderboard, marketplace submissions', async () => {
    const { parseSupportTicket, parseTeam, parseLeaderboardEntry, parseMarketplaceSubmission } =
      await import('../src/lib/api');
    expect(parseSupportTicket({ id: 1, subject: 'Help', status: 'open', priority: 'high', createdAt: '2026-12-11T00:00:00.000Z' })?.priority).toBe('high');
    const t = parseTeam({ id: 1, name: 'Crew', ownerId: 2, isOwner: true, members: [{ id: 1, userId: 2, role: 'owner', canDeploy: true, canViewLogs: true, canManageBilling: true, joinedAt: '2026-12-11T00:00:00.000Z' }], createdAt: '2026-12-11T00:00:00.000Z' });
    expect(t?.members).toHaveLength(1);
    expect(t?.inviteCode).toBeUndefined();
    expect(parseLeaderboardEntry({ userId: 2, displayName: 'bera', totalBots: 3, restartCount: 1, healthScore: 98 })?.healthScore).toBe(98);
    expect(parseMarketplaceSubmission({ id: 1, name: 'X', description: 'd', repoUrl: 'https://github.com/u/r', platform: 'whatsapp', status: 'pending', createdAt: '2026-12-11T00:00:00.000Z' })?.status).toBe('pending');
  });

  it('parses GitHub status/repos and domain orders', async () => {
    const { parseGithubStatus, parseGithubRepo, parseDomainOrder } = await import('../src/lib/api');
    expect(parseGithubStatus({ connected: true, method: 'oauth', login: 'bera-tech-ai', avatarUrl: null, userId: '123' })?.login).toBe('bera-tech-ai');
    expect(parseGithubRepo({ id: 1, fullName: 'bera-tech-ai/x', name: 'x', ownerLogin: 'bera-tech-ai', private: false, htmlUrl: 'https://github.com/bera-tech-ai/x', defaultBranch: 'main', description: null, updatedAt: null })?.defaultBranch).toBe('main');
    expect(parseDomainOrder({ id: 1, hostname: 'example.com', amountKes: 134, adminFree: false, verificationToken: 'bera-verify-abc', message: 'ok' })?.verificationToken).toBe('bera-verify-abc');
  });

  it('greeting follows time of day (dashboard.tsx greeting())', async () => {
    const { greetingForHour, relativeTime } = await import('../src/lib/api');
    expect(greetingForHour(8)).toBe('Good morning');
    expect(greetingForHour(13)).toBe('Good afternoon');
    expect(greetingForHour(20)).toBe('Good evening');
    const now = Date.parse('2026-12-11T12:00:00.000Z');
    expect(relativeTime('2026-12-11T11:55:00.000Z', now)).toBe('5m ago');
    expect(relativeTime('2026-12-11T10:00:00.000Z', now)).toBe('2h ago');
    expect(relativeTime('2026-12-09T12:00:00.000Z', now)).toBe('2d ago');
    expect(relativeTime(null)).toBe('unknown time');
  });

  it('client sends the verified request bodies (env/webhook/schedule/domain/subscribe)', async () => {
    const calls: { url: string; body: string | undefined; method: string | undefined }[] = [];
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), body: init.body as string | undefined, method: init.method });
      if (String(url).includes('/env')) return new Response(JSON.stringify({ id: 1, status: 'running' }), { status: 200 });
      if (String(url).includes('/webhook')) return new Response(JSON.stringify({ id: 1, status: 'running' }), { status: 200 });
      if (String(url).includes('/schedule')) return new Response(JSON.stringify({ message: 'Restart schedule saved', nextRestartAt: '2026-12-12T00:00:00.000Z' }), { status: 200 });
      if (String(url).includes('/domains')) return new Response(JSON.stringify({ id: 1, hostname: 'example.com', amountKes: 134, adminFree: false, verificationToken: 'bera-verify-abc', message: 'ok' }), { status: 201 });
      if (String(url).includes('/subscribe')) return new Response(JSON.stringify({ message: 'Payment initiated', transactionId: 42, plan: 'gold', amountKes: 800 }), { status: 200 });
      return new Response('{}', { status: 200 });
    });
    const client = new BeraHostClient({
      hostUrl: 'https://berahost-fbeiqtj7.manus.space',
      apiKey: 'k',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await client.updateBotEnv(1, { PREFIX: '!' });
    await client.updateBotWebhook(1, { webhookUrl: 'https://example.com/hook', events: ['crash'] });
    await client.saveRestartSchedule(1, { restartTime: '03:00', timezone: 'Africa/Nairobi', isEnabled: true });
    await client.createDomain(5, 'example.com');
    await client.subscribePayment({ plan: 'gold', phone: '254712345678' });
    expect(calls.map((c) => c.url)).toEqual([
      'https://berahost-fbeiqtj7.manus.space/api/deployments/1/env',
      'https://berahost-fbeiqtj7.manus.space/api/deployments/1/webhook',
      'https://berahost-fbeiqtj7.manus.space/api/deployments/1/schedule',
      'https://berahost-fbeiqtj7.manus.space/api/web-deployments/5/domains',
      'https://berahost-fbeiqtj7.manus.space/api/payments/subscribe',
    ]);
    expect(JSON.parse(calls[0].body!)).toEqual({ envVars: { PREFIX: '!' } });
    expect(JSON.parse(calls[1].body!)).toEqual({ webhookUrl: 'https://example.com/hook', events: ['crash'] });
    expect(JSON.parse(calls[2].body!)).toEqual({ restartTime: '03:00', timezone: 'Africa/Nairobi', isEnabled: true });
    expect(JSON.parse(calls[3].body!)).toEqual({ hostname: 'example.com' });
    expect(JSON.parse(calls[4].body!)).toEqual({ plan: 'gold', phone: '254712345678' });
  });

  it('client posts Agent Bera create with useBuiltinDb (agentBera.ts:93)', async () => {
    let body: unknown;
    const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ id: 1, prompt: 'A bakery site', name: 'A bakery site', status: 'planning', envVarKeys: [], createdAt: '2026-12-11T00:00:00.000Z' }), { status: 202 });
    });
    const client = new BeraHostClient({
      hostUrl: 'https://berahost-fbeiqtj7.manus.space',
      apiKey: 'k',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await client.createAgentBuild({ prompt: 'A bakery site', useBuiltinDb: true });
    expect(body).toEqual({ prompt: 'A bakery site', useBuiltinDb: true });
  });

  it('client confirms/cancels an awaiting_confirm build at the right endpoints', async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(String(url));
      return new Response(
        JSON.stringify({ id: 7, prompt: 'A restaurant site', name: 'Restaurant', status: 'planning', envVarKeys: [], createdAt: '2026-12-11T00:00:00.000Z' }),
        { status: 202 },
      );
    });
    const client = new BeraHostClient({
      hostUrl: 'https://berahost-fbeiqtj7.manus.space',
      apiKey: 'k',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const confirmed = await client.confirmAgentBuild(7);
    expect(confirmed.status).toBe('planning');
    await client.cancelAgentBuild(7);
    expect(urls).toEqual([
      'https://berahost-fbeiqtj7.manus.space/api/agent-bera/builds/7/confirm',
      'https://berahost-fbeiqtj7.manus.space/api/agent-bera/builds/7/cancel',
    ]);
  });

  it('client publishes a build waiting at its local preview at the right endpoint', async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(String(url));
      return new Response(
        JSON.stringify({ id: 7, prompt: 'A restaurant site', name: 'Restaurant', status: 'publishing', envVarKeys: [], createdAt: '2026-12-11T00:00:00.000Z' }),
        { status: 202 },
      );
    });
    const client = new BeraHostClient({
      hostUrl: 'https://berahost-fbeiqtj7.manus.space',
      apiKey: 'test-key',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const published = await client.publishAgentBuild(7);
    expect(published.status).toBe('publishing');
    expect(urls).toEqual(['https://berahost-fbeiqtj7.manus.space/api/agent-bera/builds/7/publish']);
  });
});

describe('v1.1.1 parsers + client (pairing code, GitHub token, redeem)', () => {
  it('parses a pairing code and {code: null} when none detected', () => {
    expect(
      parsePairingCode({ code: 'ABCD-EFGH', phone: '254712345678', detectedAt: '2026-12-11T09:00:00.000Z' }),
    ).toEqual({ code: 'ABCD-EFGH', phone: '254712345678', detectedAt: '2026-12-11T09:00:00.000Z' });
    expect(parsePairingCode({ code: null })).toEqual({ code: null, phone: null, detectedAt: null });
    expect(parsePairingCode(null)).toBeNull();
  });

  it('parses a GitHub status, including not connected', () => {
    expect(
      parseGithubStatus({ connected: true, method: 'token', login: 'bera-tech-ai', avatarUrl: null, userId: '123' }),
    ).toEqual({ connected: true, method: 'token', login: 'bera-tech-ai', avatarUrl: null, userId: '123' });
    expect(parseGithubStatus({ connected: false })).toEqual({
      connected: false,
      method: null,
      login: null,
      avatarUrl: null,
      userId: null,
    });
    expect(parseGithubStatus(null)).toBeNull();
  });

  it('client checks GitHub status at GET /github/status', async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ connected: false, method: null, login: null, avatarUrl: null, userId: null }), { status: 200 });
    });
    const client = new BeraHostClient({
      hostUrl: 'https://berahost-fbeiqtj7.manus.space',
      apiKey: 'test-key',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(client.githubStatus()).resolves.toEqual({
      connected: false,
      method: null,
      login: null,
      avatarUrl: null,
      userId: null,
    });
    expect(urls).toEqual(['https://berahost-fbeiqtj7.manus.space/api/github/status']);
  });

  it('parses a redeem result', () => {
    expect(
      parseRedeemResult({ message: 'Code redeemed successfully', plan: 'gold', expiresAt: '2027-01-10T00:00:00.000Z' }),
    ).toEqual({ message: 'Code redeemed successfully', plan: 'gold', expiresAt: '2027-01-10T00:00:00.000Z' });
    expect(parseRedeemResult(null)).toBeNull();
  });

  it('client hits the new endpoints with the right bodies', async () => {
    const calls: { url: string; body: string | undefined; method: string | undefined }[] = [];
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), body: init.body as string | undefined, method: init.method });
      if (String(url).includes('/paircode'))
        return new Response(JSON.stringify({ code: 'ABCD-EFGH', phone: '254712345678', detectedAt: '2026-12-11T09:00:00.000Z' }), { status: 200 });
      if (String(url).includes('/github/token'))
        return new Response(JSON.stringify({ connected: true, method: 'token', login: 'bera-tech-ai', avatarUrl: null, userId: '123' }), { status: 200 });
      if (String(url).includes('/github/disconnect'))
        return new Response(JSON.stringify({ message: 'GitHub disconnected' }), { status: 200 });
      if (String(url).includes('/redeem-codes/redeem'))
        return new Response(JSON.stringify({ message: 'Code redeemed successfully', plan: 'gold', expiresAt: '2027-01-10T00:00:00.000Z' }), { status: 200 });
      return new Response('{}', { status: 200 });
    });
    const client = new BeraHostClient({
      hostUrl: 'https://berahost-fbeiqtj7.manus.space',
      apiKey: 'test-key',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(client.getPairingCode(1)).resolves.toEqual({
      code: 'ABCD-EFGH',
      phone: '254712345678',
      detectedAt: '2026-12-11T09:00:00.000Z',
    });
    await expect(client.connectGithubWithToken('ghp_testtoken1234567890')).resolves.toMatchObject({
      connected: true,
      login: 'bera-tech-ai',
    });
    await expect(client.disconnectGithub()).resolves.toEqual({ message: 'GitHub disconnected' });
    await expect(client.redeemCode('ABCDEF1234567890ABCDEF1234567890ABCD')).resolves.toEqual({
      message: 'Code redeemed successfully',
      plan: 'gold',
      expiresAt: '2027-01-10T00:00:00.000Z',
    });
    expect(calls.map((c) => c.url)).toEqual([
      'https://berahost-fbeiqtj7.manus.space/api/deployments/1/paircode',
      'https://berahost-fbeiqtj7.manus.space/api/github/token',
      'https://berahost-fbeiqtj7.manus.space/api/github/disconnect',
      'https://berahost-fbeiqtj7.manus.space/api/redeem-codes/redeem',
    ]);
    expect(calls.map((c) => c.method)).toEqual(['GET', 'POST', 'POST', 'POST']);
    expect(JSON.parse(calls[1].body!)).toEqual({ token: 'ghp_testtoken1234567890' });
    expect(JSON.parse(calls[3].body!)).toEqual({ code: 'ABCDEF1234567890ABCDEF1234567890ABCD' });
  });

  it('redeem surfaces the server 409 (already redeemed / invalid / limit)', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'Already redeemed' }), { status: 409 }),
    );
    const client = new BeraHostClient({
      hostUrl: 'https://berahost-fbeiqtj7.manus.space',
      apiKey: 'test-key',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(client.redeemCode('ABCDEF1234567890ABCDEF1234567890ABCD')).rejects.toMatchObject({
      status: 409,
      message: 'Already redeemed',
    });
  });
});
