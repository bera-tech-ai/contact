import { useRouter } from 'expo-router';
import React from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { DeploymentCard } from '../../src/components/DeploymentCard';
import { EmptyState } from '../../src/components/EmptyState';
import { shared } from '../../src/components/styles';
import { colors } from '../../src/lib/theme';
import { useDeployments } from '../../src/state/useDeployments';

export default function DeploymentsScreen() {
  const router = useRouter();
  const { deployments, loading, error, refresh } = useDeployments();
  const [refreshing, setRefreshing] = React.useState(false);

  async function onRefresh() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  if (loading && deployments.length === 0) {
    return (
      <View style={[shared.screen, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.red} size="large" />
      </View>
    );
  }

  return (
    <View style={shared.screen}>
      <FlatList
        data={deployments}
        keyExtractor={(d) => `${d.kind}-${d.id}`}
        contentContainerStyle={shared.scroll}
        refreshing={refreshing}
        onRefresh={onRefresh}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <Text style={shared.heading}>Deployments</Text>
            <Text style={shared.subheading}>
              {deployments.length === 0
                ? 'Pull down to refresh.'
                : `${deployments.length} deployment${deployments.length === 1 ? '' : 's'} on this host.`}
            </Text>
            {error ? (
              <View style={[shared.card, { marginTop: 12 }]}>
                <Text style={shared.errorText}>{error}</Text>
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            title="No deployments"
            body="This host reports no bot or web deployments for this API key. Deploy one, or switch host in Profile."
          />
        }
        renderItem={({ item }) => (
          <DeploymentCard
            deployment={item}
            onPress={() => router.push(`/deployment/${item.kind}/${item.id}`)}
          />
        )}
        ListFooterComponent={
          <Pressable
            onPress={() => router.push('/deploy-new')}
            style={[shared.primaryButton, { marginTop: 8 }]}
          >
            <Text style={shared.primaryButtonText}>Deploy new</Text>
          </Pressable>
        }
      />
    </View>
  );
}
