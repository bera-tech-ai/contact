/**
 * BeraHost API client.
 *
 * Every endpoint here exists in the platform source
 * (~/workspace/berahost-agentbera-export). See API.md for the full
 * inventory with source file:line references.
 *
 * Base URL: {host}/api  (artifacts/api-server/src/app.ts:57
 * `app.use("/api", router)`).
 * Auth: `x-api-key: <key>` header (lib/api-spec/openapi.yaml:2615-2619),
 * or `Authorization: Bearer <key>`. Scopes: read / write / payments
 * (artifacts/api-server/src/middlewares/requireAuth.ts).
 *
 * This module has no React Native / Expo imports so it can be unit-tested
 * in plain Node (vitest). It never logs an API key.
 */

export const HOSTS = {
  new: {
    id: 'new' as const,
    label: 'New host',
    url: 'https://berahost-fbeiqtj7.manus.space',
    note: 'Default. Separate database from the old host.',
  },
  old: {
    id: 'old' as const,
    label: 'Old host',
    url: 'https://berahost-gbyspbc3.manus.space',
    note: 'Original host. Separate database from the new host.',
  },
} as const;

export type HostId = keyof typeof HOSTS;

export const DEFAULT_HOST_ID: HostId = 'new';

/** Deployment statuses the platform actually emits. */
export type DeploymentStatus =
  | 'running'
  | 'deploying'
  | 'stopped'
  | 'queued'
  | 'building'
  | 'crashed'
  | 'failed'
  | string;

export interface Bot {
  id: number;
  name: string;
  repoUrl: string;
  description: string | null;
  platform: string;
  isFeatured: boolean;
  requiredVars: Record<string, unknown> | null;
  optionalVars: Record<string, unknown> | null;
  sessionGuideUrl: string | null;
  systemDeps: string[] | null;
  startCommand: string | null;
  version: number;
  createdAt: string;
}

/** Bot (WhatsApp) deployment — openapi.yaml#/components/schemas/Deployment. */
export interface BotDeployment {
  kind: 'bot';
  id: number;
  userId: number;
  botId: number;
  containerId: string | null;
  pid: number | null;
  /** Omitted from API-key responses (serializeDeployment, apiKeySafe). */
  envVars?: Record<string, string>;
  sessionIdLocked: boolean;
  status: DeploymentStatus;
  platform: string | null;
  customName: string | null;
  lastActive: string | null;
  storageUsedMb: number;
  storageLimitMb: number;
  createdAt: string;
  updatedAt: string | null;
  bot: Bot | null;
}

/** Web deployment — webDeployments.ts serialize(). */
export interface WebDeployment {
  kind: 'web';
  id: number;
  userId?: number;
  repoUrl: string;
  githubRepoId?: number | null;
  githubFullName?: string | null;
  githubPrivate?: boolean;
  branch: string;
  customName: string | null;
  slug: string;
  publicUrl: string;
  buildCommand?: string | null;
  startCommand?: string | null;
  scannedVars: string[];
  status: DeploymentStatus;
  autoDeploy?: boolean;
  lastCommitSha?: string | null;
  lastCommitMessage?: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string | null;
}

export type AnyDeployment = BotDeployment | WebDeployment;

export interface BotLog {
  id: number;
  deploymentId: number;
  logLine: string;
  logType: string;
  createdAt: string;
}

/**
 * GET /api/deployments/{id}/metrics — deployments.ts:382.
 * `uptime` is seconds since updatedAt while running, else 0. There is NO
 * uptime percentage anywhere in the API — never display one.
 */
export interface DeploymentMetrics {
  deploymentId: number;
  pid: number | null;
  status: DeploymentStatus;
  cpu: number;
  memMb: number;
  threads: number;
  logsLastHour: number;
  uptime: number;
}

export interface SubscriptionStatus {
  plan: string;
  planDetails: {
    id: string;
    name: string;
    priceKes: number;
    maxBots: number;
    maxWebApps: number;
    maxDeployments: number;
    features: string[];
  } | null;
  expiresAt: string | null;
  isActive: boolean;
  billing: string;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  priceKes: number;
  coinsPerMonth: number;
  maxBots: number | null;
  maxWebApps?: number | null;
  features: string[];
}

export interface PlatformService {
  id: string;
  name: string;
  status: 'operational' | 'degraded' | 'not_monitored' | string;
  detail: string;
}

/** GET /api/status — public platform health (health.ts:13). */
export interface PlatformStatus {
  checkedAt: string;
  services: PlatformService[];
}

export interface AppNotification {
  id: number;
  userId: number;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asString(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function asNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Parse a Deployment defensively: unknown/missing fields never crash. */
export function parseBotDeployment(raw: unknown): BotDeployment | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  const bot = isRecord(raw.bot) ? parseBot(raw.bot) : null;
  return {
    kind: 'bot',
    id,
    userId: asNumber(raw.userId) ?? 0,
    botId: asNumber(raw.botId) ?? 0,
    containerId: asString(raw.containerId),
    pid: asNumber(raw.pid),
    envVars: isRecord(raw.envVars)
      ? (raw.envVars as Record<string, string>)
      : undefined,
    sessionIdLocked: raw.sessionIdLocked === true,
    status: asString(raw.status) ?? 'unknown',
    platform: asString(raw.platform),
    customName: asString(raw.customName),
    lastActive: asString(raw.lastActive),
    storageUsedMb: asNumber(raw.storageUsedMb) ?? 0,
    storageLimitMb: asNumber(raw.storageLimitMb) ?? 0,
    createdAt: asString(raw.createdAt) ?? '',
    updatedAt: asString(raw.updatedAt),
    bot,
  };
}

export function parseBot(raw: unknown): Bot | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  return {
    id,
    name: asString(raw.name) ?? `Bot #${id}`,
    repoUrl: asString(raw.repoUrl) ?? '',
    description: asString(raw.description),
    platform: asString(raw.platform) ?? '',
    isFeatured: raw.isFeatured === true,
    requiredVars: isRecord(raw.requiredVars)
      ? (raw.requiredVars as Record<string, unknown>)
      : null,
    optionalVars: isRecord(raw.optionalVars)
      ? (raw.optionalVars as Record<string, unknown>)
      : null,
    sessionGuideUrl: asString(raw.sessionGuideUrl),
    systemDeps: Array.isArray(raw.systemDeps)
      ? raw.systemDeps.filter((x): x is string => typeof x === 'string')
      : null,
    startCommand: asString(raw.startCommand),
    version: asNumber(raw.version) ?? 0,
    createdAt: asString(raw.createdAt) ?? '',
  };
}

export function parseWebDeployment(raw: unknown): WebDeployment | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  return {
    kind: 'web',
    id,
    userId: asNumber(raw.userId) ?? undefined,
    repoUrl: asString(raw.repoUrl) ?? '',
    githubRepoId: asNumber(raw.githubRepoId),
    githubFullName: asString(raw.githubFullName),
    githubPrivate: typeof raw.githubPrivate === 'boolean' ? raw.githubPrivate : undefined,
    branch: asString(raw.branch) ?? 'main',
    customName: asString(raw.customName),
    slug: asString(raw.slug) ?? '',
    publicUrl: asString(raw.publicUrl) ?? '',
    buildCommand: asString(raw.buildCommand),
    startCommand: asString(raw.startCommand),
    scannedVars: Array.isArray(raw.scannedVars)
      ? raw.scannedVars.filter((x): x is string => typeof x === 'string')
      : [],
    status: asString(raw.status) ?? 'unknown',
    autoDeploy: typeof raw.autoDeploy === 'boolean' ? raw.autoDeploy : undefined,
    lastCommitSha: asString(raw.lastCommitSha),
    lastCommitMessage: asString(raw.lastCommitMessage),
    expiresAt: asString(raw.expiresAt),
    createdAt: asString(raw.createdAt) ?? '',
    updatedAt: asString(raw.updatedAt),
  };
}

export function parseBotLog(raw: unknown): BotLog | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  return {
    id,
    deploymentId: asNumber(raw.deploymentId) ?? 0,
    logLine: asString(raw.logLine) ?? '',
    logType: asString(raw.logType) ?? 'info',
    createdAt: asString(raw.createdAt) ?? '',
  };
}

export function parseMetrics(raw: unknown): DeploymentMetrics | null {
  if (!isRecord(raw)) return null;
  const deploymentId = asNumber(raw.deploymentId);
  if (deploymentId === null) return null;
  return {
    deploymentId,
    pid: asNumber(raw.pid),
    status: asString(raw.status) ?? 'unknown',
    cpu: asNumber(raw.cpu) ?? 0,
    memMb: asNumber(raw.memMb) ?? 0,
    threads: asNumber(raw.threads) ?? 0,
    logsLastHour: asNumber(raw.logsLastHour) ?? 0,
    uptime: asNumber(raw.uptime) ?? 0,
  };
}

export function parseSubscriptionStatus(raw: unknown): SubscriptionStatus | null {
  if (!isRecord(raw)) return null;
  const details = isRecord(raw.planDetails)
    ? {
        id: asString(raw.planDetails.id) ?? '',
        name: asString(raw.planDetails.name) ?? '',
        priceKes: asNumber(raw.planDetails.priceKes) ?? 0,
        maxBots: asNumber(raw.planDetails.maxBots) ?? 0,
        maxWebApps: asNumber(raw.planDetails.maxWebApps) ?? 0,
        maxDeployments: asNumber(raw.planDetails.maxDeployments) ?? 0,
        features: Array.isArray(raw.planDetails.features)
          ? raw.planDetails.features.filter((x): x is string => typeof x === 'string')
          : [],
      }
    : null;
  return {
    plan: asString(raw.plan) ?? 'free',
    planDetails: details,
    expiresAt: asString(raw.expiresAt),
    isActive: raw.isActive === true,
    billing: asString(raw.billing) ?? '',
  };
}

export function parsePlatformStatus(raw: unknown): PlatformStatus | null {
  if (!isRecord(raw) || !Array.isArray(raw.services)) return null;
  return {
    checkedAt: asString(raw.checkedAt) ?? '',
    services: raw.services
      .filter(isRecord)
      .map((s) => ({
        id: asString(s.id) ?? '',
        name: asString(s.name) ?? '',
        status: asString(s.status) ?? 'not_monitored',
        detail: asString(s.detail) ?? '',
      })),
  };
}

export function parseNotification(raw: unknown): AppNotification | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  return {
    id,
    userId: asNumber(raw.userId) ?? 0,
    title: asString(raw.title) ?? '',
    message: asString(raw.message) ?? '',
    isRead: raw.isRead === true,
    createdAt: asString(raw.createdAt) ?? '',
  };
}

/** Parse `KEY=value` lines into an env object. Values may contain `=`. */
export function parseEnvText(text: string): { env: Record<string, string>; errors: string[] } {
  const env: Record<string, string> = {};
  const errors: string[] = [];
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) {
      errors.push(`Skipped line without KEY=value: ${line}`);
      continue;
    }
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      errors.push(`Invalid env key: ${key}`);
      continue;
    }
    env[key] = value;
  }
  return { env, errors };
}

/** Format metrics.uptime (seconds, 0 unless running) as "12d 4h". */
export function formatUptime(totalSeconds: number): string | null {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return null;
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

/** Display name for a deployment: custom name, else bot name, else fallback. */
export function deploymentName(d: AnyDeployment): string {
  if (d.customName) return d.customName;
  if (d.kind === 'bot') return d.bot?.name ?? `Bot #${d.id}`;
  return d.githubFullName ?? d.slug ?? `Web #${d.id}`;
}

/** Repo / URL line shown under a deployment name. */
export function deploymentSubtitle(d: AnyDeployment): string {
  if (d.kind === 'bot') return d.bot?.repoUrl ?? '';
  return d.publicUrl || d.repoUrl;
}

export function apiBaseUrl(hostUrl: string): string {
  return `${hostUrl.replace(/\/$/, '')}/api`;
}

export interface ClientOptions {
  hostUrl: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}

export class BeraHostClient {
  readonly baseUrl: string;
  private apiKey: string | undefined;
  private doFetch: typeof fetch;

  constructor(opts: ClientOptions) {
    this.baseUrl = apiBaseUrl(opts.hostUrl);
    this.apiKey = opts.apiKey;
    this.doFetch = opts.fetchImpl ?? fetch;
  }

  setApiKey(key: string | undefined) {
    this.apiKey = key;
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) h['x-api-key'] = this.apiKey;
    return h;
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
    parse?: (raw: unknown) => T | null,
  ): Promise<T> {
    let res: Response;
    try {
      res = await this.doFetch(`${this.baseUrl}${path}`, {
        ...init,
        headers: { ...this.headers(), ...(init.headers ?? {}) },
      });
    } catch (e) {
      throw new ApiError(0, `Could not reach ${this.baseUrl}. Check the host and your connection.`);
    }
    let body: unknown = null;
    const text = await res.text();
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    if (!res.ok) {
      const msg =
        (isRecord(body) && typeof body.error === 'string' && body.error) ||
        `Request failed (${res.status})`;
      throw new ApiError(res.status, msg);
    }
    if (parse) {
      const parsed = parse(body);
      if (parsed === null) throw new ApiError(res.status, 'Unexpected response from server.');
      return parsed;
    }
    return body as T;
  }

  private get<T>(path: string, parse?: (raw: unknown) => T | null): Promise<T> {
    return this.request<T>(path, { method: 'GET' }, parse);
  }

  private post<T>(path: string, body?: unknown, parse?: (raw: unknown) => T | null): Promise<T> {
    return this.request<T>(
      path,
      { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) },
      parse,
    );
  }

  // ---- Public (no key) ----
  health(): Promise<{ status: string }> {
    return this.get('/healthz', (raw) =>
      isRecord(raw) && typeof raw.status === 'string' ? { status: raw.status } : null,
    );
  }

  platformStatus(): Promise<PlatformStatus> {
    return this.get('/status', parsePlatformStatus);
  }

  listBots(): Promise<Bot[]> {
    return this.get('/bots', (raw) =>
      Array.isArray(raw) ? raw.map(parseBot).filter((b): b is Bot => b !== null) : null,
    );
  }

  listPlans(): Promise<SubscriptionPlan[]> {
    return this.get('/subscriptions/plans', (raw) =>
      Array.isArray(raw)
        ? raw
            .filter(isRecord)
            .map((p) => ({
              id: asString(p.id) ?? '',
              name: asString(p.name) ?? '',
              priceKes: asNumber(p.priceKes) ?? 0,
              coinsPerMonth: asNumber(p.coinsPerMonth) ?? 0,
              maxBots: asNumber(p.maxBots),
              maxWebApps: asNumber(p.maxWebApps),
              features: Array.isArray(p.features)
                ? p.features.filter((x): x is string => typeof x === 'string')
                : [],
            }))
        : null,
    );
  }

  // ---- Bot deployments (read scope) ----
  listBotDeployments(): Promise<BotDeployment[]> {
    return this.get('/deployments', (raw) =>
      Array.isArray(raw)
        ? raw.map(parseBotDeployment).filter((d): d is BotDeployment => d !== null)
        : null,
    );
  }

  getBotDeployment(id: number): Promise<BotDeployment> {
    return this.get(`/deployments/${id}`, parseBotDeployment);
  }

  getBotLogs(id: number, limit = 100): Promise<BotLog[]> {
    return this.get(`/deployments/${id}/logs?limit=${limit}`, (raw) =>
      Array.isArray(raw)
        ? raw.map(parseBotLog).filter((l): l is BotLog => l !== null)
        : null,
    );
  }

  getBotMetrics(id: number): Promise<DeploymentMetrics> {
    return this.get(`/deployments/${id}/metrics`, parseMetrics);
  }

  // ---- Web deployments (read scope) ----
  listWebDeployments(): Promise<WebDeployment[]> {
    return this.get('/web-deployments', (raw) =>
      Array.isArray(raw)
        ? raw.map(parseWebDeployment).filter((d): d is WebDeployment => d !== null)
        : null,
    );
  }

  getWebDeployment(id: number): Promise<WebDeployment> {
    return this.get(`/web-deployments/${id}`, parseWebDeployment);
  }

  // ---- Bot deployments (write scope) ----
  /** POST /deployments — requires an active subscription (402 otherwise). */
  createBotDeployment(body: {
    botId: number;
    envVars: Record<string, string>;
    customName?: string;
  }): Promise<BotDeployment> {
    return this.post('/deployments', body, parseBotDeployment);
  }

  startBotDeployment(id: number): Promise<BotDeployment> {
    return this.post(`/deployments/${id}/start`, undefined, parseBotDeployment);
  }

  stopBotDeployment(id: number): Promise<BotDeployment> {
    return this.post(`/deployments/${id}/stop`, undefined, parseBotDeployment);
  }

  /**
   * No dedicated restart endpoint exists in the platform. Restart is
   * stop-then-start using the two real endpoints, and the UI says so.
   */
  async restartBotDeployment(id: number): Promise<BotDeployment> {
    await this.stopBotDeployment(id);
    return this.startBotDeployment(id);
  }

  deleteBotDeployment(id: number): Promise<{ message: string }> {
    return this.request<{ message: string }>(`/deployments/${id}`, { method: 'DELETE' }, (raw) =>
      isRecord(raw) && typeof raw.message === 'string' ? { message: raw.message } : { message: 'Deleted' },
    );
  }

  updateBotEnv(id: number, envVars: Record<string, string>): Promise<BotDeployment> {
    return this.request<BotDeployment>(
      `/deployments/${id}/env`,
      { method: 'PUT', body: JSON.stringify({ envVars }) },
      parseBotDeployment,
    );
  }

  cloneBotDeployment(id: number): Promise<unknown> {
    return this.post(`/deployments/${id}/clone`);
  }

  // ---- Web deployments (write scope) ----
  scanWebRepo(repoUrl: string): Promise<{ repoUrl: string; message: string }> {
    return this.post('/web-deployments/scan', { repoUrl }, (raw) =>
      isRecord(raw)
        ? { repoUrl: asString(raw.repoUrl) ?? repoUrl, message: asString(raw.message) ?? '' }
        : null,
    );
  }

  /** POST /web-deployments — created with status "queued", build starts async. */
  createWebDeployment(body: {
    repoUrl: string;
    branch?: string;
    customName?: string;
    buildCommand?: string;
    startCommand?: string;
    envVars?: Record<string, string>;
  }): Promise<WebDeployment> {
    return this.post('/web-deployments', body, parseWebDeployment);
  }

  startWebDeployment(id: number): Promise<{ message: string }> {
    return this.post(`/web-deployments/${id}/start`, undefined, (raw) =>
      isRecord(raw) && typeof raw.message === 'string' ? { message: raw.message } : { message: 'Starting' },
    );
  }

  stopWebDeployment(id: number): Promise<{ message: string }> {
    return this.post(`/web-deployments/${id}/stop`, undefined, (raw) =>
      isRecord(raw) && typeof raw.message === 'string' ? { message: raw.message } : { message: 'Stopped' },
    );
  }

  /** Web restart is also stop-then-start; no dedicated endpoint exists. */
  async restartWebDeployment(id: number): Promise<{ message: string }> {
    await this.stopWebDeployment(id);
    return this.startWebDeployment(id);
  }

  deleteWebDeployment(id: number): Promise<{ message: string }> {
    return this.request<{ message: string }>(
      `/web-deployments/${id}`,
      { method: 'DELETE' },
      (raw) =>
        isRecord(raw) && typeof raw.message === 'string'
          ? { message: raw.message }
          : { message: 'Deleted' },
    );
  }

  // ---- Account (read scope) ----
  subscriptionStatus(): Promise<SubscriptionStatus> {
    return this.get('/subscriptions/status', parseSubscriptionStatus);
  }

  listNotifications(): Promise<AppNotification[]> {
    return this.get('/notifications', (raw) =>
      Array.isArray(raw)
        ? raw.map(parseNotification).filter((n): n is AppNotification => n !== null)
        : null,
    );
  }

  markNotificationRead(id: number): Promise<{ message: string }> {
    return this.post(`/notifications/${id}/read`, undefined, (raw) =>
      isRecord(raw) && typeof raw.message === 'string' ? { message: raw.message } : { message: 'Marked read' },
    );
  }

  listPayments(): Promise<unknown[]> {
    return this.get('/payments/history', (raw) => (Array.isArray(raw) ? raw : null));
  }
}
