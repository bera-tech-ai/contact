import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Field } from '../src/components/kit';
import { Logo } from '../src/components/Logo';
import { ApiError, HOSTS, type HostId } from '../src/lib/api';
import { validateSignup } from '../src/lib/authValidation';
import { colors } from '../src/lib/theme';
import { shared } from '../src/components/styles';
import { useSession } from '../src/state/session';

/**
 * Create an account (v1.1.2). POST /auth/register, then straight into
 * POST /auth/login-key so the new account is signed in with its own API
 * key — no second login needed. Server errors are shown verbatim
 * ("Email already registered", "Password must be at least 6 characters").
 * A 404 on either call means the host predates the endpoint.
 */
export default function RegisterScreen() {
  const { signUp } = useSession();
  const router = useRouter();
  const [hostId, setHostId] = useState<HostId>('new');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    const local = validateSignup({ name, email, password, confirmPassword });
    if (local) {
      setError(local);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signUp(name, email, password, hostId);
      router.replace('/(tabs)');
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        setError(
          'This host does not support creating accounts from the app yet. Create the account on the BeraHost website, then log in here.',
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
      <Text style={[shared.heading, { marginTop: 28 }]}>Create an account</Text>
      <Text style={shared.subheading}>
        One account for the website and the app. Passwords need at least 6 characters.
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
        label="Your name (optional)"
        value={name}
        onChangeText={(t) => {
          setName(t);
          setError(null);
        }}
        placeholder="e.g. Bruce Bera"
        autoCapitalize="words"
      />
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
        placeholder="At least 6 characters"
        secure
        autoCapitalize="none"
      />
      <Field
        label="Confirm password"
        value={confirmPassword}
        onChangeText={(t) => {
          setConfirmPassword(t);
          setError(null);
        }}
        placeholder="Repeat your password"
        secure
        autoCapitalize="none"
      />

      {error ? (
        <View style={{ marginTop: 16 }}>
          <Text style={shared.errorText}>{error}</Text>
        </View>
      ) : null}

      <Pressable onPress={create} disabled={busy} style={[shared.primaryButton, { marginTop: 24, opacity: busy ? 0.6 : 1 }]}>
        <Text style={shared.primaryButtonText}>{busy ? 'Creating…' : 'Create account'}</Text>
      </Pressable>

      <View style={{ marginTop: 24 }}>
        <Pressable onPress={() => router.push('/login')}>
          <Text style={{ color: colors.muted, fontSize: 14, textAlign: 'center' }}>
            Already have an account? Log in
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
