import { describe, expect, it } from 'vitest';
import { applyStreamEvent } from '../src/lib/agentChat';
import { BeraHostClient, parseAgentBuild } from '../src/lib/api';
import {
  AgentStreamClient,
  createSseParser,
  feedSse,
  type AgentStreamEvent,
  type StreamXhr,
} from '../src/lib/agentStream';

function fakeBuild(overrides: Record<string, unknown> = {}) {
  return parseAgentBuild({
    id: 1,
    prompt: 'A bakery landing page',
    name: 'Bakery',
    status: 'planning',
    error: null,
    plan: null,
    envVarKeys: [],
    testResults: null,
    liveCheck: null,
    buildLog: null,
    parentId: null,
    builtinDb: false,
    apiUrl: null,
    repoUrl: null,
    repoFullName: null,
    webDeploymentId: null,
    deploymentStatus: null,
    publicUrl: null,
    createdAt: '2026-12-11T00:00:00.000Z',
    updatedAt: null,
    ...overrides,
  })!;
}

function evt(type: AgentStreamEvent['type'], data: Record<string, unknown> = {}): AgentStreamEvent {
  return { id: null, type, data };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class FakeXhr implements StreamXhr {
  method = '';
  url = '';
  headers: Record<string, string> = {};
  readyState = 0;
  status = 0;
  responseText = '';
  onreadystatechange: (() => void) | null = null;
  onprogress: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onload: (() => void) | null = null;
  sent = false;
  aborted = false;
  open(method: string, url: string): void {
    this.method = method;
    this.url = url;
    this.readyState = 1;
  }
  setRequestHeader(name: string, value: string): void {
    this.headers[name] = value;
  }
  send(): void {
    this.sent = true;
  }
  abort(): void {
    this.aborted = true;
  }
  emitBody(text: string, status = 200): void {
    this.status = status;
    // Real XHR responseText only grows — append, never replace.
    this.responseText += text;
    this.readyState = 3;
    this.onprogress?.();
    this.onreadystatechange?.();
  }
  emitEnd(status = 200): void {
    this.status = status;
    this.readyState = 4;
    this.onreadystatechange?.();
    this.onload?.();
  }
  emitError(): void {
    this.onerror?.();
  }
}

describe('feedSse', () => {
  it('parses one complete event', () => {
    const p = createSseParser();
    const events = feedSse(p, 'id: 42\nevent: plan\ndata: {"summary":"Bakery site"}\n\n');
    expect(events).toHaveLength(1);
    expect(events[0].id).toBe('42');
    expect(events[0].type).toBe('plan');
    expect(events[0].data).toEqual({ summary: 'Bakery site' });
    expect(p.lastEventId).toBe('42');
  });
  it('reassembles an event split across chunks', () => {
    const p = createSseParser();
    expect(feedSse(p, 'id: 7\nevent: comm')).toEqual([]);
    const events = feedSse(p, 'and\ndata: {"command":"npm install","exitCode":0}\n\n');
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('command');
    expect(events[0].data).toEqual({ command: 'npm install', exitCode: 0 });
  });
  it('parses several events in one chunk', () => {
    const p = createSseParser();
    const events = feedSse(p, 'event: heartbeat\ndata: {}\n\nevent: live\ndata: {"publicUrl":"https://x/web/b"}\n\n');
    expect(events.map((e) => e.type)).toEqual(['heartbeat', 'live']);
  });
  it('joins multi-line data frames', () => {
    const p = createSseParser();
    const events = feedSse(p, 'event: plan\ndata: {"a":1}\ndata: {"b":2}\n\n');
    // Two data lines join with a newline, which is not valid JSON as one
    // document — the parser keeps the raw text instead of crashing.
    expect(events).toHaveLength(1);
    expect(events[0].data).toEqual({ text: '{"a":1}\n{"b":2}' });
  });
  it('ignores comments and keeps the id from an id-only block', () => {
    const p = createSseParser();
    expect(feedSse(p, ': ping\n\n')).toEqual([]);
    expect(feedSse(p, 'id: 9\n\n')).toEqual([]);
    expect(p.lastEventId).toBe('9');
  });
  it('honours retry: as the server-suggested reconnect delay', () => {
    const p = createSseParser();
    feedSse(p, 'retry: 5000\nevent: heartbeat\ndata: {}\n\n');
    expect(p.retryMs).toBe(5000);
  });
  it('normalises platform event names', () => {
    const p = createSseParser();
    const events = feedSse(
      p,
      'event: command-finished\ndata: {"command":"npm run build","exitCode":1}\n\nevent: file-written\ndata: {"file":"src/server.ts"}\n\nevent: live-url\ndata: {"publicUrl":"https://x/web/b"}\n\nevent: something-new\ndata: {"x":1}\n\n',
    );
    expect(events.map((e) => e.type)).toEqual(['command', 'file', 'live', 'unknown']);
  });
  it('falls back to data.type when no event: name is sent', () => {
    const p = createSseParser();
    const events = feedSse(p, 'data: {"type":"test","ok":true}\n\n');
    expect(events[0].type).toBe('test');
  });
  it('keeps non-JSON data as text instead of throwing', () => {
    const p = createSseParser();
    const events = feedSse(p, 'data: plain text line\n\n');
    expect(events[0].type).toBe('unknown');
    expect(events[0].data).toEqual({ text: 'plain text line' });
  });
});

describe('applyStreamEvent', () => {
  it('advances planning → generating on a command event and records it', () => {
    const next = applyStreamEvent(
      fakeBuild(),
      evt('command', { command: 'npm install', exitCode: 0 }),
    );
    expect(next.status).toBe('generating');
    expect(next.commands).toEqual([{ command: 'npm install', exitCode: 0 }]);
  });
  it('never walks a status backwards', () => {
    const b = fakeBuild({ status: 'testing' });
    expect(applyStreamEvent(b, evt('plan')).status).toBe('testing');
    expect(applyStreamEvent(b, evt('command', { command: 'x' })).status).toBe('testing');
  });
  it('records files, tests, publish and live events', () => {
    let b = fakeBuild();
    b = applyStreamEvent(b, evt('file', { file: 'src/server.ts' }));
    expect(b.filesTouched).toEqual(['src/server.ts']);
    expect(b.status).toBe('generating');
    b = applyStreamEvent(
      b,
      evt('test', {
        testResults: {
          ok: true,
          results: [{ name: 'GET /', ok: true, detail: '200', status: 200 }],
          testedAt: '2026-12-11T00:01:00.000Z',
        },
      }),
    );
    expect(b.status).toBe('testing');
    expect(b.testResults?.results).toHaveLength(1);
    b = applyStreamEvent(b, evt('publish', { repoUrl: 'https://github.com/x/bakery', repoFullName: 'x/bakery' }));
    expect(b.status).toBe('publishing');
    expect(b.repoFullName).toBe('x/bakery');
    b = applyStreamEvent(b, evt('live', { publicUrl: 'https://x/web/bakery' }));
    expect(b.status).toBe('live');
    expect(b.publicUrl).toBe('https://x/web/bakery');
  });
  it('sets error + failed on an error event', () => {
    const b = applyStreamEvent(fakeBuild({ status: 'generating' }), evt('error', { message: 'npm install failed' }));
    expect(b.status).toBe('failed');
    expect(b.error).toBe('npm install failed');
  });
  it('appends a logLine to the local build log', () => {
    const b = applyStreamEvent(
      fakeBuild({ buildLog: '[2026-12-11T00:00:05.000Z] Plan: Bakery' }),
      evt('unknown', { logLine: 'Generated 3 files: a, b, c', at: '2026-12-11T00:00:40.000Z' }),
    );
    expect(b.buildLog).toContain('Generated 3 files: a, b, c');
    expect(b.buildLog).toContain('[2026-12-11T00:00:40.000Z]');
  });
  it('returns the same object for a heartbeat', () => {
    const b = fakeBuild();
    expect(applyStreamEvent(b, evt('heartbeat'))).toBe(b);
  });
  it('replaces a full commands array when the event carries one', () => {
    const b = applyStreamEvent(
      fakeBuild({ commands: [{ command: 'old', exitCode: 0 }] }),
      evt('command', { commands: [{ command: 'npm install', exitCode: 0 }] }),
    );
    expect(b.commands).toEqual([{ command: 'npm install', exitCode: 0 }]);
  });
});

describe('AgentStreamClient', () => {
  it('connects with the SSE accept header and the API key, then delivers events live', async () => {
    const instances: FakeXhr[] = [];
    const seen: AgentStreamEvent[] = [];
    const statuses: string[] = [];
    const client = new AgentStreamClient('https://h/api/agent-bera/builds/1/stream', { 'x-api-key': 'k' }, {
      onEvent: (e) => seen.push(e),
      onStatus: (s) => statuses.push(s),
    }, { xhrFactory: () => { const f = new FakeXhr(); instances.push(f); return f; }, heartbeatTimeoutMs: 5000 });
    try {
      client.start();
      const xhr = instances[0];
      expect(xhr.method).toBe('GET');
      expect(xhr.headers.Accept).toBe('text/event-stream');
      expect(xhr.headers['x-api-key']).toBe('k');
      xhr.emitBody('event: plan\ndata: {"summary":"x"}\n\n');
      expect(client.status).toBe('live');
      expect(seen.map((e) => e.type)).toEqual(['plan']);
      xhr.emitBody('event: command\ndata: {"command":"npm install","exitCode":0}\n\n');
      expect(seen.map((e) => e.type)).toEqual(['plan', 'command']);
      expect(statuses).toContain('live');
    } finally {
      client.close();
    }
    expect(client.status).toBe('closed');
  });

  it('falls back immediately on 404 (endpoint not on this host yet)', async () => {
    const instances: FakeXhr[] = [];
    const statuses: string[] = [];
    const client = new AgentStreamClient('https://h/api/agent-bera/builds/1/stream', {}, {
      onEvent: () => {},
      onStatus: (s) => statuses.push(s),
    }, { xhrFactory: () => { const f = new FakeXhr(); instances.push(f); return f; } });
    try {
      client.start();
      instances[0].emitEnd(404);
      expect(statuses).toContain('fallback');
      expect(client.status).toBe('fallback');
      expect(instances).toHaveLength(1); // no reconnect attempts after a 404
    } finally {
      client.close();
    }
  });

  it('reconnects with backoff after a network drop, then falls back', async () => {
    const instances: FakeXhr[] = [];
    const statuses: string[] = [];
    const client = new AgentStreamClient('https://h/api/agent-bera/builds/1/stream', {}, {
      onEvent: () => {},
      onStatus: (s) => statuses.push(s),
    }, {
      xhrFactory: () => { const f = new FakeXhr(); instances.push(f); return f; },
      baseDelayMs: 10,
      maxDelayMs: 20,
      maxAttempts: 2,
      heartbeatTimeoutMs: 5000,
    });
    try {
      client.start();
      // Three drops: attempt 1 and 2 reconnect, attempt 3 exhausts → fallback.
      for (let i = 0; i < 3; i++) {
        instances[instances.length - 1].emitError();
        await sleep(60);
      }
      expect(instances).toHaveLength(3); // initial + 2 reconnects
      expect(client.status).toBe('fallback');
      expect(statuses).toContain('fallback');
    } finally {
      client.close();
    }
  });

  it('treats heartbeat silence as a dropped stream and reconnects', async () => {
    const instances: FakeXhr[] = [];
    const statuses: string[] = [];
    const client = new AgentStreamClient('https://h/api/agent-bera/builds/1/stream', {}, {
      onEvent: () => {},
      onStatus: (s) => statuses.push(s),
    }, {
      xhrFactory: () => { const f = new FakeXhr(); instances.push(f); return f; },
      baseDelayMs: 10,
      maxDelayMs: 20,
      maxAttempts: 5,
      heartbeatTimeoutMs: 30,
    });
    try {
      client.start();
      instances[0].emitBody('event: heartbeat\ndata: {}\n\n');
      expect(client.status).toBe('live');
      await sleep(80); // no more bytes → stale timer fires
      expect(statuses).toContain('reconnecting');
      expect(instances.length).toBeGreaterThanOrEqual(2);
    } finally {
      client.close();
    }
  });

  it('resumes from the last event id via header and query param', async () => {
    const instances: FakeXhr[] = [];
    const client = new AgentStreamClient('https://h/api/agent-bera/builds/1/stream', {}, {
      onEvent: () => {},
      onStatus: () => {},
    }, {
      lastEventId: '42',
      xhrFactory: () => { const f = new FakeXhr(); instances.push(f); return f; },
      heartbeatTimeoutMs: 5000,
    });
    try {
      client.start();
      expect(instances[0].url).toContain('lastEventId=42');
      expect(instances[0].headers['Last-Event-ID']).toBe('42');
    } finally {
      client.close();
    }
  });

  it('close() aborts and stops reconnects', async () => {
    const instances: FakeXhr[] = [];
    const client = new AgentStreamClient('https://h/api/agent-bera/builds/1/stream', {}, {
      onEvent: () => {},
      onStatus: () => {},
    }, {
      xhrFactory: () => { const f = new FakeXhr(); instances.push(f); return f; },
      baseDelayMs: 10,
      maxAttempts: 5,
      heartbeatTimeoutMs: 5000,
    });
    client.start();
    instances[0].emitError();
    expect(client.status).toBe('reconnecting');
    client.close();
    expect(instances[0].aborted).toBe(true);
    expect(client.status).toBe('closed');
    await sleep(50);
    expect(instances).toHaveLength(1);
  });
});

describe('BeraHostClient.streamAgentBuild', () => {
  it('builds the stream URL under /api and sends the API key', () => {
    const instances: FakeXhr[] = [];
    const client = new BeraHostClient({ hostUrl: 'https://berahost.example.com', apiKey: 'key123' });
    const stream = client.streamAgentBuild(
      7,
      { onEvent: () => {}, onStatus: () => {} },
      {
        xhrFactory: () => { const f = new FakeXhr(); instances.push(f); return f; },
        heartbeatTimeoutMs: 5000,
      },
    );
    try {
      stream.start();
      expect(instances[0].url).toBe('https://berahost.example.com/api/agent-bera/builds/7/stream');
      expect(instances[0].headers['x-api-key']).toBe('key123');
    } finally {
      stream.close();
    }
  });
});
