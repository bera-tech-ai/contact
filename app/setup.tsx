import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { EmptyState } from '../src/components/EmptyState';
import { Logo } from '../src/components/Logo';
import { shared } from '../src/components/styles';
import { ApiError, BeraHostClient, HOSTS, type HostId } from '../src/lib/api';
import { colors } from '../src/lib/theme';
import { useSession } from '../src/state/session';

/**
 * Setup gate: no key → this screen, no fake data anywhere in the app.
 * The key is validated against the selected host (GET /api/deployments)
 * before it is stored. The key value is never logged or displayed.
 */
export default function SetupScreen() {
  const { signIn } = useSession();
  const router = useRouter();
  const [hostId, setHostId] = useState<HostId>('new');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    const trimmed = key.trim();
    if (!trimmed) {
      setError('Paste your BeraHost API key first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const client = new BeraHostClient({ hostUrl: HOSTS[hostId].url, apiKey: trimmed });
      // Validate: a read-scope call. 401/403 here means the key is wrong
      // or lacks the read scope — do not store it.
      await client.listBotDeployments();
      await signIn(trimmed, hostId);
      router.replace('/(tabs)');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setError('That API key was rejected by this host (401). Check the key and the host, then try again.');
      } else if (e instanceof ApiError && e.status === 403) {
        setError('That API key does not have the read scope (403). Create a key with read access on the BeraHost dashboard.');
      } else if (e instanceof ApiError) {
        setError(e.message);
      } else {
        setError('Could not reach the host. Check your connection and try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.scroll}>
      <View style={{ marginTop: 48 }}>
        <Logo size={34} />
      </View>
      <Text style={[shared.heading, { marginTop: 28 }]}>Connect to BeraHost</Text>
      <Text style={shared.subheading}>
        Enter the API key from your BeraHost dashboard (Settings / API keys). It is stored only on
        this phone, in secure storage.
      </Text>

      <Text style={[shared.sectionTitle]}>Host</Text>
      {(Object.keys(HOSTS) as HostId[]).map((id) => (
        <Pressable
          key={id}
          onPress={() => setHostId(id)}
          style={[
            shared.card,
            { marginBottom: 10, borderColor: hostId === id ? colors.red : colors.border },
          ]}
        >
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>
            {HOSTS[id].label}
            {id === 'new' ? ' (default)' : ''}
          </Text>
          <Text style={[shared.mutedText, { marginTop: 4 }]}>{HOSTS[id].url}</Text>
          <Text style={[shared.mutedText, { marginTop: 2 }]}>{HOSTS[id].note}</Text>
        </Pressable>
      ))}

      <Text style={[shared.sectionTitle]}>API key</Text>
      <TextInput
        style={shared.input}
        value={key}
        onChangeText={(t) => {
          setKey(t);
          setError(null);
        }}
        placeholder="Paste your API key"
        placeholderTextColor={colors.faint}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Text style={[shared.mutedText, { marginTop: 8 }]}>
        The key is never shown, logged, or sent anywhere except to the host you selected above.
      </Text>

      {error ? (
        <View style={{ marginTop: 16 }}>
          <Text style={shared.errorText}>{error}</Text>
        </View>
      ) : null}

      <Pressable onPress={connect} disabled={busy} style={[shared.primaryButton, { marginTop: 24, opacity: busy ? 0.6 : 1 }]}>
        <Text style={shared.primaryButtonText}>{busy ? 'Checking…' : 'Connect'}</Text>
      </Pressable>

      <View style={{ marginTop: 24 }}>
        <EmptyState
          title="No key, no data"
          body="Until a valid key is connected, the app shows nothing — no demo deployments, no invented numbers."
        />
        <Pressable onPress={() => router.push('/login')} style={{ marginTop: 20 }}>
          <Text style={{ color: colors.muted, fontSize: 14, textAlign: 'center' }}>
            Back to log in with email and password
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
