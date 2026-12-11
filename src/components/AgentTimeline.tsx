import React from 'react';
import { Text, View } from 'react-native';
import type { AgentBuild } from '../lib/api';
import {
  buildLogSummary,
  buildTimeline,
  classifyLogLine,
  parseBuildLog,
  type TimelineStageState,
} from '../lib/agentChat';
import { colors } from '../lib/theme';

const MARKERS: Record<TimelineStageState, { symbol: string; color: string }> = {
  done: { symbol: '✓', color: colors.green },
  active: { symbol: '●', color: colors.red },
  pending: { symbol: '○', color: colors.faint },
  failed: { symbol: '✕', color: colors.red },
};

/**
 * Manus-style activity timeline for one Agent Bera build: Build →
 * Verification → Publish. Every row comes from buildTimeline(), which
 * quotes only real server data (commands with exit codes when the
 * server records them, files touched, build-log lines, endpoint-test
 * counts, live-check result, repo name, live URL) and labels missing
 * evidence "not recorded by server" instead of inventing it.
 */
export function AgentTimeline({ build }: { build: AgentBuild }) {
  const stages = buildTimeline(build);
  return (
    <View>
      {stages.map((s) => {
        const m = MARKERS[s.state];
        return (
          <View key={s.id} style={{ flexDirection: 'row', gap: 8, paddingVertical: 3 }}>
            <Text style={{ color: m.color, fontSize: 13, fontWeight: '800', width: 16, textAlign: 'center' }}>
              {m.symbol}
            </Text>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>
                {s.label}
                <Text style={{ color: colors.faint, fontWeight: '400' }}> · {s.state}</Text>
              </Text>
              {s.details.map((d) => (
                <Text key={d} style={{ color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 1 }}>
                  {d}
                </Text>
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/**
 * Activity: the build's own log lines as rows, exactly as the server
 * recorded them — classification chip + timestamp + the line's own
 * text. The summary counts only what the log and the API actually
 * carry (files generated, endpoints tested, URLs explored, publish
 * target). When the server starts returning real shell commands they
 * render above the log with their exit codes; until then the footer
 * says plainly that no command count is shown, because the log
 * records no shell commands.
 *
 * `maxLines` shows only the most recent lines (chat turns); omit it
 * for the full list (detail screen).
 */
export function AgentActivity({ build, maxLines }: { build: AgentBuild; maxLines?: number }) {
  const lines = parseBuildLog(build.buildLog);
  const summary = buildLogSummary(build);
  const shown = maxLines !== undefined && lines.length > maxLines ? lines.slice(lines.length - maxLines) : lines;
  const hidden = lines.length - shown.length;
  return (
    <View style={{ marginTop: 8 }}>
      <Text style={{ color: colors.faint, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>
        ACTIVITY
      </Text>
      {summary.length > 0 ? (
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 4 }}>
          {summary.join(' · ')}
        </Text>
      ) : null}
      {build.commands && build.commands.length > 0 ? (
        <View style={{ marginTop: 4 }}>
          {build.commands.map((c, i) => (
            <Text key={`${c.command}-${i}`} style={{ color: colors.muted, fontSize: 12, lineHeight: 17, fontFamily: 'monospace' }}>
              $ {c.command}
              {c.exitCode !== null ? ` — exit ${c.exitCode}` : ''}
            </Text>
          ))}
        </View>
      ) : null}
      {lines.length === 0 ? (
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 4 }}>
          No activity recorded for this build yet.
        </Text>
      ) : (
        <View style={{ marginTop: 6, gap: 6 }}>
          {hidden > 0 ? (
            <Text style={{ color: colors.faint, fontSize: 12 }}>
              {hidden} earlier line{hidden === 1 ? '' : 's'} — see Details for the full log.
            </Text>
          ) : null}
          {shown.map((l, i) => (
            <View key={`${l.time ?? ''}-${i}`} style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
              <Text
                style={{
                  color: colors.muted,
                  fontSize: 10,
                  fontWeight: '800',
                  borderColor: colors.border,
                  borderWidth: 1,
                  borderRadius: 4,
                  paddingHorizontal: 4,
                  paddingVertical: 1,
                }}
              >
                {classifyLogLine(l.text)}
              </Text>
              {l.time ? (
                <Text style={{ color: colors.faint, fontSize: 11, fontFamily: 'monospace', paddingTop: 1 }}>
                  {l.time}
                </Text>
              ) : null}
              <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17, flex: 1 }}>{l.text}</Text>
            </View>
          ))}
        </View>
      )}
      <Text style={{ color: colors.faint, fontSize: 11, lineHeight: 16, marginTop: 6 }}>
        Each row is a line from this build&apos;s own log.
        {build.commands
          ? ' Commands above are the ones the server recorded, with their exit codes.'
          : ' The log records no shell commands, so no command count is shown.'}
      </Text>
    </View>
  );
}
