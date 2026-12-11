import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { shared } from '../../src/components/styles';
import { ApiError, type AppNotification } from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

/**
 * Activity = GET /api/notifications (notifications.ts:8, limit 50).
 * There is NO deployment-events / audit-log endpoint available to API
 * keys (admin audit-logs are session-only), so this screen is honest
 * about that instead of inventing an activity feed.
 */
export default function ActivityScreen() {
  const { client, apiKey } = useSession();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!apiKey) return;
    setError(null);
    try {
      setItems(await client.listNotifications());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, [client, apiKey]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load]),
  );

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function markRead(id: number) {
    try {
      await client.markNotificationRead(id);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch {
      // Non-fatal: the list itself is still valid.
    }
  }

  return (
    <ScrollView
      style={shared.screen}
      contentContainerStyle={shared.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.red} />}
    >
      <Text style={shared.heading}>Activity</Text>
      <Text style={shared.subheading}>
        Notifications from BeraHost. A deployment event history is not available in v1 — the
        platform exposes no activity/audit endpoint to API keys.
      </Text>

      {loading ? (
        <ActivityIndicator color={colors.red} size="large" style={{ marginTop: 40 }} />
      ) : error ? (
        <View style={[shared.card, { marginTop: 20 }]}>
          <Text style={shared.errorText}>{error}</Text>
        </View>
      ) : items.length === 0 ? (
        <View style={{ marginTop: 20 }}>
          <EmptyState
            title="No activity yet"
            body="No notifications from this host. Deployment status changes are visible on each deployment's detail screen."
          />
        </View>
      ) : (
        <View style={{ marginTop: 20 }}>
          {items.map((n) => (
            <Pressable
              key={n.id}
              onPress={() => markRead(n.id)}
              style={[shared.card, { marginBottom: 10, opacity: n.isRead ? 0.65 : 1 }]}
            >
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{n.title}</Text>
              <Text style={[shared.mutedText, { marginTop: 4 }]}>{n.message}</Text>
              <Text style={[shared.mutedText, { marginTop: 6, fontSize: 12 }]}>
                {n.createdAt ? new Date(n.createdAt).toLocaleString() : ''}
                {n.isRead ? ' · Read' : ' · Tap to mark read'}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}
