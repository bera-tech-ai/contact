import React from 'react';
import { Text, View } from 'react-native';
import type { AgentBuild } from '../lib/api';
import { buildTimeline, type TimelineStageState } from '../lib/agentChat';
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
 * quotes only real server data (build-log lines, endpoint-test counts,
 * live-check result, repo name, live URL) and labels missing evidence
 * honestly instead of inventing commands or files.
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
