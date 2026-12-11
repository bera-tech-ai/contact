import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { Copyable, ErrCard, Field, NoteCard, UsageBar } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { ApiError, type ReferralInfo } from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

/**
 * Referrals — GET /referrals/my + POST /referrals/apply + reward claiming.
 * API-key accessible since platform 0e4fa80; claiming
 * (POST /referrals/rewards/:id/claim) accepts an API key with write scope
 * since the v1.1.2 platform widening.
 */
export default function ReferralsScreen() {
  const { client } = useSession();
  const [info, setInfo] = useState<ReferralInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setInfo(await client.getMyReferrals());
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : 'Could not load referrals.',
      );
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

  async function apply() {
    if (!code.trim()) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await client.applyReferral(code.trim().toUpperCase());
      setNote(r.message);
      setCode('');
      await load();
    } catch (e) {
      setNote(
        e instanceof ApiError ? e.message : 'Could not apply the code.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function claim(rewardId: number) {
    setBusy(true);
    setNote(null);
    try {
      const r = await client.claimReferralReward(rewardId);
      setNote(
        `Reward claimed: ${r.plan}${r.expiresAt ? ` until ${new Date(r.expiresAt).toLocaleDateString()}` : ''}.`,
      );
      await load();
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : 'Could not claim the reward.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.scroll}>
      <Text style={shared.heading}>Referrals</Text>
      <Text style={shared.subheading}>
        Your referral code, progress toward a reward, and earned rewards.
      </Text>

      {loading ? (
        <ActivityIndicator color={colors.red} size="large" style={{ marginTop: 40 }} />
      ) : error ? (
        <ErrCard message={error} onRetry={load} />
      ) : info ? (
        <>
          <View style={[shared.card, { marginTop: 16 }]}>
            {info.referralCode ? (
              <Copyable label="Your referral code" value={info.referralCode} mono />
            ) : (
              <Text style={shared.mutedText}>No referral code returned by the API.</Text>
            )}
            <Text style={[shared.mutedText, { marginTop: 12 }]}>
              {info.totalReferrals} referral{info.totalReferrals === 1 ? '' : 's'} ·{' '}
              {info.qualifiedReferrals} qualified
            </Text>
            {info.program ? (
              <>
                <UsageBar
                  label={`Progress toward ${info.program.rewardPlan} reward (${info.program.rewardDurationDays} days)`}
                  used={info.progressTowardReward}
                  max={info.program.referralsRequired}
                />
                <Text style={[shared.mutedText, { marginTop: 6 }]}>
                  {info.program.referralsRequired} qualified referrals earn{' '}
                  {info.program.rewardPlan} for {info.program.rewardDurationDays} days
                  {info.program.enabled ? '' : ' (program currently disabled)'}.
                </Text>
              </>
            ) : null}
          </View>

          <Text style={shared.sectionTitle}>Rewards</Text>
          {info.rewards.length === 0 ? (
            <Text style={shared.mutedText}>No rewards yet.</Text>
          ) : (
            info.rewards.map((r) => (
              <View key={r.id} style={[shared.card, { marginBottom: 10 }]}>
                <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>
                  {r.plan} · {r.durationDays} days · {r.status}
                </Text>
                <Text style={[shared.mutedText, { marginTop: 4 }]}>
                  Earned {r.createdAt ? new Date(r.createdAt).toLocaleDateString() : 'unknown'}
                  {r.claimedAt ? ` · Claimed ${new Date(r.claimedAt).toLocaleDateString()}` : ''}
                </Text>
                {r.status === 'available' ? (
                  <Pressable
                    onPress={() => claim(r.id)}
                    disabled={busy}
                    style={[shared.primaryButton, { marginTop: 10, paddingVertical: 12, opacity: busy ? 0.6 : 1 }]}
                  >
                    <Text style={shared.primaryButtonText}>{busy ? 'Claiming…' : 'Claim reward'}</Text>
                  </Pressable>
                ) : null}
              </View>
            ))
          )}
        </>
      ) : null}

      <Field
        label="Apply someone else's referral code"
        value={code}
        onChangeText={setCode}
        placeholder="e.g. A1B2C3"
        autoCapitalize="characters"
      />
      <Pressable
        onPress={apply}
        disabled={busy || !code.trim()}
        style={[shared.primaryButton, { marginTop: 12, opacity: busy || !code.trim() ? 0.6 : 1 }]}
      >
        <Text style={shared.primaryButtonText}>{busy ? 'Applying…' : 'Apply code'}</Text>
      </Pressable>
      {note ? <NoteCard text={note} /> : null}
      <Text style={[shared.mutedText, { marginTop: 16, textAlign: 'center' }]}>
        Claiming uses POST /referrals/rewards/:id/claim with your API key.
      </Text>
    </ScrollView>
  );
}
