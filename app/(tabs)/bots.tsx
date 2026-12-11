import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrCard } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { ApiError, type Bot } from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

export default function BotsScreen() {
  const router = useRouter();
  const { client } = useSession();
  const [bots, setBots] = useState<Bot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      setBots(await client.listBots());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load the bot marketplace.');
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

  const q = query.trim().toLowerCase();
  const filtered = bots
    .filter((b) => !q || `${b.name} ${b.description ?? ''} ${b.platform}`.toLowerCase().includes(q))
    .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));

  if (loading) {
    return (
      <View style={[shared.screen, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.red} size="large" />
      </View>
    );
  }

  return (
    <View style={shared.screen}>
      <FlatList
        data={filtered}
        keyExtractor={(b) => String(b.id)}
        contentContainerStyle={shared.scroll}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <Text style={shared.heading}>Bots</Text>
            <Text style={shared.subheading}>
              Public marketplace from GET /api/bots — featured bots first. Tap one for details
              and to deploy it.
            </Text>
            {error ? <ErrCard message={error} onRetry={load} /> : null}
            <TextInput
              style={[shared.input, { marginTop: 14 }]}
              value={query}
              onChangeText={setQuery}
              placeholder="Search bots…"
              placeholderTextColor={colors.faint}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            title="No bots found"
            body={bots.length === 0 ? 'The host returned no bot templates.' : 'Try a different search.'}
          />
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/bots/${item.id}`)}
            style={[shared.card, { marginBottom: 10 }]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700', flex: 1 }}>
                {item.name}
              </Text>
              {item.isFeatured ? (
                <Text style={{ color: colors.red, fontSize: 12, fontWeight: '800' }}>FEATURED</Text>
              ) : null}
            </View>
            <Text style={[shared.mutedText, { marginTop: 4 }]} numberOfLines={2}>
              {item.description ?? 'No description returned by the API.'}
            </Text>
            <Text style={[shared.mutedText, { marginTop: 6 }]}>
              {item.platform || 'Platform not listed'}
              {item.requiredVars && Object.keys(item.requiredVars).length > 0
                ? ` · Requires: ${Object.keys(item.requiredVars).join(', ')}`
                : ''}
            </Text>
          </Pressable>
        )}
        ListFooterComponent={
          <Pressable onPress={() => router.push('/more/submit-bot')} style={[shared.outlineButton, { marginTop: 8 }]}>
            <Text style={shared.outlineButtonText}>Submit your own bot</Text>
          </Pressable>
        }
      />
    </View>
  );
}
