import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { DeploymentCard } from '../../src/components/DeploymentCard';
import { EmptyState } from '../../src/components/EmptyState';
import { Logo } from '../../src/components/Logo';
import { UsageBar } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import {
  ApiError,
  greetingForHour,
  relativeTime,
  type SubscriptionStatus,
} from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';
import { useDeployments } from '../../src/state/useDeployments';

export default function HomeScreen() {
  const router = useRouter();
  const { client, apiKey } = useSession();
  const { deployments, loading, error, refresh } = useDeployments();
  const [refreshing, setRefreshing] = useState(false);
  const [sub, setSub] = useState<SubscriptionStatus | null>(null);

  const loadSub = useCallback(async () => {
    if (!apiKey) return;
    try {
      setSub(await client.subscriptionStatus());
    } catch {
      setSub(null);
    }
  }, [client, apiKey]);

  useFocusEffect(
    useCallback(() => {
      loadSub();
    }, [loadSub]),
  );

  const running = deployments.filter((d) => d.status === 'running').length;
  const deploying = deployments.filter(
    (d) => d.status === 'deploying' || d.status === 'building' || d.status === 'queued',
  ).length;
  const attention = deployments.filter((d) => d.status === 'failed' || d.status === 'crashed');
  const botsUsed = deployments.filter((d) => d.kind === 'bot').length;
  const webUsed = deployments.filter((d) => d.kind === 'web').length;
  const maxBots = sub?.planDetails?.maxBots ?? 0;
  const maxWeb = sub?.planDetails?.maxWebApps ?? 0;

  async function onRefresh() {
    setRefreshing(true);
    await Promise.all([refresh(), loadSub()]);
    setRefreshing(false);
  }

  return (
    <ScrollView
      style={shared.screen}
      contentContainerStyle={shared.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.red} />}
    >
      <View style={{ marginTop: 12 }}>
        <Logo size={30} />
      </View>
      <Text style={[shared.heading, { marginTop: 24 }]}>
        {greetingForHour(new Date().getHours())}
      </Text>
      <Text style={shared.subheading}>
        {loading
          ? 'Loading…'
          : deployments.length === 0
            ? 'Nothing deployed on this host yet.'
            : `${deployments.length} deployment${deployments.length === 1 ? '' : 's'} · ${running} running${
                deploying > 0 ? ` · ${deploying} deploying` : ''
              }`}
      </Text>

      {/* Plan usage (web Dashboard plan card) */}
      <View style={[shared.card, { marginTop: 16 }]}>
        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>
          {sub ? sub.planDetails?.name ?? sub.plan : 'Plan'}
        </Text>
        <Text style={[shared.mutedText, { marginTop: 4 }]}>
          {sub
            ? sub.isActive
              ? `Active${sub.expiresAt ? ` · Expires ${new Date(sub.expiresAt).toLocaleDateString()}` : ''}`
              : 'Not active — deploying needs an active subscription.'
            : 'Plan usage not available — the subscription endpoint did not answer.'}
        </Text>
        {sub?.planDetails ? (
          <>
            <UsageBar label="Bots" used={botsUsed} max={maxBots} />
            <UsageBar label="Web apps" used={webUsed} max={maxWeb} />
          </>
        ) : null}
      </View>

      {/* Quick actions (web Dashboard) */}
      <Text style={shared.sectionTitle}>Quick actions</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <QuickAction label="New bot" onPress={() => router.push('/deploy-new?kind=bot')} />
        <QuickAction label="New website" onPress={() => router.push('/deploy-new?kind=web')} />
        <QuickAction label="Agent Bera" onPress={() => router.push('/(tabs)/agent-bera')} />
        <QuickAction label="API Keys" onPress={() => router.push('/more/api-keys')} />
      </View>

      {/* Attention: failed / crashed deployments (web Dashboard) */}
      {attention.length > 0 ? (
        <View style={[shared.card, { marginTop: 20, borderColor: colors.red }]}>
          <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>
            {attention.length} deployment{attention.length === 1 ? '' : 's'} need{attention.length === 1 ? 's' : ''} attention
          </Text>
          {attention.map((d) => (
            <Pressable
              key={`${d.kind}-${d.id}`}
              onPress={() => router.push(`/deployment/${d.kind}/${d.id}`)}
              style={{ marginTop: 10 }}
            >
              <Text style={{ color: '#FF6B6B', fontSize: 14, fontWeight: '700' }}>
                {d.customName ?? (d.kind === 'bot' ? d.bot?.name ?? `Bot #${d.id}` : d.slug)} ·{' '}
                {d.status.toUpperCase()}
              </Text>
              <Text style={[shared.mutedText, { marginTop: 2 }]}>
                Open the console to inspect logs and recover.
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Text style={shared.sectionTitle}>Recent deployments</Text>
      {loading ? (
        <ActivityIndicator color={colors.red} size="large" style={{ marginTop: 40 }} />
      ) : error ? (
        <View style={[shared.card, { marginTop: 20 }]}>
          <Text style={shared.errorText}>{error}</Text>
          <Pressable onPress={refresh} style={[shared.outlineButton, { marginTop: 12 }]}>
            <Text style={shared.outlineButtonText}>Retry</Text>
          </Pressable>
        </View>
      ) : deployments.length === 0 ? (
        <View style={{ marginTop: 20 }}>
          <EmptyState
            title="No deployments yet"
            body="Deploy your first bot or web app from a public GitHub repository. Nothing is shown here until the host reports it."
          />
        </View>
      ) : (
        <View style={{ marginTop: 4 }}>
          {deployments.slice(0, 5).map((d) => (
            <View key={`${d.kind}-${d.id}`}>
              <DeploymentCard
                deployment={d}
                onPress={() => router.push(`/deployment/${d.kind}/${d.id}`)}
              />
              <Text style={[shared.mutedText, { marginTop: -6, marginBottom: 10 }]}>
                Updated {relativeTime(d.updatedAt ?? d.createdAt)}
              </Text>
            </View>
          ))}
          {deployments.length > 5 ? (
            <Pressable onPress={() => router.push('/(tabs)/deployments')} style={shared.outlineButton}>
              <Text style={shared.outlineButtonText}>See all {deployments.length} deployments</Text>
            </Pressable>
          ) : null}
        </View>
      )}

      <Pressable
        onPress={() => router.push('/deploy-new')}
        style={[shared.primaryButton, { marginTop: 20 }]}
      >
        <Text style={shared.primaryButtonText}>Deploy new</Text>
      </Pressable>

      <Text style={[shared.mutedText, { marginTop: 16, textAlign: 'center' }]}>
        Only what the BeraHost API returns is shown here. No uptime percentage is available from
        the API, so none is displayed.
      </Text>
    </ScrollView>
  );
}

function QuickAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[shared.outlineButton, { paddingVertical: 12, paddingHorizontal: 16 }]}>
      <Text style={shared.outlineButtonText}>{label}</Text>
    </Pressable>
  );
}
