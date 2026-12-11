import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { ErrCard, Field, NoteCard } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { ApiError, type RedeemResult } from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

/**
 * Redeem codes (POST /redeem-codes/redeem) — API-key accessible (write
 * scope) since platform 0e4fa80. Validates AND applies in one call: the
 * grant is transactional and idempotent per user, so redeeming the same
 * code twice answers 409 "Already redeemed". The code is never stored
 * or logged by the app — the field is cleared on success.
 */
export default function RedeemScreen() {
  const { client } = useSession();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RedeemResult | null>(null);

  async function redeem() {
    const value = code.trim().toUpperCase();
    if (!value) {
      setError('Enter the redeem code.');
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await client.redeemCode(value);
      setCode('');
      setResult(r);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not redeem the code.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.scroll}>
      <Text style={shared.heading}>Redeem a code</Text>
      <Text style={shared.subheading}>
        A redeem code adds a subscription plan to your account for a set
        number of days.
      </Text>
      <View style={[shared.card, { marginTop: 16 }]}>
        <Field
          label="Redeem code"
          value={code}
          onChangeText={(v) => setCode(v.toUpperCase())}
          placeholder="Enter the code"
          autoCapitalize="characters"
        />
        <Pressable
          onPress={redeem}
          disabled={busy || !code.trim()}
          style={[shared.outlineButton, { marginTop: 14, alignSelf: 'flex-start' }]}
        >
          <Text style={shared.outlineButtonText}>
            {busy ? 'Redeeming…' : 'Redeem code'}
          </Text>
        </Pressable>
        {error ? <ErrCard message={error} /> : null}
        {result ? (
          <View style={{ marginTop: 12 }}>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>
              {result.message ?? 'Code redeemed successfully'}
            </Text>
            <Text style={[shared.mutedText, { marginTop: 4 }]}>
              Plan: {result.plan ?? 'unknown'}
              {result.expiresAt
                ? ` · active until ${new Date(result.expiresAt).toLocaleString()}`
                : ''}
            </Text>
            <Text style={[shared.mutedText, { marginTop: 4 }]}>
              Check More → Payments / Profile to confirm the new plan and
              expiry.
            </Text>
          </View>
        ) : null}
      </View>
      <NoteCard text="Each code can only be redeemed once per account. Wrong codes are rejected without telling you which part failed — after 10 wrong attempts in 10 minutes the server asks you to wait before trying again." />
    </ScrollView>
  );
}
