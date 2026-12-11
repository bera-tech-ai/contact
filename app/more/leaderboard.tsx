import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Text, View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrCard } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { ApiError, type LeaderboardEntry, type MyLeaderboardScore } from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

/** Leaderboard — GET /leaderboard is public (leaderboard.ts:7); my-score accepts an API key. */
export default function LeaderboardScreen() {
  const { client } = useSession();
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [mine, setMine] = useState<MyLeaderboardScore | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [list, score] = await Promise.all([
        client.listLeaderboard(),
        client.getMyLeaderboardScore().catch(() => null),
      ]);
      setEntries(list);
      setMine(score);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load the leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [client]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load]),
  );

  return (
    <View style={shared.screen}>
      <FlatList
        data={entries}
        keyExtractor={(e) => String(e.userId)}
        contentContainerStyle={shared.scroll}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <Text style={shared.heading}>Leaderboard</Text>
            <Text style={shared.subheading}>
              Top deployers by bot health score — running bots minus restarts. Only rank, name
              and score as returned by the API.
            </Text>
            {error ? <ErrCard message={error} onRetry={load} /> : null}
            {mine ? (
              <View style={[shared.card, { marginTop: 12 }]}>
                <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>Your score</Text>
                <Text style={[shared.mutedText, { marginTop: 4 }]}>
                  {mine.totalDeployments} deployment{mine.totalDeployments === 1 ? '' : 's'} ·{' '}
                  {mine.runningBots} running · {mine.totalRestarts} restart
                  {mine.totalRestarts === 1 ? '' : 's'} · health {mine.healthScore}
                </Text>
              </View>
            ) : null}
            {loading ? <ActivityIndicator color={colors.red} size="large" style={{ marginTop: 40 }} /> : null}
          </View>
        }
        ListEmptyComponent={
          loading ? null : (
            <EmptyState
              title="No entries"
              body="No running bots were counted for the leaderboard."
            />
          )
        }
        renderItem={({ item, index }) => (
          <View style={[shared.card, { marginBottom: 10 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ color: colors.red, fontSize: 18, fontWeight: '800', width: 36 }}>
                #{index + 1}
              </Text>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700', flex: 1 }}>
                {item.displayName}
              </Text>
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>
                {item.healthScore}
              </Text>
            </View>
            <Text style={[shared.mutedText, { marginTop: 4 }]}>
              {item.totalBots} running bot{item.totalBots === 1 ? '' : 's'} · {item.restartCount} restart
              {item.restartCount === 1 ? '' : 's'}
            </Text>
          </View>
        )}
      />
    </View>
  );
}
