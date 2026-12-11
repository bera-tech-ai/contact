import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { Copyable, ErrCard, Field, NoteCard } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { ApiError, type ApiKey, type CreatedApiKey } from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

const SCOPES = ['read', 'write', 'payments'] as const;

export default function ApiKeysScreen() {
  const router = useRouter();
  const { client, apiKey: currentKey } = useSession();
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<string[]>(['read']);
  const [created, setCreated] = useState<CreatedApiKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setKeys(await client.listApiKeys());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load API keys.');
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

  function toggleScope(s: string) {
    setScopes((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  }

  async function create() {
    if (name.trim().length < 3) {
      setFormError('Key name must be between 3 and 100 characters.');
      return;
    }
    if (scopes.length === 0) {
      setFormError('Choose at least one scope.');
      return;
    }
    setBusy(true);
    setFormError(null);
    setCreated(null);
    try {
      const k = await client.createApiKey({ name: name.trim(), scopes });
      setCreated(k);
      setName('');
      setScopes(['read']);
      await load();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'Could not create the key.');
    } finally {
      setBusy(false);
    }
  }

  function confirmRevoke(k: ApiKey) {
    Alert.alert(
      'Revoke API key?',
      `"${k.name}" will stop working immediately. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: async () => {
            try {
              await client.revokeApiKey(k.id);
              await load();
            } catch (e) {
              setError(e instanceof ApiError ? e.message : 'Revoke failed.');
            }
          },
        },
      ],
    );
  }

  return (
    <View style={shared.screen}>
      <FlatList
        data={keys}
        keyExtractor={(k) => String(k.id)}
        contentContainerStyle={shared.scroll}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <Text style={shared.heading}>API Keys</Text>
            <Text style={shared.subheading}>
              Keys for this account from GET /api/api-keys. Only the fields the API returns are
              shown — the secret itself is never listed.
            </Text>
            {error ? <ErrCard message={error} onRetry={load} /> : null}

            {created ? (
              <View style={[shared.card, { marginTop: 16, borderColor: colors.red }]}>
                <Text style={{ color: colors.text, fontSize: 15, fontWeight: '800' }}>
                  Key created — copy it now
                </Text>
                <Text style={[shared.errorText, { marginTop: 6 }]}>
                  This secret is shown ONCE. It will never be shown again — only its hash is
                  stored on the server. Save it somewhere safe before leaving this screen.
                </Text>
                <Copyable label="Secret key" value={created.key} mono />
                <Text style={[shared.mutedText, { marginTop: 8 }]}>
                  Name: {created.name} · Scopes: {created.scopes.join(', ')}
                </Text>
              </View>
            ) : null}

            <Field
              label="New key name"
              value={name}
              onChangeText={setName}
              placeholder="e.g. My phone"
            />
            <Text style={[shared.label, { marginTop: 14 }]}>Scopes</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {SCOPES.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => toggleScope(s)}
                  style={[
                    shared.outlineButton,
                    { borderColor: scopes.includes(s) ? colors.red : colors.border },
                  ]}
                >
                  <Text style={shared.outlineButtonText}>{s}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={[shared.mutedText, { marginTop: 8 }]}>
              A key cannot be created with broader scopes than the key this app is signed in
              with — the server answers 403 otherwise.
            </Text>
            {formError ? <Text style={[shared.errorText, { marginTop: 12 }]}>{formError}</Text> : null}
            <Pressable
              onPress={create}
              disabled={busy}
              style={[shared.primaryButton, { marginTop: 14, opacity: busy ? 0.6 : 1 }]}
            >
              <Text style={shared.primaryButtonText}>{busy ? 'Creating…' : 'Create key'}</Text>
            </Pressable>
            <NoteCard text="This screen never prints the key you signed in with. Revoking the key this app uses will sign you out — reconnect with a different key afterwards." />
          </View>
        }
        ListEmptyComponent={
          loading ? null : (
            <EmptyState title="No API keys" body="Create your first key above." />
          )
        }
        renderItem={({ item }) => (
          <View style={[shared.card, { marginBottom: 10 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700', flex: 1 }}>
                {item.name}
              </Text>
              <Pressable onPress={() => confirmRevoke(item)}>
                <Text style={{ color: colors.red, fontSize: 13, fontWeight: '800' }}>Revoke</Text>
              </Pressable>
            </View>
            <Text style={[shared.mutedText, { marginTop: 4 }]}>
              Scopes: {item.scopes.join(', ') || 'none'}
            </Text>
            <Text style={[shared.mutedText, { marginTop: 2 }]}>
              Created {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'unknown'}
              {item.lastUsed
                ? ` · Last used ${new Date(item.lastUsed).toLocaleDateString()}`
                : ' · Never used'}
              {item.expiresAt ? ` · Expires ${new Date(item.expiresAt).toLocaleDateString()}` : ''}
            </Text>
          </View>
        )}
        ListFooterComponent={
          loading ? <ActivityIndicator color={colors.red} style={{ marginTop: 20 }} /> : null
        }
      />
    </View>
  );
}
