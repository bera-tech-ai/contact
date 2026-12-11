import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Field, NoteCard } from '../src/components/kit';
import { Logo } from '../src/components/Logo';
import { ApiError, BeraHostClient, HOSTS, type HostId } from '../src/lib/api';
import { validateEmail, validatePassword } from '../src/lib/authValidation';
import { colors } from '../src/lib/theme';
import { shared } from '../src/components/styles';

/**
 * Forgot password (v1.1.2) — the website's own reset flow, in the app:
 * POST /auth/otp/forgot-password sends a one-time code to the WhatsApp
 * number saved on the account, then POST /auth/otp/reset-password sets
 * the new password. There is no email-based reset on BeraHost — the code
 * only ever goes to the account's saved WhatsApp number. Server messages
 * are shown verbatim, including the deliberately vague reply when no
 * account or phone exists.
 */
export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [hostId, setHostId] = useState<HostId>('new');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [step, setStep] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  function client() {
    return new BeraHostClient({ hostUrl: HOSTS[hostId].url });
  }

  async function sendOtp() {
    const local = validateEmail(email);
    if (local) {
      setError(local);
      return;
    }
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const r = await client().requestPasswordResetOtp(email.trim());
      setNote(r.message);
      setStep(2);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not reach the host.');
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    const local = validatePassword(newPassword);
    if (local) {
      setError(local);
      return;
    }
    if (!otp.trim()) {
      setError('Enter the code sent to your WhatsApp number.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await client().resetPasswordWithOtp({
        email: email.trim(),
        otp: otp.trim(),
        newPassword,
      });
      setNote(r.message);
      router.replace('/login');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not reach the host.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.scroll}>
      <View style={{ marginTop: 48 }}>
        <Logo size={34} />
      </View>
      <Text style={[shared.heading, { marginTop: 28 }]}>Reset your password</Text>
      <Text style={shared.subheading}>
        A one-time code is sent to the WhatsApp number saved on your account — there is no
        email reset on BeraHost.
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

      {step === 2 ? (
        <>
          <Field
            label="One-time code (WhatsApp)"
            value={otp}
            onChangeText={(t) => {
              setOtp(t);
              setError(null);
            }}
            placeholder="6-digit code"
            keyboardType="numeric"
          />
          <Field
            label="New password"
            value={newPassword}
            onChangeText={(t) => {
              setNewPassword(t);
              setError(null);
            }}
            placeholder="At least 6 characters"
            secure
            autoCapitalize="none"
          />
        </>
      ) : null}

      {note ? <NoteCard text={note} /> : null}
      {error ? (
        <View style={{ marginTop: 16 }}>
          <Text style={shared.errorText}>{error}</Text>
        </View>
      ) : null}

      <Pressable
        onPress={step === 1 ? sendOtp : reset}
        disabled={busy}
        style={[shared.primaryButton, { marginTop: 24, opacity: busy ? 0.6 : 1 }]}
      >
        <Text style={shared.primaryButtonText}>
          {busy ? 'Working…' : step === 1 ? 'Send code' : 'Reset password'}
        </Text>
      </Pressable>

      <View style={{ marginTop: 24 }}>
        <Pressable onPress={() => router.push('/login')}>
          <Text style={{ color: colors.muted, fontSize: 14, textAlign: 'center' }}>
            Back to log in
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
