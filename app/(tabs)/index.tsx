import { useRouter } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { DeploymentCard } from '../../src/components/DeploymentCard';
import { EmptyState } from '../../src/components/EmptyState';
import { Logo } from '../../src/components/Logo';
import { shared } from '../../src/components/styles';
import { colors } from '../../src/lib/theme';
import { useDeployments } from '../../src/state/useDeployments';

export default function HomeScreen() {
  const router = useRouter();
  const { deployments, loading, error, refresh } = useDeployments();
  const [refreshing, setRefreshing] = React.useState(false);

  const running = deployments.filter((d) => d.status === 'running').length;
  const deploying = deployments.filter(
    (d) => d.status === 'deploying' || d.status === 'building' || d.status === 'queued',
  ).length;

  async function onRefresh() {
    setRefreshing(true);
    await refresh();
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
      <Text style={[shared.heading, { marginTop: 24 }]}>Your deployments</Text>
      <Text style={shared.subheading}>
        {loading
          ? 'Loading…'
          : deployments.length === 0
            ? 'Nothing deployed on this host yet.'
            : `${deployments.length} deployment${deployments.length === 1 ? '' : 's'} · ${running} running${
                deploying > 0 ? ` · ${deploying} deploying` : ''
              }`}
      </Text>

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
        <View style={{ marginTop: 20 }}>
          {deployments.slice(0, 5).map((d) => (
            <DeploymentCard
              key={`${d.kind}-${d.id}`}
              deployment={d}
              onPress={() => router.push(`/deployment/${d.kind}/${d.id}`)}
            />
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
