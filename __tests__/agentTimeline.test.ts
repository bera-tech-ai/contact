import { describe, expect, it } from 'vitest';
import {
  buildElapsedMs,
  buildLogLineCount,
  buildLogSummary,
  buildTimeline,
  classifyLogLine,
  commandsDetail,
  filesDetail,
  filesTouchedFromLog,
  formatElapsedMs,
  parseBuildLog,
  turnElapsedMs,
} from '../src/lib/agentChat';
import {
  parseAgentActivity,
  parseAgentBuild,
  parseAgentCommands,
  parseAgentFiles,
} from '../src/lib/api';

const REAL_LOG = [
  '[2026-12-11T00:00:05.000Z] Plan: Bakery — 2 resource(s), 2 API endpoints (GET /, GET /menu)',
  '[2026-12-11T00:00:40.000Z] Generated 3 files: src/server.ts, src/routes/menu.ts, public/index.html',
  '[2026-12-11T00:01:00.000Z] Endpoint tests: 2/2 checks passed',
  '[2026-12-11T00:01:30.000Z] Published to github.com/x/bakery',
  '[2026-12-11T00:02:00.000Z] Live check passed at https://berahost-fbeiqtj7.manus.space/web/bakery',
].join('\n');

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
    // No shell commands are recorded by the server — the timeline says so.
    expect(stages[0].details).toContain('Commands: not recorded by server');
    expect(stages[0].details).toContain('Files touched: not recorded by server');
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
    expect(stages[0].details).toContain('Commands: not recorded by server');
    expect(stages[0].details).toContain('Files touched: not recorded by server');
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

describe('parseBuildLog', () => {
  it('splits timestamped lines into time + text', () => {
    const lines = parseBuildLog(REAL_LOG);
    expect(lines).toHaveLength(5);
    expect(lines[0].time).not.toBeNull();
    expect(lines[0].time).toContain(':');
    expect(lines[0].text).toBe('Plan: Bakery — 2 resource(s), 2 API endpoints (GET /, GET /menu)');
    expect(lines[4].text).toContain('Live check passed');
  });
  it('keeps time null for a line without a timestamp prefix', () => {
    const lines = parseBuildLog('plain line\n[2026-12-11T00:00:05.000Z] timed line');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual({ time: null, text: 'plain line' });
    expect(lines[1].time).not.toBeNull();
  });
  it('returns [] for a missing log', () => {
    expect(parseBuildLog(null)).toEqual([]);
    expect(parseBuildLog('')).toEqual([]);
  });
});

describe('classifyLogLine', () => {
  it('classifies the real platform log lines like the web dashboard', () => {
    expect(classifyLogLine('Plan: Bakery — 2 resources')).toBe('Plan');
    expect(classifyLogLine('Generated 3 files: a, b, c')).toBe('Build');
    expect(classifyLogLine('Endpoint tests: 2/2 checks passed')).toBe('Verify');
    expect(classifyLogLine('Repair round 1: fixing the frontend wiring')).toBe('Fix');
    expect(classifyLogLine('Published to github.com/x/bakery')).toBe('Publish');
    expect(classifyLogLine('Live check passed at https://x/web/bakery')).toBe('Verify');
    expect(classifyLogLine('Explored the external API at https://api.example.com')).toBe('Plan');
    expect(classifyLogLine('Edit requested for Bakery: make it blue')).toBe('Plan');
    expect(classifyLogLine('Post-deploy repair did not pass')).toBe('Verify');
    expect(classifyLogLine('Built-in database provisioned (isolated Postgres schema)')).toBe('Log');
  });
});

describe('buildLogSummary', () => {
  it('counts only what the log and API actually carry', () => {
    const s = buildLogSummary(fakeBuild({ buildLog: REAL_LOG }));
    expect(s).toContain('Generated 3 files');
    expect(s).toContain('Tested 2 endpoints · 2 passed');
    expect(s).toContain('Published to github.com/x/bakery');
    expect(JSON.stringify(s)).not.toMatch(/command/i);
  });
  it('counts explored URLs from the log', () => {
    const s = buildLogSummary(
      fakeBuild({
        buildLog: '[2026-12-11T00:00:05.000Z] Explored the external API at https://api.example.com — HTTP 200, json, learned from 4 URL(s)',
        testResults: null,
        repoUrl: null,
        repoFullName: null,
      }),
    );
    expect(s).toContain('Explored 4 URLs');
  });
  it('is empty when the log and API carry nothing countable', () => {
    expect(buildLogSummary(fakeBuild({ buildLog: null, testResults: null, repoUrl: null }))).toEqual([]);
  });
});

describe('filesTouchedFromLog', () => {
  it('extracts the file names the log itself reports', () => {
    expect(filesTouchedFromLog(REAL_LOG)).toEqual([
      'src/server.ts',
      'src/routes/menu.ts',
      'public/index.html',
    ]);
  });
  it('extracts edited files too', () => {
    expect(filesTouchedFromLog('[2026-12-11T00:00:05.000Z] Edited files: src/app.ts, public/style.css')).toEqual([
      'src/app.ts',
      'public/style.css',
    ]);
  });
  it('returns [] when the log names no files', () => {
    expect(filesTouchedFromLog('[2026-12-11T00:00:05.000Z] Plan: Bakery')).toEqual([]);
    expect(filesTouchedFromLog(null)).toEqual([]);
  });
});

describe('commandsDetail / filesDetail', () => {
  it('reports real commands with exit codes when the server records them', () => {
    const b = fakeBuild({
      commands: [
        { command: 'npm install', exitCode: 0 },
        { command: 'npm run build', exitCode: 1 },
      ],
    });
    expect(commandsDetail(b)).toBe('Ran 2 commands · exit codes: 0, 1 · 1 failed');
  });
  it('reports real files from the API field when present', () => {
    const b = fakeBuild({ filesTouched: ['src/server.ts', 'src/app.ts'] });
    expect(filesDetail(b)).toBe('Files touched: 2 — src/server.ts, src/app.ts');
  });
  it('falls back to the file names in the build log', () => {
    const b = fakeBuild({ buildLog: REAL_LOG });
    expect(filesDetail(b)).toContain('Files generated: 3 (from build log)');
    expect(filesDetail(b)).toContain('src/server.ts');
  });
  it('says "not recorded by server" when there is no evidence at all', () => {
    const b = fakeBuild({ buildLog: null });
    expect(commandsDetail(b)).toBe('Commands: not recorded by server');
    expect(filesDetail(b)).toBe('Files touched: not recorded by server');
  });
});

describe('buildTimeline with real evidence fields', () => {
  it('shows recorded commands and files on the Build stage', () => {
    const stages = buildTimeline(
      fakeBuild({
        buildLog: REAL_LOG,
        commands: [{ command: 'npm install', exitCode: 0 }],
        filesTouched: ['src/server.ts'],
      }),
    );
    expect(stages[0].details).toContain('Ran 1 command · exit codes: 0');
    expect(stages[0].details).toContain('Files touched: 1 — src/server.ts');
    expect(stages[0].details).toContain('Build log: 5 lines');
  });
  it('shows file names from the log when the API field is absent', () => {
    const stages = buildTimeline(fakeBuild({ buildLog: REAL_LOG }));
    expect(stages[0].details).toContain('Commands: not recorded by server');
    expect(stages[0].details[2]).toContain('Files generated: 3 (from build log)');
  });
});

describe('parseAgentCommands / parseAgentFiles / parseAgentActivity', () => {
  it('parses commands as strings or objects with exit codes', () => {
    expect(parseAgentCommands(null)).toBeNull();
    expect(parseAgentCommands(['npm install', { cmd: 'npm run build', exit_code: 1 }])).toEqual([
      { command: 'npm install', exitCode: null },
      { command: 'npm run build', exitCode: 1 },
    ]);
    expect(parseAgentCommands([{ command: 'x', exitCode: 0 }, { nope: true }])).toEqual([
      { command: 'x', exitCode: 0 },
    ]);
  });
  it('parses file lists as strings or path objects', () => {
    expect(parseAgentFiles(null)).toBeNull();
    expect(parseAgentFiles(['a.ts', { path: 'b.ts' }, { file: 'c.ts' }])).toEqual(['a.ts', 'b.ts', 'c.ts']);
  });
  it('parses activity events tolerantly', () => {
    expect(parseAgentActivity(null)).toBeNull();
    expect(
      parseAgentActivity([{ kind: 'command', text: 'npm install', at: '2026-12-11T00:00:05.000Z' }]),
    ).toEqual([{ kind: 'command', text: 'npm install', at: '2026-12-11T00:00:05.000Z' }]);
    expect(parseAgentActivity([{ message: 'hi' }])).toEqual([{ kind: 'activity', text: 'hi', at: null }]);
  });
  it('parseAgentBuild carries the evidence fields through', () => {
    const b = parseAgentBuild({
      id: 9,
      prompt: 'x',
      name: 'X',
      status: 'live',
      commands: [{ command: 'npm install', exitCode: 0 }],
      filesTouched: ['src/server.ts'],
      activity: [{ kind: 'build', text: 'Generated 3 files', at: null }],
      createdAt: '2026-12-11T00:00:00.000Z',
    });
    expect(b?.commands).toEqual([{ command: 'npm install', exitCode: 0 }]);
    expect(b?.filesTouched).toEqual(['src/server.ts']);
    expect(b?.activity).toEqual([{ kind: 'build', text: 'Generated 3 files', at: null }]);
  });
  it('parseAgentBuild leaves evidence null when the server sends none', () => {
    const b = parseAgentBuild({ id: 9, prompt: 'x', name: 'X', status: 'live', createdAt: '2026-12-11T00:00:00.000Z' });
    expect(b?.commands).toBeNull();
    expect(b?.filesTouched).toBeNull();
    expect(b?.activity).toBeNull();
  });
});
