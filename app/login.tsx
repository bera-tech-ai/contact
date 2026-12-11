import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Field } from '../src/components/kit';
import { Logo } from '../src/components/Logo';
import { ApiError, HOSTS, type HostId } from '../src/lib/api';
import { validateEmail, validatePassword } from '../src/lib/authValidation';
import { colors } from '../src/lib/theme';
import { shared } from '../src/components/styles';
import { useSession } from '../src/state/session';

/**
 * Log in with email + password (v1.1.2).
 * POST /auth/login-key mints the app's API key ("BeraHost app", read +
 * write scopes) — the same credential check as the website login, no
 * session cookie involved. The key is stored only in SecureStore.
 * Server errors are shown verbatim. A 404 means the host predates the
 * login endpoint — the screen says so and points at the API-key fallback.
 */
export default function LoginScreen() {
  const { signInWithPassword } = useSession();
  const router = useRouter();
  const [hostId, setHostId] = useState<HostId>('new');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function login() {
    const local = validateEmail(email) ?? validatePassword(password);
    if (local) {
      setError(local);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signInWithPassword(email, password, hostId);
      router.replace('/(tabs)');
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        setError(
          'This host does not support password login yet (the login endpoint is missing). Use an API key instead, or ask for the host to be updated.',
        );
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
      <Text style={[shared.heading, { marginTop: 28 }]}>Log in to BeraHost</Text>
      <Text style={shared.subheading}>
        Use the same email and password as the BeraHost website. The app signs in with an API
        key created for it — your password is sent once and never stored.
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
        </Pressable>
      ))}

      <Field
        label="Email"
        value={email}
        onChangeText={(t) => {
          setEmail(t);
          setError(null);
        }}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={(t) => {
          setPassword(t);
          setError(null);
        }}
        placeholder="Your password"
        secure
        autoCapitalize="none"
      />

      {error ? (
        <View style={{ marginTop: 16 }}>
          <Text style={shared.errorText}>{error}</Text>
        </View>
      ) : null}

      <Pressable onPress={login} disabled={busy} style={[shared.primaryButton, { marginTop: 24, opacity: busy ? 0.6 : 1 }]}>
        <Text style={shared.primaryButtonText}>{busy ? 'Logging in…' : 'Log in'}</Text>
      </Pressable>

      <View style={{ marginTop: 24, gap: 12 }}>
        <Pressable onPress={() => router.push('/register')}>
          <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700', textAlign: 'center' }}>
            Create an account
          </Text>
        </Pressable>
        <Pressable onPress={() => router.push('/forgot-password')}>
          <Text style={{ color: colors.muted, fontSize: 14, textAlign: 'center' }}>
            Forgot your password?
          </Text>
        </Pressable>
        <Pressable onPress={() => router.push('/setup')}>
          <Text style={{ color: colors.muted, fontSize: 14, textAlign: 'center' }}>
            Use an API key instead
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
