import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { DeploymentCard } from '../../src/components/DeploymentCard';
import { EmptyState } from '../../src/components/EmptyState';
import { Chip } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { deploymentName, deploymentSubtitle } from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useDeployments } from '../../src/state/useDeployments';

type Filter = 'all' | 'bot' | 'web';

export default function DeploymentsScreen() {
  const router = useRouter();
  const { deployments, loading, error, refresh } = useDeployments();
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  async function onRefresh() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  const q = query.trim().toLowerCase();
  const filtered = deployments.filter((d) => {
    if (filter !== 'all' && d.kind !== filter) return false;
    if (!q) return true;
    const hay = `${deploymentName(d)} ${deploymentSubtitle(d)}`.toLowerCase();
    return hay.includes(q);
  });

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
        data={filtered}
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
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
              <Chip label="All" active={filter === 'all'} onPress={() => setFilter('all')} />
              <Chip label="Bots" active={filter === 'bot'} onPress={() => setFilter('bot')} />
              <Chip label="Web apps" active={filter === 'web'} onPress={() => setFilter('web')} />
            </View>
            <TextInput
              style={[shared.input, { marginTop: 12 }]}
              value={query}
              onChangeText={setQuery}
              placeholder="Search by name or repo…"
              placeholderTextColor={colors.faint}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {filtered.length !== deployments.length ? (
              <Text style={[shared.mutedText, { marginTop: 8 }]}>
                Showing {filtered.length} of {deployments.length}.
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            title="No deployments match"
            body={
              deployments.length === 0
                ? 'This host reports no bot or web deployments for this API key. Deploy one, or switch host in Profile.'
                : 'Try a different search or filter.'
            }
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
