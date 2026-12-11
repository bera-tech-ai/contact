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

import {
  AgentStreamClient,
  type AgentStreamHandlers,
  type AgentStreamOptions,
} from './agentStream';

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

/**
 * One Bera AI deploy-time env field — GET /bots/{id} `envFields`
 * (openapi.yaml#/components/schemas/BeraAiEnvField). The confirmed
 * per-field design (Bera approved 2026-12-11): identity fields, true/false
 * feature switches, masked AI keys. Deploy env is starting values only;
 * the bot's DB wins after the first run and its WhatsApp commands flip
 * settings live. Anti-delete stays per-chat via .antidelete — no field.
 */
export type BeraAiEnvFieldType = 'boolean' | 'text' | 'secret';
export interface BeraAiEnvField {
  env: string;
  type: BeraAiEnvFieldType;
  label: string;
  desc: string;
  default?: string | boolean;
  required?: boolean;
}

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
  /** Bera AI (cloud-bera) per-field env definitions; empty for every other bot. */
  envFields: BeraAiEnvField[];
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
    envFields: parseEnvFields(raw.envFields),
  };
}

/** Parse the `envFields` array from a bot payload; anything malformed → []. */
export function parseEnvFields(raw: unknown): BeraAiEnvField[] {
  if (!Array.isArray(raw)) return [];
  const out: BeraAiEnvField[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const env = asString(item.env);
    const type = asString(item.type);
    const label = asString(item.label);
    const desc = asString(item.desc);
    if (!env || (type !== 'boolean' && type !== 'text' && type !== 'secret') || !label || desc === null)
      continue;
    const field: BeraAiEnvField = { env, type, label, desc };
    if (typeof item.default === 'string' || typeof item.default === 'boolean')
      field.default = item.default;
    if (item.required === true) field.required = true;
    out.push(field);
  }
  return out;
}

/** Resolve one boolean field's effective value from a stored env map (unset → default). */
export function booleanFieldValueFromEnv(
  env: Record<string, string> | null | undefined,
  field: BeraAiEnvField,
): boolean {
  const raw = env?.[field.env];
  if (raw == null || raw.trim() === '')
    return typeof field.default === 'boolean' ? field.default : false;
  const v = raw.trim().toLowerCase();
  if (v === '1' || v === 'true' || v === 'yes' || v === 'on') return true;
  if (v === '0' || v === 'false' || v === 'no' || v === 'off') return false;
  return typeof field.default === 'boolean' ? field.default : false;
}

/** Resolve one text/secret field's effective value from a stored env map (unset → default or ''). */
export function textFieldValueFromEnv(
  env: Record<string, string> | null | undefined,
  field: BeraAiEnvField,
): string {
  const raw = env?.[field.env];
  if (raw != null && raw.trim() !== '') return raw;
  return typeof field.default === 'string' ? field.default : '';
}

/** Parse typed boolean text: true/false, 1/0, on/off, yes/no — anything else → null. */
export function parseBoolText(text: string): boolean | null {
  const v = text.trim().toLowerCase();
  if (['true', '1', 'on', 'yes'].includes(v)) return true;
  if (['false', '0', 'off', 'no'].includes(v)) return false;
  return null;
}

/**
 * Encode env-field choices as env vars for deploy / PUT /deployments/{id}/env.
 * Booleans always go out as "true"/"false"; empty text/secret fields are
 * dropped so the bot's built-in defaults apply.
 */
export function envVarsFromFieldValues(
  values: Record<string, string | boolean>,
  fields?: BeraAiEnvField[],
): Record<string, string> {
  const out: Record<string, string> = {};
  const list = fields ?? [];
  // With a field list, only known fields are encoded (in list order);
  // without one, every boolean is encoded and non-empty text kept.
  const entries = list.length > 0 ? list.map((f) => [f.env, values[f.env]] as const) : Object.entries(values);
  for (const [env, v] of entries) {
    const field = list.find((f) => f.env === env);
    const isBool = field ? field.type === 'boolean' : typeof v === 'boolean';
    if (isBool) {
      const b =
        typeof v === 'boolean'
          ? v
          : typeof field?.default === 'boolean'
            ? field.default
            : false;
      out[env] = b ? 'true' : 'false';
    } else if (typeof v === 'string' && v.trim() !== '') {
      out[env] = v.trim();
    }
  }
  return out;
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

/** One template variable from a bot's requiredVars/optionalVars map ({KEY: "description"}). */
export interface BotVar {
  key: string;
  desc: string;
}

/** Extract labelled {key, desc} pairs from a template var map; malformed entries → []. */
export function varMeta(vars: Record<string, unknown> | null | undefined): BotVar[] {
  if (!vars) return [];
  return Object.entries(vars)
    .filter(([k]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k))
    .map(([key, v]) => ({ key, desc: typeof v === 'string' ? v : '' }));
}

/** True for vars that hold a secret — rendered masked in the deploy form. */
export function isSecretVar(key: string): boolean {
  return /(TOKEN|SECRET|PASSWORD|API_KEY|SESSION_ID|PRIVATE)/.test(key);
}

/** Validate per-field env values: every required key filled, number-like keys digits-only. */
export function validateEnvFields(
  fields: Record<string, string>,
  requiredKeys: string[],
): string[] {
  const errors: string[] = [];
  for (const key of requiredKeys) {
    const v = (fields[key] ?? '').trim();
    if (!v) errors.push(`${key} is required — fill it in before deploying.`);
  }
  for (const [key, raw] of Object.entries(fields)) {
    const v = raw.trim();
    if (!v) continue;
    if (key.includes('NUMBER') && !/^\d{9,15}$/.test(v)) {
      errors.push(`${key} should be digits only with country code, e.g. 254712345678.`);
    }
  }
  return errors;
}

/** Merge per-field values with advanced KEY=value text; advanced wins on conflict, empties dropped. */
export function mergeEnvFields(
  fields: Record<string, string>,
  advanced: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v.trim()) out[k] = v.trim();
  }
  for (const [k, v] of Object.entries(advanced)) {
    if (v.trim()) out[k] = v.trim();
  }
  return out;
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
  /** Called on any 401 from an authenticated call (key revoked/expired). */
  onUnauthorized?: () => void;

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
      // A 401 means the stored key is dead (revoked/expired): the session
      // layer signs out and the gate sends the user back to the login
      // screen. Auth screens use a transient client with no handler, so a
      // wrong password there never triggers a sign-out.
      if (res.status === 401) this.onUnauthorized?.();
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

  // ---- Auth: email/password (v1.1.2) ----
  /**
   * POST /auth/register {email, password, displayName?} (auth.ts).
   * 201 {user, message}. Password must be at least 6 characters (server
   * rule — the error comes back verbatim). No session is created; call
   * loginWithPassword right after to mint the app's API key.
   */
  registerAccount(body: {
    email: string;
    password: string;
    displayName?: string;
  }): Promise<{ user: AuthUser; message: string }> {
    return this.post('/auth/register', body, (raw) => {
      if (!isRecord(raw)) return null;
      const user = parseAuthUser(raw.user);
      if (!user) return null;
      return { user, message: asString(raw.message) ?? 'Account created' };
    });
  }

  /**
   * POST /auth/login-key {email, password} (auth.ts) — the native-app
   * login. Same credential check as web /auth/login (same 400/401
   * messages), but instead of a session cookie it mints a customer API
   * key ("BeraHost app", read + write scopes) and returns the raw key
   * once. Each login mints a fresh key; older ones stay valid until
   * revoked on the dashboard. Needs the platform redeploy that carries
   * the endpoint — an older host answers 404.
   */
  loginWithPassword(body: {
    email: string;
    password: string;
  }): Promise<{ user: AuthUser; apiKey: CreatedApiKey; message: string }> {
    return this.post('/auth/login-key', body, (raw) => {
      if (!isRecord(raw)) return null;
      const user = parseAuthUser(raw.user);
      const apiKey = parseCreatedApiKey(raw.apiKey);
      if (!user || !apiKey) return null;
      return { user, apiKey, message: asString(raw.message) ?? 'Login successful' };
    });
  }

  /**
   * POST /auth/otp/forgot-password {email} (auth.ts). Sends a reset OTP
   * to the WhatsApp number saved on the account. The reply is deliberately
   * ambiguous when no account/phone exists — shown verbatim. 503 when the
   * platform WhatsApp sender is not connected.
   */
  requestPasswordResetOtp(email: string): Promise<{ message: string }> {
    return this.post('/auth/otp/forgot-password', { email }, (raw) =>
      isRecord(raw) && typeof raw.message === 'string'
        ? { message: raw.message }
        : { message: 'If an account with that email exists, an OTP has been sent.' },
    );
  }

  /** POST /auth/otp/reset-password {email, otp, newPassword} (auth.ts). */
  resetPasswordWithOtp(body: {
    email: string;
    otp: string;
    newPassword: string;
  }): Promise<{ message: string }> {
    return this.post('/auth/otp/reset-password', body, (raw) =>
      isRecord(raw) && typeof raw.message === 'string'
        ? { message: raw.message }
        : { message: 'Password reset' },
    );
  }

  /**
   * GET /auth/me (auth.ts) — session or API key with read scope (widened
   * in v1.1.2; was session-only). Used to show who is signed in and to
   * confirm the stored key is still valid.
   */
  getMe(): Promise<AuthUser> {
    return this.get('/auth/me', parseAuthUser);
  }

  /**
   * PUT /auth/profile {displayName?, phone?} (auth.ts) — session or API
   * key with write scope (widened in v1.1.2; was session-only). Avatar
   * changes stay website-only (no image picker in the app).
   */
  updateProfile(body: { displayName?: string | null; phone?: string | null }): Promise<{
    user: AuthUser;
    message: string;
  }> {
    return this.request<{ user: AuthUser; message: string }>(
      '/auth/profile',
      { method: 'PUT', body: JSON.stringify(body) },
      (raw) => {
        if (!isRecord(raw)) return null;
        const user = parseAuthUser(raw.user);
        if (!user) return null;
        return { user, message: asString(raw.message) ?? 'Profile updated' };
      },
    );
  }

  /**
   * POST /auth/change-password {currentPassword, newPassword} (auth.ts) —
   * session or API key with write scope (widened in v1.1.2).
   */
  changePassword(body: { currentPassword: string; newPassword: string }): Promise<{
    message: string;
  }> {
    return this.post('/auth/change-password', body, (raw) =>
      isRecord(raw) && typeof raw.message === 'string'
        ? { message: raw.message }
        : { message: 'Password changed' },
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

  cloneBotDeployment(id: number): Promise<BotDeployment> {
    return this.post(`/deployments/${id}/clone`, undefined, parseBotDeployment);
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

  listPayments(): Promise<PaymentRecord[]> {
    return this.get('/payments/history', (raw) =>
      Array.isArray(raw)
        ? raw.map(parsePayment).filter((p): p is PaymentRecord => p !== null)
        : null,
    );
  }

  /** POST /payments/subscribe {plan, phone} — payments scope (payments.ts:63). */
  subscribePayment(body: { plan: string; phone: string }): Promise<PaymentSubscribeResult> {
    return this.post('/payments/subscribe', body, (raw) =>
      isRecord(raw)
        ? {
            message: asString(raw.message) ?? '',
            transactionId: asNumber(raw.transactionId),
            plan: asString(raw.plan),
            amountKes: asNumber(raw.amountKes),
          }
        : null,
    );
  }

  /** GET /payments/status/{id} — the only honest "did it complete" check. */
  paymentStatus(id: number): Promise<PaymentStatus> {
    return this.get(`/payments/status/${id}`, (raw) =>
      isRecord(raw)
        ? {
            id: asNumber(raw.id) ?? 0,
            status: asString(raw.status) ?? 'unknown',
            package: asString(raw.package),
            amountKes: asNumber(raw.amountKes),
          }
        : null,
    );
  }

  // ---- Bots marketplace (public) ----
  getBot(id: number): Promise<Bot> {
    return this.get(`/bots/${id}`, parseBot);
  }

  // ---- Bot deployment extras (write/read scope) ----
  /** PUT /deployments/{id}/webhook {webhookUrl, events} (deployments.ts:461). */
  updateBotWebhook(
    id: number,
    body: { webhookUrl?: string; events?: string[] | string },
  ): Promise<BotDeployment> {
    return this.request<BotDeployment>(
      `/deployments/${id}/webhook`,
      { method: 'PUT', body: JSON.stringify(body) },
      parseBotDeployment,
    );
  }

  /** POST /deployments/{id}/webhook/test (deployments.ts:547). */
  testBotWebhook(id: number): Promise<{ success: boolean; statusCode: number | null }> {
    return this.post(`/deployments/${id}/webhook/test`, undefined, (raw) =>
      isRecord(raw)
        ? {
            success: raw.success === true,
            statusCode: asNumber(raw.statusCode),
          }
        : null,
    );
  }

  /** POST /deployments/{id}/phone {phone} — digits with country code (deployments.ts:634). */
  setBotPhone(id: number, phone: string): Promise<{ ok: boolean; phone: string | null; restarted: boolean }> {
    return this.post(`/deployments/${id}/phone`, { phone }, (raw) =>
      isRecord(raw)
        ? {
            ok: raw.ok === true,
            phone: asString(raw.phone),
            restarted: raw.restarted === true,
          }
        : null,
    );
  }

  /**
   * GET /deployments/{id}/paircode (deployments.ts) — API-key accessible
   * (read scope) since platform 0e4fa80. The code is NOT generated by
   * BeraHost: the bot logs it when it has no WhatsApp session and the
   * platform surfaces the latest detected one. `{code: null}` means no
   * code has been detected yet — save the phone number and start the bot
   * first, then refresh. The code is cleared when the bot connects, so
   * enter it promptly in WhatsApp (Linked Devices → Link with phone
   * number). No server-side expiry is reported; detectedAt is shown.
   */
  getPairingCode(id: number): Promise<PairingCode | null> {
    return this.get(`/deployments/${id}/paircode`, parsePairingCode);
  }

  /** GET /deployments/{id}/schedule — returns null when no schedule exists (scheduled.ts:21). */
  getRestartSchedule(id: number): Promise<RestartSchedule | null> {
    return this.get(`/deployments/${id}/schedule`, (raw) =>
      raw === null ? null : parseRestartSchedule(raw),
    );
  }

  /** PUT /deployments/{id}/schedule {restartTime HH:MM, timezone, isEnabled, note}. */
  saveRestartSchedule(
    id: number,
    body: { restartTime: string; timezone?: string; isEnabled?: boolean; note?: string },
  ): Promise<{ message: string; nextRestartAt: string | null }> {
    return this.request(
      `/deployments/${id}/schedule`,
      { method: 'PUT', body: JSON.stringify(body) },
      (raw) =>
        isRecord(raw)
          ? {
              message: asString(raw.message) ?? 'Schedule saved',
              nextRestartAt: asString(raw.nextRestartAt),
            }
          : null,
    );
  }

  deleteRestartSchedule(id: number): Promise<{ message: string }> {
    return this.request(`/deployments/${id}/schedule`, { method: 'DELETE' }, (raw) =>
      isRecord(raw) && typeof raw.message === 'string'
        ? { message: raw.message }
        : { message: 'Schedule removed' },
    );
  }

  /** GET /deployments/{id}/logs/search?q&type&since&limit (logsearch.ts:9). */
  searchBotLogs(
    id: number,
    params: { q?: string; type?: string; since?: string; limit?: number } = {},
  ): Promise<LogSearchResult> {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.type) qs.set('type', params.type);
    if (params.since) qs.set('since', params.since);
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.get(`/deployments/${id}/logs/search${suffix}`, parseLogSearchResult);
  }

  /** GET /deployments/{id}/logs/export — plain text (or JSON) fetched as text, never faked. */
  async exportBotLogs(id: number, format: 'txt' | 'json' = 'txt'): Promise<string> {
    let res: Response;
    try {
      res = await this.doFetch(`${this.baseUrl}/deployments/${id}/logs/export?format=${format}`, {
        method: 'GET',
        headers: this.headers(),
      });
    } catch {
      throw new ApiError(0, `Could not reach ${this.baseUrl}. Check the host and your connection.`);
    }
    const text = await res.text();
    if (!res.ok) {
      let msg = `Request failed (${res.status})`;
      try {
        const body = JSON.parse(text) as unknown;
        if (isRecord(body) && typeof body.error === 'string' && body.error) msg = body.error;
      } catch {
        /* keep default */
      }
      throw new ApiError(res.status, msg);
    }
    return text;
  }

  // ---- Web deployments (write scope) ----
  /**
   * PATCH /web-deployments/{id} {branch?, autoDeploy?} (webDeployments.ts:98).
   * Returns the deployment plus automationWarning when the webhook could
   * not be installed (server then leaves autoDeploy off).
   */
  updateWebDeployment(
    id: number,
    body: { branch?: string; autoDeploy?: boolean },
  ): Promise<{ deployment: WebDeployment; automationWarning: string | null }> {
    return this.request(
      `/web-deployments/${id}`,
      { method: 'PATCH', body: JSON.stringify(body) },
      (raw) => {
        const d = parseWebDeployment(raw);
        if (!d) return null;
        return {
          deployment: d,
          automationWarning: isRecord(raw) ? asString(raw.automationWarning) : null,
        };
      },
    );
  }

  /** POST /payments/domain {orderId, phone} — pays the KES 134 domain order (payments.ts:74). */
  payDomain(orderId: number, phone: string): Promise<{ message: string; transactionId: number | null; amountKes: number | null }> {
    return this.post('/payments/domain', { orderId, phone }, (raw) =>
      isRecord(raw)
        ? {
            message: asString(raw.message) ?? '',
            transactionId: asNumber(raw.transactionId),
            amountKes: asNumber(raw.amountKes),
          }
        : null,
    );
  }

  /** POST /web-deployments/{id}/domains {hostname} — payments scope, Gold only (webDeployments.ts:149). */
  createDomain(id: number, hostname: string): Promise<DomainOrder> {
    return this.post(`/web-deployments/${id}/domains`, { hostname }, parseDomainOrder);
  }

  /** POST /web-deployments/domains/{id}/verify — requires the order paid first. */
  verifyDomain(orderId: number): Promise<{ verified: boolean; message: string }> {
    return this.post(`/web-deployments/domains/${orderId}/verify`, undefined, (raw) =>
      isRecord(raw)
        ? {
            verified: raw.verified === true,
            message: asString(raw.message) ?? asString(raw.error) ?? '',
          }
        : null,
    );
  }

  // ---- Agent Bera (read/write scope; no GET /:id exists — detail reads the list) ----
  listAgentBuilds(): Promise<AgentBuild[]> {
    return this.get('/agent-bera/builds', (raw) =>
      Array.isArray(raw)
        ? raw.map(parseAgentBuild).filter((b): b is AgentBuild => b !== null)
        : null,
    );
  }

  /**
   * Real-time stream for one build — GET /agent-bera/builds/:id/stream
   * (SSE; platform work in progress, see API.md + agentStream.ts).
   * The caller MUST close() the returned client when the build leaves
   * the in-flight set or the screen unmounts. Until the platform ships
   * the endpoint the connect answers 404 and the client reports the
   * `fallback` status at once, so screens keep REST polling.
   */
  streamAgentBuild(
    id: number,
    handlers: AgentStreamHandlers,
    options?: AgentStreamOptions,
  ): AgentStreamClient {
    const headers: Record<string, string> = {};
    if (this.apiKey) headers['x-api-key'] = this.apiKey;
    return new AgentStreamClient(
      `${this.baseUrl}/agent-bera/builds/${id}/stream`,
      headers,
      handlers,
      options,
    );
  }

  /**
   * POST /agent-bera/builds {prompt, envVars?, useBuiltinDb?, apiUrl?}
   * (agentBera.ts:93). 202 + build in "planning". Requires an active
   * subscription (402) and connected GitHub (409 GITHUB_NOT_CONNECTED).
   * Note: the route reads `useBuiltinDb`, not `builtinDb`.
   */
  createAgentBuild(body: {
    prompt: string;
    envVars?: Record<string, string>;
    useBuiltinDb?: boolean;
    apiUrl?: string;
  }): Promise<AgentBuild> {
    return this.post('/agent-bera/builds', body, parseAgentBuild);
  }

  /** POST /agent-bera/builds/:id/edit {instruction} (agentBera.ts:141). */
  editAgentBuild(id: number, instruction: string): Promise<AgentBuild> {
    return this.post(`/agent-bera/builds/${id}/edit`, { instruction }, parseAgentBuild);
  }

  /** PATCH /agent-bera/builds/:id/env {envVars} (agentBera.ts:177). */
  updateAgentBuildEnv(id: number, envVars: Record<string, string>): Promise<AgentBuild> {
    return this.request(
      `/agent-bera/builds/${id}/env`,
      { method: 'PATCH', body: JSON.stringify({ envVars }) },
      parseAgentBuild,
    );
  }

  redeployAgentBuild(id: number): Promise<AgentBuild> {
    return this.post(`/agent-bera/builds/${id}/redeploy`, undefined, parseAgentBuild);
  }

  retryAgentBuild(id: number): Promise<AgentBuild> {
    return this.post(`/agent-bera/builds/${id}/retry`, undefined, parseAgentBuild);
  }

  /**
   * POST /agent-bera/builds/:id/confirm (agentBera.ts) — starts the
   * pipeline for a build waiting at "awaiting_confirm". 400 when the
   * build is in any other status; 404 when the host has not been
   * redeployed with the confirm-first platform yet.
   */
  confirmAgentBuild(id: number): Promise<AgentBuild> {
    return this.post(`/agent-bera/builds/${id}/confirm`, undefined, parseAgentBuild);
  }

  /**
   * POST /agent-bera/builds/:id/publish (agentBera.ts) — publishes a
   * build waiting at its local preview ("awaiting_preview") to GitHub
   * and deploys it. 400 when the build is in any other status; 409
   * when the preview already expired; 404 when the host has not been
   * redeployed with the preview platform yet.
   */
  publishAgentBuild(id: number): Promise<AgentBuild> {
    return this.post(`/agent-bera/builds/${id}/publish`, undefined, parseAgentBuild);
  }

  /**
   * POST /agent-bera/builds/:id/cancel (agentBera.ts) — cancels a
   * build awaiting confirmation at once, or asks a running build to
   * stop (reports "cancelling" until it finalises). 400 for a live
   * or already-finished build; 404 when the host predates the route.
   */
  cancelAgentBuild(id: number): Promise<AgentBuild> {
    return this.post(`/agent-bera/builds/${id}/cancel`, undefined, parseAgentBuild);
  }

  // ---- API keys (read/write scope) ----
  listApiKeys(): Promise<ApiKey[]> {
    return this.get('/api-keys', (raw) =>
      Array.isArray(raw)
        ? raw.map(parseApiKey).filter((k): k is ApiKey => k !== null)
        : null,
    );
  }

  /**
   * POST /api-keys {name, scopes, expiresAt?} (apikeys.ts:44). The raw key
   * is returned ONCE in `key`; only its hash is stored server-side.
   * A key cannot be created with broader scopes than the calling key.
   */
  createApiKey(body: { name: string; scopes: string[]; expiresAt?: string | null }): Promise<CreatedApiKey> {
    return this.post('/api-keys', body, parseCreatedApiKey);
  }

  revokeApiKey(id: number): Promise<{ message: string }> {
    return this.request(`/api-keys/${id}`, { method: 'DELETE' }, (raw) =>
      isRecord(raw) && typeof raw.message === 'string'
        ? { message: raw.message }
        : { message: 'API key revoked' },
    );
  }

  // ---- Support (read/write scope) ----
  listSupportTickets(): Promise<SupportTicket[]> {
    return this.get('/support/tickets', (raw) =>
      Array.isArray(raw)
        ? raw.map(parseSupportTicket).filter((t): t is SupportTicket => t !== null)
        : null,
    );
  }

  createSupportTicket(body: { subject: string; message: string; priority?: string }): Promise<SupportTicket> {
    return this.post('/support/tickets', body, parseSupportTicket);
  }

  getSupportTicketMessages(id: number): Promise<{ ticket: SupportTicket; messages: TicketMessage[] }> {
    return this.get(`/support/tickets/${id}/messages`, (raw) => {
      if (!isRecord(raw)) return null;
      const ticket = parseSupportTicket(raw.ticket);
      if (!ticket) return null;
      return {
        ticket,
        messages: Array.isArray(raw.messages)
          ? raw.messages.map(parseTicketMessage).filter((m): m is TicketMessage => m !== null)
          : [],
      };
    });
  }

  postSupportTicketMessage(id: number, message: string): Promise<TicketMessage> {
    return this.post(`/support/tickets/${id}/messages`, { message }, parseTicketMessage);
  }

  // ---- Teams (read/write scope) ----
  listTeams(): Promise<Team[]> {
    return this.get('/teams', (raw) =>
      Array.isArray(raw)
        ? raw.map(parseTeam).filter((t): t is Team => t !== null)
        : null,
    );
  }

  /** POST /teams {name} — inviteCode is returned only at creation (teams.ts:65). */
  createTeam(name: string): Promise<{ id: number; name: string; inviteCode: string | null; message: string }> {
    return this.post('/teams', { name }, (raw) =>
      isRecord(raw)
        ? {
            id: asNumber(raw.id) ?? 0,
            name: asString(raw.name) ?? name,
            inviteCode: asString(raw.inviteCode),
            message: asString(raw.message) ?? '',
          }
        : null,
    );
  }

  joinTeam(inviteCode: string): Promise<{ message: string }> {
    return this.post('/teams/join', { inviteCode }, (raw) =>
      isRecord(raw) && typeof raw.message === 'string'
        ? { message: raw.message }
        : { message: 'Joined team' },
    );
  }

  removeTeamMember(teamId: number, memberId: number): Promise<{ message: string }> {
    return this.request(`/teams/${teamId}/members/${memberId}`, { method: 'DELETE' }, (raw) =>
      isRecord(raw) && typeof raw.message === 'string'
        ? { message: raw.message }
        : { message: 'Member removed' },
    );
  }

  /** POST /teams/:id/regenerate-invite — owner only; returns the new code once. */
  regenerateTeamInvite(teamId: number): Promise<{ inviteCode: string | null; message: string }> {
    return this.post(`/teams/${teamId}/regenerate-invite`, undefined, (raw) =>
      isRecord(raw)
        ? {
            inviteCode: asString(raw.inviteCode),
            message: asString(raw.message) ?? '',
          }
        : null,
    );
  }

  // ---- Referrals ----
  /**
   * GET /referrals/my (referrals.ts:9). API-key accessible (read scope)
   * since platform 0e4fa80 — the route previously used session-only
   * requireAuth even though openapi.yaml marked it key-accessible.
   */
  getMyReferrals(): Promise<ReferralInfo> {
    return this.get('/referrals/my', parseReferralInfo);
  }

  /**
   * POST /referrals/apply {referralCode} — API-key accessible (write
   * scope) since platform 0e4fa80 (same fix as getMyReferrals).
   */
  applyReferral(referralCode: string): Promise<{ message: string }> {
    return this.post('/referrals/apply', { referralCode }, (raw) =>
      isRecord(raw) && typeof raw.message === 'string'
        ? { message: raw.message }
        : { message: 'Referral applied' },
    );
  }

  /**
   * POST /referrals/rewards/:id/claim (referrals.ts) — session or API key
   * with write scope (widened in v1.1.2; was session-only). Claims only
   * the caller's own rewards; 409 "Reward unavailable" / "Would
   * downgrade active plan" come back verbatim.
   */
  claimReferralReward(id: number): Promise<{ plan: string; expiresAt: string | null }> {
    return this.post(`/referrals/rewards/${id}/claim`, undefined, (raw) =>
      isRecord(raw)
        ? { plan: asString(raw.plan) ?? '', expiresAt: asString(raw.expiresAt) }
        : null,
    );
  }

  /**
   * POST /redeem-codes/redeem {code} (referrals.ts) — API-key
   * accessible (write scope) since platform 0e4fa80. Validates AND
   * applies in one call: the grant is transactional and idempotent per
   * user, so a second redeem of the same code answers 409 "Already
   * redeemed". Other 409s: "Code invalid or expired", "Redemption limit
   * reached", "Would downgrade active plan". 429 after 10 attempts in
   * 10 minutes. The code itself is never logged or stored by the app.
   */
  redeemCode(code: string): Promise<RedeemResult> {
    return this.post('/redeem-codes/redeem', { code }, parseRedeemResult);
  }

  // ---- GitHub (read scope; connect/disconnect via personal access token, write scope) ----
  githubStatus(): Promise<GithubStatus> {
    return this.get('/github/status', parseGithubStatus);
  }

  /**
   * POST /github/token {token} (github.ts) — API-key accessible (write
   * scope) since platform 0e4fa80. The token the user pastes is verified
   * against GitHub by the server, stored encrypted there, and never
   * returned. The app does NOT store the token: it is sent once over
   * HTTPS and the field is cleared on success. Use a fine-grained token
   * with repo scope only; revoke it on GitHub any time.
   */
  connectGithubWithToken(token: string): Promise<GithubStatus> {
    return this.post('/github/token', { token }, parseGithubStatus);
  }

  /** POST /github/disconnect (github.ts) — write scope, platform 0e4fa80. */
  disconnectGithub(): Promise<{ message: string }> {
    return this.post('/github/disconnect', undefined, (raw) =>
      isRecord(raw) && typeof raw.message === 'string'
        ? { message: raw.message }
        : { message: 'GitHub disconnected' },
    );
  }

  listGithubRepos(): Promise<GithubRepo[]> {
    return this.get('/github/repos', (raw) =>
      Array.isArray(raw)
        ? raw.map(parseGithubRepo).filter((r): r is GithubRepo => r !== null)
        : null,
    );
  }

  /** GET /github/repos/branches?fullName=owner/repo — returns {branches: string[]}. */
  listGithubBranches(fullName: string): Promise<string[]> {
    return this.get(`/github/repos/branches?fullName=${encodeURIComponent(fullName)}`, (raw) =>
      isRecord(raw) && Array.isArray(raw.branches)
        ? raw.branches.filter((b): b is string => typeof b === 'string')
        : null,
    );
  }

  // ---- Leaderboard (public) ----
  listLeaderboard(): Promise<LeaderboardEntry[]> {
    return this.get('/leaderboard', (raw) =>
      Array.isArray(raw)
        ? raw.map(parseLeaderboardEntry).filter((e): e is LeaderboardEntry => e !== null)
        : null,
    );
  }

  /**
   * GET /leaderboard/my-score (leaderboard.ts) — session or API key with
   * read scope (fixed in v1.1.2; the route previously had no auth
   * middleware at all, so it always answered 401).
   */
  getMyLeaderboardScore(): Promise<MyLeaderboardScore> {
    return this.get('/leaderboard/my-score', parseMyLeaderboardScore);
  }

  // ---- Marketplace (read/write scope) ----
  listMarketplaceSubmissions(): Promise<MarketplaceSubmission[]> {
    return this.get('/marketplace/submissions', (raw) =>
      Array.isArray(raw)
        ? raw.map(parseMarketplaceSubmission).filter((s): s is MarketplaceSubmission => s !== null)
        : null,
    );
  }

  /**
   * POST /marketplace/submit (marketplace.ts:30). platform must be
   * whatsapp | telegram | discord; name/description/repoUrl/platform required.
   */
  submitBot(body: {
    name: string;
    description: string;
    repoUrl: string;
    platform: string;
    sessionGuideUrl?: string;
    sessionPrefix?: string;
    requiredVars?: Record<string, unknown>;
    optionalVars?: Record<string, unknown>;
    startCommand?: string;
  }): Promise<{ id: number; name: string; status: string; message: string }> {
    return this.post('/marketplace/submit', body, (raw) =>
      isRecord(raw)
        ? {
            id: asNumber(raw.id) ?? 0,
            name: asString(raw.name) ?? body.name,
            status: asString(raw.status) ?? 'pending',
            message: asString(raw.message) ?? '',
          }
        : null,
    );
  }
}

/* ── v1.1.0 additions ─────────────────────────────────────────────── */

export interface ApiKey {
  id: number;
  userId: number;
  name: string;
  scopes: string[];
  lastUsed: string | null;
  expiresAt: string | null;
  createdAt: string;
}

/** POST /api-keys response — `key` is the raw secret, shown once only. */
export interface CreatedApiKey {
  id: number;
  key: string;
  name: string;
  scopes: string[];
  expiresAt: string | null;
  createdAt: string;
}

export function parseApiKey(raw: unknown): ApiKey | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  return {
    id,
    userId: asNumber(raw.userId) ?? 0,
    name: asString(raw.name) ?? `Key #${id}`,
    scopes: Array.isArray(raw.scopes)
      ? raw.scopes.filter((s): s is string => typeof s === 'string')
      : [],
    lastUsed: asString(raw.lastUsed),
    expiresAt: asString(raw.expiresAt),
    createdAt: asString(raw.createdAt) ?? '',
  };
}

export function parseCreatedApiKey(raw: unknown): CreatedApiKey | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  const key = asString(raw.key);
  if (id === null || key === null) return null;
  return {
    id,
    key,
    name: asString(raw.name) ?? `Key #${id}`,
    scopes: Array.isArray(raw.scopes)
      ? raw.scopes.filter((s): s is string => typeof s === 'string')
      : [],
    expiresAt: asString(raw.expiresAt),
    createdAt: asString(raw.createdAt) ?? '',
  };
}

export interface SupportTicket {
  id: number;
  userId: number;
  subject: string;
  status: string;
  priority: string;
  adminReply: string | null;
  createdAt: string;
  closedAt: string | null;
}

export interface TicketMessage {
  id: number;
  ticketId: number;
  userId: number;
  message: string;
  isAdmin: boolean;
  createdAt: string;
}

export function parseSupportTicket(raw: unknown): SupportTicket | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  return {
    id,
    userId: asNumber(raw.userId) ?? 0,
    subject: asString(raw.subject) ?? `Ticket #${id}`,
    status: asString(raw.status) ?? 'unknown',
    priority: asString(raw.priority) ?? 'medium',
    adminReply: asString(raw.adminReply),
    createdAt: asString(raw.createdAt) ?? '',
    closedAt: asString(raw.closedAt),
  };
}

export function parseTicketMessage(raw: unknown): TicketMessage | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  return {
    id,
    ticketId: asNumber(raw.ticketId) ?? 0,
    userId: asNumber(raw.userId) ?? 0,
    message: asString(raw.message) ?? '',
    isAdmin: raw.isAdmin === true,
    createdAt: asString(raw.createdAt) ?? '',
  };
}

export interface TeamMember {
  id: number;
  userId: number;
  email: string | null;
  role: string;
  canDeploy: boolean;
  canViewLogs: boolean;
  canManageBilling: boolean;
  joinedAt: string;
}

export interface Team {
  id: number;
  name: string;
  ownerId: number;
  /** Only returned to the owner on a session (non-API-key) request; undefined for API keys. */
  inviteCode?: string;
  isOwner: boolean;
  members: TeamMember[];
  createdAt: string;
}

export function parseTeam(raw: unknown): Team | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  return {
    id,
    name: asString(raw.name) ?? `Team #${id}`,
    ownerId: asNumber(raw.ownerId) ?? 0,
    inviteCode: asString(raw.inviteCode) ?? undefined,
    isOwner: raw.isOwner === true,
    members: Array.isArray(raw.members)
      ? raw.members
          .filter(isRecord)
          .map((m) => ({
            id: asNumber(m.id) ?? 0,
            userId: asNumber(m.userId) ?? 0,
            email: asString(m.email),
            role: asString(m.role) ?? 'member',
            canDeploy: m.canDeploy === true,
            canViewLogs: m.canViewLogs === true,
            canManageBilling: m.canManageBilling === true,
            joinedAt: asString(m.joinedAt) ?? '',
          }))
          .filter((m) => m.id !== 0)
      : [],
    createdAt: asString(raw.createdAt) ?? '',
  };
}

export interface ReferralReward {
  id: number;
  plan: string;
  durationDays: number;
  status: string;
  createdAt: string;
  claimedAt: string | null;
  expiresAt: string | null;
}

export interface ReferralInfo {
  referralCode: string | null;
  totalReferrals: number;
  qualifiedReferrals: number;
  referrals: { id: number; createdAt: string; qualifiedAt: string | null }[];
  program: {
    enabled: boolean;
    referralsRequired: number;
    rewardPlan: string;
    rewardDurationDays: number;
  } | null;
  progressTowardReward: number;
  rewards: ReferralReward[];
}

export function parseReferralInfo(raw: unknown): ReferralInfo | null {
  if (!isRecord(raw)) return null;
  const program = isRecord(raw.program)
    ? {
        enabled: raw.program.enabled === true,
        referralsRequired: asNumber(raw.program.referralsRequired) ?? 0,
        rewardPlan: asString(raw.program.rewardPlan) ?? '',
        rewardDurationDays: asNumber(raw.program.rewardDurationDays) ?? 0,
      }
    : null;
  return {
    referralCode: asString(raw.referralCode),
    totalReferrals: asNumber(raw.totalReferrals) ?? 0,
    qualifiedReferrals: asNumber(raw.qualifiedReferrals) ?? 0,
    referrals: Array.isArray(raw.referrals)
      ? raw.referrals.filter(isRecord).map((r) => ({
          id: asNumber(r.id) ?? 0,
          createdAt: asString(r.createdAt) ?? '',
          qualifiedAt: asString(r.qualifiedAt),
        }))
      : [],
    program,
    progressTowardReward: asNumber(raw.progressTowardReward) ?? 0,
    rewards: Array.isArray(raw.rewards)
      ? raw.rewards
          .filter(isRecord)
          .map((r) => ({
            id: asNumber(r.id) ?? 0,
            plan: asString(r.plan) ?? '',
            durationDays: asNumber(r.durationDays) ?? 0,
            status: asString(r.status) ?? 'unknown',
            createdAt: asString(r.createdAt) ?? '',
            claimedAt: asString(r.claimedAt),
            expiresAt: asString(r.expiresAt),
          }))
          .filter((r) => r.id !== 0)
      : [],
  };
}

export interface PaymentRecord {
  id: number;
  payheroTxnId: string | null;
  phone: string;
  amountKes: number;
  package: string;
  status: string;
  createdAt: string;
}

export interface PaymentSubscribeResult {
  message: string;
  transactionId: number | null;
  plan: string | null;
  amountKes: number | null;
}

export interface PaymentStatus {
  id: number;
  status: string;
  package: string | null;
  amountKes: number | null;
}

export function parsePayment(raw: unknown): PaymentRecord | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  return {
    id,
    payheroTxnId: asString(raw.payheroTxnId),
    phone: asString(raw.phone) ?? '',
    amountKes: asNumber(raw.amountKes) ?? 0,
    package: asString(raw.package) ?? '',
    status: asString(raw.status) ?? 'unknown',
    createdAt: asString(raw.createdAt) ?? '',
  };
}

export interface GithubStatus {
  connected: boolean;
  method: string | null;
  login: string | null;
  avatarUrl: string | null;
  userId: string | null;
}

/** Latest pairing code detected in a bot deployment's logs, or none yet. */
export interface PairingCode {
  code: string | null;
  phone: string | null;
  detectedAt: string | null;
}

export function parsePairingCode(raw: unknown): PairingCode | null {
  if (!isRecord(raw)) return null;
  return {
    code: asString(raw.code),
    phone: asString(raw.phone),
    detectedAt: asString(raw.detectedAt),
  };
}

/** Result of POST /redeem-codes/redeem. */
export interface RedeemResult {
  message: string | null;
  plan: string | null;
  expiresAt: string | null;
}

export function parseRedeemResult(raw: unknown): RedeemResult | null {
  if (!isRecord(raw)) return null;
  return {
    message: asString(raw.message),
    plan: asString(raw.plan),
    expiresAt: asString(raw.expiresAt),
  };
}

export interface GithubRepo {
  id: number;
  fullName: string;
  name: string;
  ownerLogin: string;
  private: boolean;
  htmlUrl: string;
  defaultBranch: string;
  description: string | null;
  updatedAt: string | null;
}

export function parseGithubStatus(raw: unknown): GithubStatus | null {
  if (!isRecord(raw)) return null;
  return {
    connected: raw.connected === true,
    method: asString(raw.method),
    login: asString(raw.login),
    avatarUrl: asString(raw.avatarUrl),
    userId: raw.userId === null || raw.userId === undefined ? null : String(raw.userId),
  };
}

export function parseGithubRepo(raw: unknown): GithubRepo | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  return {
    id,
    fullName: asString(raw.fullName) ?? '',
    name: asString(raw.name) ?? `Repo #${id}`,
    ownerLogin: asString(raw.ownerLogin) ?? '',
    private: raw.private === true,
    htmlUrl: asString(raw.htmlUrl) ?? '',
    defaultBranch: asString(raw.defaultBranch) ?? 'main',
    description: asString(raw.description),
    updatedAt: asString(raw.updatedAt),
  };
}

export interface LeaderboardEntry {
  userId: number;
  displayName: string;
  totalBots: number;
  restartCount: number;
  healthScore: number;
}

export function parseLeaderboardEntry(raw: unknown): LeaderboardEntry | null {
  if (!isRecord(raw)) return null;
  const userId = asNumber(raw.userId);
  if (userId === null) return null;
  return {
    userId,
    displayName: asString(raw.displayName) ?? `user${userId}`,
    totalBots: asNumber(raw.totalBots) ?? 0,
    restartCount: asNumber(raw.restartCount) ?? 0,
    healthScore: asNumber(raw.healthScore) ?? 0,
  };
}

export interface MyLeaderboardScore {
  totalDeployments: number;
  runningBots: number;
  totalRestarts: number;
  healthScore: number;
}

export function parseMyLeaderboardScore(raw: unknown): MyLeaderboardScore | null {
  if (!isRecord(raw)) return null;
  return {
    totalDeployments: asNumber(raw.totalDeployments) ?? 0,
    runningBots: asNumber(raw.runningBots) ?? 0,
    totalRestarts: asNumber(raw.totalRestarts) ?? 0,
    healthScore: asNumber(raw.healthScore) ?? 0,
  };
}

/** Signed-in user — auth.ts serializeUser(). */
export interface AuthUser {
  id: number;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  phone: string | null;
  isVerified: boolean;
  isBanned: boolean;
  isAdmin: boolean;
  referralCode: string | null;
  subscriptionPlan: string;
  subscriptionExpiresAt: string | null;
  githubConnected: boolean;
  githubLogin: string | null;
  googleConnected: boolean;
  createdAt: string;
}

export function parseAuthUser(raw: unknown): AuthUser | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  const email = asString(raw.email);
  if (id === null || email === null) return null;
  return {
    id,
    email,
    displayName: asString(raw.displayName),
    avatarUrl: asString(raw.avatarUrl),
    phone: asString(raw.phone),
    isVerified: raw.isVerified === true,
    isBanned: raw.isBanned === true,
    isAdmin: raw.isAdmin === true,
    referralCode: asString(raw.referralCode),
    subscriptionPlan: asString(raw.subscriptionPlan) ?? 'free',
    subscriptionExpiresAt: asString(raw.subscriptionExpiresAt),
    githubConnected: raw.githubConnected === true,
    githubLogin: asString(raw.githubLogin),
    googleConnected: raw.googleConnected === true,
    createdAt: asString(raw.createdAt) ?? '',
  };
}

export interface MarketplaceSubmission {
  id: number;
  name: string;
  description: string;
  repoUrl: string;
  platform: string;
  status: string;
  adminNote: string | null;
  createdAt: string;
}

export function parseMarketplaceSubmission(raw: unknown): MarketplaceSubmission | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  return {
    id,
    name: asString(raw.name) ?? `Submission #${id}`,
    description: asString(raw.description) ?? '',
    repoUrl: asString(raw.repoUrl) ?? '',
    platform: asString(raw.platform) ?? '',
    status: asString(raw.status) ?? 'unknown',
    adminNote: asString(raw.adminNote),
    createdAt: asString(raw.createdAt) ?? '',
  };
}

export interface RestartSchedule {
  id: number;
  deploymentId: number;
  restartTime: string;
  timezone: string;
  isEnabled: boolean;
  lastRestartAt: string | null;
  nextRestartAt: string | null;
  note: string | null;
}

export function parseRestartSchedule(raw: unknown): RestartSchedule | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  return {
    id,
    deploymentId: asNumber(raw.deploymentId) ?? 0,
    restartTime: asString(raw.restartTime) ?? '',
    timezone: asString(raw.timezone) ?? 'Africa/Nairobi',
    isEnabled: raw.isEnabled !== false,
    lastRestartAt: asString(raw.lastRestartAt),
    nextRestartAt: asString(raw.nextRestartAt),
    note: asString(raw.note),
  };
}

export interface LogSearchResult {
  query: string;
  total: number;
  logs: BotLog[];
}

export function parseLogSearchResult(raw: unknown): LogSearchResult | null {
  if (!isRecord(raw)) return null;
  return {
    query: asString(raw.query) ?? '',
    total: asNumber(raw.total) ?? 0,
    logs: Array.isArray(raw.logs)
      ? raw.logs.map(parseBotLog).filter((l): l is BotLog => l !== null)
      : [],
  };
}

export interface DomainOrder {
  id: number;
  hostname: string;
  amountKes: number;
  adminFree: boolean;
  verificationToken: string | null;
  message: string;
}

export function parseDomainOrder(raw: unknown): DomainOrder | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  return {
    id,
    hostname: asString(raw.hostname) ?? '',
    amountKes: asNumber(raw.amountKes) ?? 0,
    adminFree: raw.adminFree === true,
    verificationToken: asString(raw.verificationToken),
    message: asString(raw.message) ?? '',
  };
}

/** Endpoint test report — agentTest.ts TestReport. */
export interface AgentTestReport {
  ok: boolean;
  results: { name: string; ok: boolean; detail: string; status: number | null }[];
  testedAt: string | null;
}

export function parseAgentTestReport(raw: unknown): AgentTestReport | null {
  if (!isRecord(raw) || !Array.isArray(raw.results)) return null;
  return {
    ok: raw.ok === true,
    results: raw.results.filter(isRecord).map((r) => ({
      name: asString(r.name) ?? 'check',
      ok: r.ok === true,
      detail: asString(r.detail) ?? '',
      status: asNumber(r.status),
    })),
    testedAt: asString(raw.testedAt),
  };
}

/**
 * Agent Bera build — agentBera.ts serialize(): env VALUES never returned, only keys.
 *
 * Activity evidence (v1.1.4): the platform executor records NO shell
 * commands — the only activity record the server keeps today is the
 * timestamped `buildLog` prose (one line per real step: "Plan: …",
 * "Generated N files: …", "Endpoint tests: X/Y checks passed",
 * "Published to github.com/…", "Live check passed at …"). The separate
 * platform executor work (real commands + files-touched API) is still
 * being built, so `commands` / `filesTouched` / `activity` are parsed
 * defensively when the server starts returning them and stay null until
 * then. The UI must render "not recorded by server" for a null field —
 * never a staged count.
 */
export interface AgentCommand {
  command: string;
  /** Process exit code; null when the server did not record one. */
  exitCode: number | null;
}

export interface AgentActivityItem {
  kind: string;
  text: string;
  at: string | null;
}

export interface AgentBuild {
  id: number;
  prompt: string;
  name: string;
  status: string;
  error: string | null;
  plan: string | null;
  envVarKeys: string[];
  testResults: AgentTestReport | null;
  liveCheck: {
    url?: string | null;
    ok?: boolean;
    status?: number | null;
    checks?: { name: string; ok: boolean; detail: string }[];
  } | null;
  buildLog: string | null;
  /** Real shell commands the agent ran, with exit codes — null: not recorded by server. */
  commands: AgentCommand[] | null;
  /** Files the agent touched — null: not recorded by server. */
  filesTouched: string[] | null;
  /** Structured activity events — null: not recorded by server. */
  activity: AgentActivityItem[] | null;
  parentId: number | null;
  builtinDb: boolean;
  apiUrl: string | null;
  repoUrl: string | null;
  repoFullName: string | null;
  webDeploymentId: number | null;
  deploymentStatus: string | null;
  publicUrl: string | null;
  /** Local preview URL (API proxy path) — set only while status is awaiting_preview. */
  previewUrl: string | null;
  /** When the local preview server stops if nobody publishes or cancels first. */
  previewExpiresAt: string | null;
  createdAt: string;
  updatedAt: string | null;
}

/** Tolerant command parsing: strings, or objects with command/cmd + exitCode/exit_code/code. */
export function parseAgentCommands(raw: unknown): AgentCommand[] | null {
  if (!Array.isArray(raw)) return null;
  const out: AgentCommand[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      out.push({ command: item, exitCode: null });
    } else if (isRecord(item)) {
      const command = asString(item.command) ?? asString(item.cmd);
      if (!command) continue;
      const exitCode = asNumber(item.exitCode) ?? asNumber(item.exit_code) ?? asNumber(item.code);
      out.push({ command, exitCode });
    }
  }
  return out;
}

/** Tolerant file-list parsing: strings, or objects with path/file/name. */
export function parseAgentFiles(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      out.push(item);
    } else if (isRecord(item)) {
      const path = asString(item.path) ?? asString(item.file) ?? asString(item.name);
      if (path) out.push(path);
    }
  }
  return out;
}

/** Tolerant activity-event parsing: objects with kind/type + text/message/summary + at/time. */
export function parseAgentActivity(raw: unknown): AgentActivityItem[] | null {
  if (!Array.isArray(raw)) return null;
  const out: AgentActivityItem[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const text = asString(item.text) ?? asString(item.message) ?? asString(item.summary);
    if (!text) continue;
    out.push({
      kind: asString(item.kind) ?? asString(item.type) ?? 'activity',
      text,
      at: asString(item.at) ?? asString(item.time) ?? asString(item.createdAt),
    });
  }
  return out;
}

export const AGENT_BUILD_IN_FLIGHT = [
  'planning',
  'generating',
  'testing',
  'publishing',
  'deploying',
  'verifying',
] as const;

export function parseAgentBuild(raw: unknown): AgentBuild | null {
  if (!isRecord(raw)) return null;
  const id = asNumber(raw.id);
  if (id === null) return null;
  const liveCheck = isRecord(raw.liveCheck)
    ? {
        url: asString(raw.liveCheck.url),
        ok: typeof raw.liveCheck.ok === 'boolean' ? raw.liveCheck.ok : undefined,
        status: asNumber(raw.liveCheck.status),
        checks: Array.isArray(raw.liveCheck.checks)
          ? raw.liveCheck.checks.filter(isRecord).map((c) => ({
              name: asString(c.name) ?? 'check',
              ok: c.ok === true,
              detail: asString(c.detail) ?? '',
            }))
          : undefined,
      }
    : null;
  return {
    id,
    prompt: asString(raw.prompt) ?? '',
    name: asString(raw.name) ?? `Build #${id}`,
    status: asString(raw.status) ?? 'unknown',
    error: asString(raw.error),
    plan: asString(raw.plan),
    envVarKeys: Array.isArray(raw.envVarKeys)
      ? raw.envVarKeys.filter((k): k is string => typeof k === 'string')
      : [],
    testResults: parseAgentTestReport(raw.testResults),
    liveCheck,
    buildLog: asString(raw.buildLog),
    commands: parseAgentCommands(raw.commands),
    filesTouched:
      parseAgentFiles(raw.filesTouched) ?? parseAgentFiles(raw.files) ?? parseAgentFiles(raw.touchedFiles),
    activity: parseAgentActivity(raw.activity),
    parentId: asNumber(raw.parentId),
    builtinDb: raw.builtinDb === true,
    apiUrl: asString(raw.apiUrl),
    repoUrl: asString(raw.repoUrl),
    repoFullName: asString(raw.repoFullName),
    webDeploymentId: asNumber(raw.webDeploymentId),
    deploymentStatus: asString(raw.deploymentStatus),
    publicUrl: asString(raw.publicUrl),
    previewUrl: asString(raw.previewUrl),
    previewExpiresAt: asString(raw.previewExpiresAt),
    createdAt: asString(raw.createdAt) ?? '',
    updatedAt: asString(raw.updatedAt),
  };
}

/** Web-dashboard greeting (dashboard.tsx greeting()). */
export function greetingForHour(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** "5m ago", "2h ago", "3d ago" — relative time for recent deployments. */
export function relativeTime(iso: string | null | undefined, nowMs = Date.now()): string {
  if (!iso) return 'unknown time';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'unknown time';
  const diff = Math.max(0, nowMs - t);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(t).toLocaleDateString();
}
