import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrCard, Field, NoteCard } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { ApiError, type GithubRepo, type GithubStatus } from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

export default function GithubScreen() {
  const { client } = useSession();
  const [status, setStatus] = useState<GithubStatus | null>(null);
  const [repos, setRepos] = useState<GithubRepo[]>([]);
  const [branches, setBranches] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reposError, setReposError] = useState<string | null>(null);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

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
      } else {
        setRepos([]);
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

  async function connect() {
    const value = token.trim();
    if (value.length < 20 || /\s/.test(value)) {
      setError('That does not look like a GitHub token. Paste the whole token with no spaces.');
      return;
    }
    setBusy('Connecting…');
    setError(null);
    setNote(null);
    try {
      // The token is sent once over HTTPS; the server verifies it against
      // GitHub and stores it encrypted. It is never stored in this app —
      // the field is cleared on success.
      const s = await client.connectGithubWithToken(value);
      setToken('');
      setStatus(s);
      setNote(`Connected as ${s.login ?? 'GitHub user'}.`);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not connect GitHub.');
    } finally {
      setBusy(null);
    }
  }

  function confirmDisconnect() {
    Alert.alert(
      'Disconnect GitHub',
      'This removes the GitHub link from your BeraHost account, detaches webhooks, and revokes the stored token where possible. Deployments already made keep working, but new GitHub deploys will need a fresh connection.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: async () => {
            setBusy('Disconnecting…');
            setError(null);
            setNote(null);
            try {
              const r = await client.disconnectGithub();
              setNote(r.message);
              setBranches({});
              await load();
            } catch (e) {
              setError(e instanceof ApiError ? e.message : 'Could not disconnect GitHub.');
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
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
                  <>
                    <Text style={[shared.mutedText, { marginTop: 4 }]}>
                      Method: {status.method ?? 'unknown'} · GitHub user ID: {status.userId ?? 'unknown'}
                    </Text>
                    {note ? (
                      <Text style={[shared.mutedText, { marginTop: 8 }]}>{note}</Text>
                    ) : null}
                    <Pressable
                      onPress={confirmDisconnect}
                      disabled={!!busy}
                      style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
                    >
                      <Text style={shared.outlineButtonText}>
                        {busy === 'Disconnecting…' ? 'Disconnecting…' : 'Disconnect GitHub'}
                      </Text>
                    </Pressable>
                  </>
                ) : (
                  <>
                    <Text style={[shared.mutedText, { marginTop: 4 }]}>
                      Paste a GitHub personal access token to connect. The
                      server checks it with GitHub and stores it encrypted —
                      the token is never stored in this app and is never shown
                      again.
                    </Text>
                    <Field
                      label="GitHub personal access token"
                      value={token}
                      onChangeText={setToken}
                      placeholder="ghp_… or github_pat_…"
                      secure
                    />
                    <Text style={[shared.mutedText, { marginTop: 6 }]}>
                      Create one at github.com → Settings → Developer settings
                      → Personal access tokens. A fine-grained token with
                      repository access is enough; revoke it on GitHub any
                      time to cut access.
                    </Text>
                    <Pressable
                      onPress={connect}
                      disabled={!!busy || !token.trim()}
                      style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
                    >
                      <Text style={shared.outlineButtonText}>
                        {busy === 'Connecting…' ? 'Connecting…' : 'Connect GitHub'}
                      </Text>
                    </Pressable>
                    {note ? (
                      <Text style={[shared.mutedText, { marginTop: 8 }]}>{note}</Text>
                    ) : null}
                  </>
                )}
              </View>
            ) : null}
            {status?.connected ? (
              <NoteCard text="OAuth web sign-in is still a website flow — this app connects with a personal access token instead, which the server stores the same encrypted way." />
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
