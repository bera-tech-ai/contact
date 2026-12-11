import { describe, expect, it } from 'vitest';
import {
  buildElapsedMs,
  buildLogLineCount,
  buildTimeline,
  formatElapsedMs,
  turnElapsedMs,
} from '../src/lib/agentChat';
import { parseAgentBuild } from '../src/lib/api';

function fakeBuild(overrides: Record<string, unknown> = {}) {
  return parseAgentBuild({
    id: 1,
    prompt: 'A bakery landing page',
    name: 'Bakery',
    status: 'live',
    error: null,
    plan: null,
    envVarKeys: [],
    testResults: {
      ok: true,
      results: [
        { name: 'GET /', ok: true, detail: '200', status: 200 },
        { name: 'GET /menu', ok: true, detail: '200', status: 200 },
      ],
      testedAt: '2026-12-11T00:01:00.000Z',
    },
    liveCheck: {
      url: 'https://berahost-fbeiqtj7.manus.space/web/bakery',
      ok: true,
      status: 200,
      checks: [{ name: 'loads', ok: true, detail: '' }],
    },
    buildLog: 'planning done\ngenerating done\ntesting done\n',
    parentId: null,
    builtinDb: false,
    apiUrl: null,
    repoUrl: 'https://github.com/x/bakery',
    repoFullName: 'x/bakery',
    webDeploymentId: 9,
    deploymentStatus: 'running',
    publicUrl: 'https://berahost-fbeiqtj7.manus.space/web/bakery',
    createdAt: '2026-12-11T00:00:00.000Z',
    updatedAt: '2026-12-11T00:02:30.000Z',
    ...overrides,
  })!;
}

describe('formatElapsedMs', () => {
  it('formats seconds, minutes and hours', () => {
    expect(formatElapsedMs(0)).toBe('0s');
    expect(formatElapsedMs(12000)).toBe('12s');
    expect(formatElapsedMs(64000)).toBe('1m 04s');
    expect(formatElapsedMs(150000)).toBe('2m 30s');
    expect(formatElapsedMs(7380000)).toBe('2h 03m');
  });
  it('never returns a negative or NaN label', () => {
    expect(formatElapsedMs(-5)).toBe('0s');
    expect(formatElapsedMs(NaN)).toBe('0s');
  });
});

describe('buildElapsedMs / turnElapsedMs', () => {
  it('measures a finished build from createdAt to updatedAt', () => {
    expect(buildElapsedMs(fakeBuild())).toBe(150000);
  });
  it('measures a turn against the build start', () => {
    const b = fakeBuild();
    expect(turnElapsedMs(b, Date.parse('2026-12-11T00:01:30.000Z'))).toBe(90000);
  });
  it('returns null without a usable createdAt', () => {
    expect(buildElapsedMs(fakeBuild({ createdAt: 'not-a-date' }))).toBeNull();
  });
});

describe('buildLogLineCount', () => {
  it('counts non-empty lines only', () => {
    expect(buildLogLineCount('a\n\nb\n')).toBe(2);
    expect(buildLogLineCount(null)).toBe(0);
    expect(buildLogLineCount('')).toBe(0);
  });
});

describe('buildTimeline', () => {
  it('marks every stage done for a live build, with real counts', () => {
    const stages = buildTimeline(fakeBuild());
    expect(stages.map((s) => s.state)).toEqual(['done', 'done', 'done']);
    expect(stages[0].details).toContain('Build log: 3 lines');
    expect(stages[1].details).toContain('2/2 endpoint checks passed');
    expect(stages[1].details[1]).toContain('HTTP 200');
    expect(stages[1].details[1]).toContain('1/1 checks passed');
    expect(stages[2].details).toContain('GitHub: x/bakery');
    expect(stages[2].details[1]).toContain('https://berahost-fbeiqtj7.manus.space/web/bakery');
  });

  it('shows a planning build as active with honest "not yet" rows', () => {
    const stages = buildTimeline(
      fakeBuild({
        status: 'planning',
        testResults: null,
        liveCheck: null,
        buildLog: null,
        repoUrl: null,
        repoFullName: null,
        publicUrl: null,
        deploymentStatus: null,
      }),
    );
    expect(stages.map((s) => s.state)).toEqual(['active', 'pending', 'pending']);
    expect(stages[0].details).toContain('No build log returned yet');
    expect(stages[1].details).toContain('No endpoint test results yet');
    expect(stages[1].details).toContain('No live check yet');
    expect(stages[2].details).toContain('Not published to GitHub yet');
    expect(stages[2].details).toContain('No deployment yet');
    // Never invents commands or files.
    expect(JSON.stringify(stages)).not.toMatch(/ran \d+ commands|read \d+ files/i);
  });

  it('marks verification active while testing, publish pending', () => {
    const stages = buildTimeline(
      fakeBuild({
        status: 'testing',
        testResults: null,
        liveCheck: null,
        repoUrl: null,
        repoFullName: null,
        publicUrl: null,
      }),
    );
    expect(stages.map((s) => s.state)).toEqual(['done', 'active', 'pending']);
  });

  it('marks verification failed when endpoint tests failed', () => {
    const stages = buildTimeline(
      fakeBuild({
        status: 'failed',
        error: 'endpoint test failed',
        testResults: {
          ok: false,
          results: [
            { name: 'GET /', ok: true, detail: '200', status: 200 },
            { name: 'GET /menu', ok: false, detail: '500', status: 500 },
          ],
          testedAt: '2026-12-11T00:01:00.000Z',
        },
        liveCheck: null,
        repoUrl: null,
        repoFullName: null,
        publicUrl: null,
      }),
    );
    expect(stages[0].state).toBe('done');
    expect(stages[1].state).toBe('failed');
    expect(stages[1].details).toContain('1/2 endpoint checks passed');
    expect(stages[2].state).toBe('pending');
  });

  it('marks the build failed when it died before any evidence', () => {
    const stages = buildTimeline(
      fakeBuild({
        status: 'failed',
        error: 'out of memory',
        testResults: null,
        liveCheck: null,
        buildLog: null,
        repoUrl: null,
        repoFullName: null,
        publicUrl: null,
        deploymentStatus: null,
      }),
    );
    expect(stages.map((s) => s.state)).toEqual(['failed', 'pending', 'pending']);
  });

  it('marks publish failed when it published but never went live', () => {
    const stages = buildTimeline(
      fakeBuild({
        status: 'failed',
        error: 'deploy failed',
        testResults: {
          ok: true,
          results: [{ name: 'GET /', ok: true, detail: '200', status: 200 }],
          testedAt: '2026-12-11T00:01:00.000Z',
        },
        liveCheck: { url: null, ok: false, status: 502, checks: [] },
        publicUrl: null,
        deploymentStatus: 'failed',
      }),
    );
    expect(stages[2].state).toBe('failed');
    expect(stages[2].details).toContain('GitHub: x/bakery');
    expect(stages[2].details).toContain('Deployment: failed');
  });
});
