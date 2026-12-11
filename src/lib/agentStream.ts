/**
 * Agent Bera real-time stream client (v1.1.4).
 *
 * The platform is adding SSE streaming per build/task (see API.md):
 *   GET /agent-bera/builds/:id/stream
 *   events: plan, command started/finished with exit code, file
 *   read/written, test/build results, error, publish, live URL,
 *   plus heartbeats.
 *
 * Transport: XMLHttpRequest, not fetch/EventSource — native
 * EventSource cannot send the `x-api-key` header, and React Native's
 * fetch has no streaming body. XHR delivers incremental `responseText`
 * on both native and web, so one transport covers both. The SSE
 * framing is parsed incrementally (feedSse), so partial chunks split
 * mid-event are reassembled correctly.
 *
 * Resume: the last seen event id is sent back as a `Last-Event-ID`
 * header AND a `?lastEventId=` query parameter on reconnect.
 * Heartbeat: any bytes received (including `: comment` pings and
 * `event: heartbeat`) reset the stale timer; silence longer than
 * heartbeatTimeoutMs is treated as a dropped stream and reconnects.
 * Fallback: a 404/405/501 means the endpoint does not exist on this
 * host yet, so the client gives up immediately and the screens fall
 * back to REST polling (GET /agent-bera/builds every 5s). Other drops
 * retry with exponential backoff up to maxAttempts, then fall back.
 *
 * NOTE (2026-12-11): the platform SSE endpoint is NOT live yet — the
 * latest platform commit has no stream route. This client is wired
 * into the screens, but until the platform ships it every connect
 * answers 404 and the app stays on REST polling. That is the designed
 * behaviour, not a bug: the screens show "Refreshing every 5s" while
 * the stream is unavailable.
 */

export type AgentStreamEventType =
  | 'plan'
  | 'command'
  | 'file'
  | 'test'
  | 'build'
  | 'error'
  | 'preview'
  | 'publish'
  | 'live'
  | 'heartbeat'
  | 'done'
  | 'unknown';

export interface AgentStreamEvent {
  /** Server event id, when the server sent one. */
  id: string | null;
  type: AgentStreamEventType;
  /** Parsed JSON data when the data frame was JSON, else { text }. */
  data: Record<string, unknown>;
}

export type AgentStreamStatus = 'connecting' | 'live' | 'reconnecting' | 'fallback' | 'closed';

export interface AgentStreamHandlers {
  onEvent(event: AgentStreamEvent): void;
  onStatus(status: AgentStreamStatus, detail?: string): void;
}

/** Minimal XHR surface the client needs — injectable for tests. */
export interface StreamXhr {
  open(method: string, url: string): void;
  setRequestHeader(name: string, value: string): void;
  send(body?: unknown): void;
  abort(): void;
  onreadystatechange: (() => void) | null;
  onprogress: (() => void) | null;
  onerror: (() => void) | null;
  onload: (() => void) | null;
  readonly readyState: number;
  readonly status: number;
  readonly responseText: string;
}

export interface AgentStreamOptions {
  /** Event id to resume from on the first connect. */
  lastEventId?: string | null;
  /** First reconnect delay; doubles each attempt. Default 1000ms. */
  baseDelayMs?: number;
  /** Reconnect delay cap. Default 30000ms. */
  maxDelayMs?: number;
  /** Reconnect attempts before falling back to REST. Default 5. */
  maxAttempts?: number;
  /** Silence (no bytes at all) before the stream counts as dropped. Default 45000ms. */
  heartbeatTimeoutMs?: number;
  /** XHR factory; defaults to the platform XMLHttpRequest. */
  xhrFactory?: () => StreamXhr;
}

const KNOWN_TYPES: Record<string, AgentStreamEventType> = {
  plan: 'plan',
  command: 'command',
  'command-started': 'command',
  'command-finished': 'command',
  'command_started': 'command',
  'command_finished': 'command',
  file: 'file',
  'file-read': 'file',
  'file-written': 'file',
  'file_read': 'file',
  'file_written': 'file',
  test: 'test',
  'test-result': 'test',
  'test_result': 'test',
  build: 'build',
  'build-result': 'build',
  'build_result': 'build',
  error: 'error',
  preview: 'preview',
  publish: 'publish',
  live: 'live',
  'live-url': 'live',
  'live_url': 'live',
  heartbeat: 'heartbeat',
  ping: 'heartbeat',
  done: 'done',
};

function normalizeType(raw: string | undefined, data: Record<string, unknown>): AgentStreamEventType {
  if (raw) {
    const hit = KNOWN_TYPES[raw.trim().toLowerCase()];
    if (hit) return hit;
  }
  if (typeof data.type === 'string') {
    const hit = KNOWN_TYPES[data.type.trim().toLowerCase()];
    if (hit) return hit;
  }
  return 'unknown';
}

/** Incremental SSE parser state. */
export interface SseParser {
  /** Unparsed tail (a partial event). */
  buffer: string;
  lastEventId: string | null;
  /** Server-suggested reconnect delay from a `retry:` field. */
  retryMs: number | null;
}

export function createSseParser(): SseParser {
  return { buffer: '', lastEventId: null, retryMs: null };
}

/**
 * Feed a chunk of the SSE byte stream. Returns the complete events in
 * it; the parser keeps any partial event for the next chunk. Comments
 * (`: …`) and blank keep-alives produce no event but still prove the
 * stream is alive (the client resets its stale timer on any chunk).
 */
export function feedSse(parser: SseParser, chunk: string): AgentStreamEvent[] {
  if (!chunk) return [];
  parser.buffer += chunk.replace(/\r\n/g, '\n');
  const events: AgentStreamEvent[] = [];
  let idx: number;
  while ((idx = parser.buffer.indexOf('\n\n')) !== -1) {
    const block = parser.buffer.slice(0, idx);
    parser.buffer = parser.buffer.slice(idx + 2);
    const event = parseSseBlock(parser, block);
    if (event) events.push(event);
  }
  return events;
}

function parseSseBlock(parser: SseParser, block: string): AgentStreamEvent | null {
  let eventName: string | undefined;
  const dataLines: string[] = [];
  let sawData = false;
  for (const line of block.split('\n')) {
    if (line.startsWith(':')) continue; // comment / heartbeat ping
    if (line.startsWith('id:')) {
      const id = line.slice(3).trim();
      if (id) parser.lastEventId = id;
      continue;
    }
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
      continue;
    }
    if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).replace(/^ /, ''));
      sawData = true;
      continue;
    }
    if (line.startsWith('retry:')) {
      const ms = Number(line.slice(6).trim());
      if (Number.isFinite(ms) && ms > 0) parser.retryMs = ms;
      continue;
    }
  }
  if (!sawData && !eventName) return null;
  const raw = dataLines.join('\n');
  let data: Record<string, unknown> = {};
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      data =
        typeof parsed === 'object' && parsed !== null
          ? (parsed as Record<string, unknown>)
          : { value: parsed };
    } catch {
      data = { text: raw };
    }
  }
  return { id: parser.lastEventId, type: normalizeType(eventName, data), data };
}

/** HTTP statuses that mean "this host has no stream endpoint" — fall back at once. */
export const STREAM_NOT_IMPLEMENTED = [404, 405, 501] as const;

export class AgentStreamClient {
  private readonly url: string;
  private readonly headers: Record<string, string>;
  private readonly handlers: AgentStreamHandlers;
  private readonly opts: Required<
    Pick<AgentStreamOptions, 'baseDelayMs' | 'maxDelayMs' | 'maxAttempts' | 'heartbeatTimeoutMs'>
  > &
    Pick<AgentStreamOptions, 'xhrFactory'>;
  private readonly parser = createSseParser();
  private xhr: StreamXhr | null = null;
  private seenLength = 0;
  private attempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private staleTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private statusValue: AgentStreamStatus = 'connecting';

  constructor(url: string, headers: Record<string, string>, handlers: AgentStreamHandlers, options: AgentStreamOptions = {}) {
    this.url = url;
    this.headers = headers;
    this.handlers = handlers;
    this.opts = {
      baseDelayMs: options.baseDelayMs ?? 1000,
      maxDelayMs: options.maxDelayMs ?? 30000,
      maxAttempts: options.maxAttempts ?? 5,
      heartbeatTimeoutMs: options.heartbeatTimeoutMs ?? 45000,
      xhrFactory: options.xhrFactory,
    };
    if (options.lastEventId) this.parser.lastEventId = options.lastEventId;
  }

  get status(): AgentStreamStatus {
    return this.statusValue;
  }

  get lastEventId(): string | null {
    return this.parser.lastEventId;
  }

  start(): void {
    if (this.closed) return;
    this.setStatus('connecting');
    this.connect();
  }

  close(): void {
    this.closed = true;
    this.clearTimers();
    try {
      this.xhr?.abort();
    } catch {
      // Aborting a dead request is fine.
    }
    this.xhr = null;
    this.setStatus('closed');
  }

  private setStatus(status: AgentStreamStatus, detail?: string): void {
    this.statusValue = status;
    this.handlers.onStatus(status, detail);
  }

  private connect(): void {
    if (this.closed) return;
    const xhr: StreamXhr = this.opts.xhrFactory
      ? this.opts.xhrFactory()
      : (new XMLHttpRequest() as unknown as StreamXhr);
    this.xhr = xhr;
    this.seenLength = 0;
    let url = this.url;
    if (this.parser.lastEventId) {
      const sep = url.includes('?') ? '&' : '?';
      url = `${url}${sep}lastEventId=${encodeURIComponent(this.parser.lastEventId)}`;
    }
    xhr.open('GET', url);
    xhr.setRequestHeader('Accept', 'text/event-stream');
    xhr.setRequestHeader('Cache-Control', 'no-cache');
    if (this.parser.lastEventId) xhr.setRequestHeader('Last-Event-ID', this.parser.lastEventId);
    for (const [k, v] of Object.entries(this.headers)) xhr.setRequestHeader(k, v);
    xhr.onprogress = () => this.onProgress();
    xhr.onreadystatechange = () => this.onReadyStateChange();
    xhr.onerror = () => this.onDrop('network error');
    xhr.onload = () => this.onReadyStateChange();
    this.armStaleTimer();
    try {
      xhr.send();
    } catch {
      this.onDrop('send failed');
    }
  }

  private onProgress(): void {
    this.noteBytes();
    this.pump();
  }

  private onReadyStateChange(): void {
    const xhr = this.xhr;
    if (!xhr || this.closed) return;
    if (xhr.readyState === 3) {
      // Streaming: headers arrived, body still growing.
      if (xhr.status === 200) {
        this.attempts = 0;
        if (this.statusValue !== 'live') this.setStatus('live');
        this.noteBytes();
        this.pump();
      }
      return;
    }
    if (xhr.readyState === 4) {
      // Stream ended. A 200 that simply ends is a drop like any other;
      // a 404/405/501 means the endpoint does not exist on this host.
      this.pump();
      if ((STREAM_NOT_IMPLEMENTED as readonly number[]).includes(xhr.status)) {
        this.fallBack(`stream endpoint not available (HTTP ${xhr.status})`);
        return;
      }
      if (xhr.status === 401) {
        this.fallBack('unauthorized (HTTP 401)');
        return;
      }
      if (xhr.status === 200) {
        this.onDrop('stream ended');
        return;
      }
      this.onDrop(`HTTP ${xhr.status}`);
    }
  }

  /** Feed newly arrived responseText through the SSE parser. */
  private pump(): void {
    const xhr = this.xhr;
    if (!xhr) return;
    const text = xhr.responseText ?? '';
    if (text.length <= this.seenLength) return;
    const chunk = text.slice(this.seenLength);
    this.seenLength = text.length;
    const events = feedSse(this.parser, chunk);
    for (const e of events) this.handlers.onEvent(e);
  }

  /** Any bytes (including heartbeat comments) prove the stream alive. */
  private noteBytes(): void {
    this.armStaleTimer();
  }

  private armStaleTimer(): void {
    if (this.staleTimer) clearTimeout(this.staleTimer);
    this.staleTimer = setTimeout(() => {
      if (!this.closed) this.onDrop('no data (heartbeat timeout)');
    }, this.opts.heartbeatTimeoutMs);
  }

  private clearTimers(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.staleTimer) clearTimeout(this.staleTimer);
    this.reconnectTimer = null;
    this.staleTimer = null;
  }

  private onDrop(reason: string): void {
    if (this.closed) return;
    try {
      this.xhr?.abort();
    } catch {
      // Already dead.
    }
    this.xhr = null;
    if (this.staleTimer) clearTimeout(this.staleTimer);
    this.attempts += 1;
    if (this.attempts > this.opts.maxAttempts) {
      this.fallBack(`reconnects exhausted (${reason})`);
      return;
    }
    const base = this.parser.retryMs ?? this.opts.baseDelayMs;
    const delay = Math.min(base * 2 ** (this.attempts - 1), this.opts.maxDelayMs);
    this.setStatus('reconnecting', `${reason} — retry ${this.attempts}/${this.opts.maxAttempts} in ${Math.round(delay / 1000)}s`);
    this.reconnectTimer = setTimeout(() => {
      if (!this.closed) {
        this.setStatus('connecting');
        this.connect();
      }
    }, delay);
  }

  private fallBack(reason: string): void {
    this.clearTimers();
    try {
      this.xhr?.abort();
    } catch {
      // Already dead.
    }
    this.xhr = null;
    this.setStatus('fallback', reason);
  }
}
