import { describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  BeraHostClient,
  apiBaseUrl,
  deploymentName,
  formatUptime,
  parseBotDeployment,
  parseBotLog,
  parseEnvText,
  parseMetrics,
  parsePlatformStatus,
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
