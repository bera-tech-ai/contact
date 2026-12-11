import { useFocusEffect } from 'expo-router';
import * as Linking from 'expo-linking';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrCard, NoteCard } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { ApiError, type GithubRepo, type GithubStatus } from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

export default function GithubScreen() {
  const { client, hostUrl } = useSession();
  const [status, setStatus] = useState<GithubStatus | null>(null);
  const [repos, setRepos] = useState<GithubRepo[]>([]);
  const [branches, setBranches] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reposError, setReposError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setReposError(null);
    try {
      const s = await client.githubStatus();
      setStatus(s);
      if (s.connected) {
        try {
          setRepos(await client.listGithubRepos());
        } catch (e) {
          setReposError(e instanceof ApiError ? e.message : 'Could not load repositories.');
        }
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load GitHub status.');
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

  async function loadBranches(repo: GithubRepo) {
    try {
      const b = await client.listGithubBranches(repo.fullName);
      setBranches((prev) => ({ ...prev, [repo.fullName]: b }));
    } catch (e) {
      setReposError(e instanceof ApiError ? e.message : 'Could not load branches.');
    }
  }

  return (
    <View style={shared.screen}>
      <FlatList
        data={repos}
        keyExtractor={(r) => String(r.id)}
        contentContainerStyle={shared.scroll}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <Text style={shared.heading}>GitHub</Text>
            <Text style={shared.subheading}>
              Connection status and repositories from the BeraHost API.
            </Text>
            {loading ? (
              <ActivityIndicator color={colors.red} size="large" style={{ marginTop: 40 }} />
            ) : error ? (
              <ErrCard message={error} onRetry={load} />
            ) : status ? (
              <View style={[shared.card, { marginTop: 16 }]}>
                <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>
                  {status.connected
                    ? `Connected${status.login ? ` as ${status.login}` : ''}`
                    : 'Not connected'}
                </Text>
                {status.connected ? (
                  <Text style={[shared.mutedText, { marginTop: 4 }]}>
                    Method: {status.method ?? 'unknown'} · GitHub user ID: {status.userId ?? 'unknown'}
                  </Text>
                ) : (
                  <Text style={[shared.mutedText, { marginTop: 4 }]}>
                    Connect GitHub on the BeraHost website — connecting is an OAuth web flow
                    and cannot happen inside this app. No token is ever handled here.
                  </Text>
                )}
                <Pressable
                  onPress={() => Linking.openURL(`${hostUrl}/github`)}
                  style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
                >
                  <Text style={shared.outlineButtonText}>Open BeraHost website to connect</Text>
                </Pressable>
                {status.connected ? (
                  <NoteCard text="Disconnecting is also a website action — the disconnect endpoint is session-only." />
                ) : null}
              </View>
            ) : null}
            {reposError ? <ErrCard message={reposError} /> : null}
            {status?.connected ? (
              <Text style={shared.sectionTitle}>Repositories</Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          loading || !status?.connected ? null : (
            <EmptyState title="No repositories" body="GitHub returned no repositories for this account." />
          )
        }
        renderItem={({ item }) => (
          <View style={[shared.card, { marginBottom: 10 }]}>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>
              {item.fullName}
            </Text>
            <Text style={[shared.mutedText, { marginTop: 4 }]} numberOfLines={2}>
              {item.description ?? 'No description.'}
            </Text>
            <Text style={[shared.mutedText, { marginTop: 4 }]}>
              {item.private ? 'Private' : 'Public'} · Default branch: {item.defaultBranch}
            </Text>
            {branches[item.fullName] ? (
              <Text style={[shared.mutedText, { marginTop: 6 }]}>
                Branches: {branches[item.fullName].join(', ') || 'none returned'}
              </Text>
            ) : (
              <Pressable onPress={() => loadBranches(item)} style={[shared.outlineButton, { marginTop: 10, alignSelf: 'flex-start' }]}>
                <Text style={shared.outlineButtonText}>Show branches</Text>
              </Pressable>
            )}
          </View>
        )}
      />
    </View>
  );
}
