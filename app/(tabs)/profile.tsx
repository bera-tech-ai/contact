import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { shared } from '../../src/components/styles';
import { UsageBar } from '../../src/components/kit';
import { useDeployments } from '../../src/state/useDeployments';
import {
  ApiError,
  HOSTS,
  type HostId,
  type PlatformStatus,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

export default function ProfileScreen() {
  const { client, hostId, hostUrl, switchHost, signOut, apiKey, user } = useSession();
  const router = useRouter();
  const [sub, setSub] = useState<SubscriptionStatus | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [platform, setPlatform] = useState<PlatformStatus | null>(null);
  const { deployments } = useDeployments();
  const botsUsed = deployments.filter((d) => d.kind === 'bot').length;
  const webUsed = deployments.filter((d) => d.kind === 'web').length;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!apiKey) return;
    try {
      const [s, p, plat] = await Promise.all([
        client.subscriptionStatus(),
        client.listPlans(),
        client.platformStatus(),
      ]);
      setSub(s);
      setPlans(p);
      setPlatform(plat);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load account info.');
    } finally {
      setLoading(false);
    }
  }, [client, apiKey]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load]),
  );

  function confirmSignOut() {
    Alert.alert('Sign out', 'This clears the saved login from this phone. You will need to log in again to reconnect.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          await signOut();
          router.replace('/login');
        },
      },
    ]);
  }

  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.scroll}>
      <Text style={shared.heading}>Profile</Text>
      <Text style={shared.subheading}>Host, plan, and connection for this device.</Text>

      {loading ? (
        <ActivityIndicator color={colors.red} size="large" style={{ marginTop: 40 }} />
      ) : (
        <>
          {error ? (
            <View style={[shared.card, { marginTop: 16 }]}>
              <Text style={shared.errorText}>{error}</Text>
            </View>
          ) : null}

          <Text style={shared.sectionTitle}>Account</Text>
          <View style={shared.card}>
            {user ? (
              <>
                {user.displayName ? (
                  <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>{user.displayName}</Text>
                ) : null}
                <Text style={[shared.mutedText, { marginTop: 4 }]}>{user.email}</Text>
                <Text style={[shared.mutedText, { marginTop: 4 }]}>
                  Signed in with email and password — the app uses its own API key, stored only on
                  this phone.
                </Text>
              </>
            ) : (
              <Text style={shared.mutedText}>
                Signed in with a manually pasted API key — no account is attached. Log in with
                email and password to attach your account.
              </Text>
            )}
          </View>

          <Text style={shared.sectionTitle}>Host</Text>
          {(Object.keys(HOSTS) as HostId[]).map((id) => (
            <Pressable
              key={id}
              onPress={() => switchHost(id)}
              style={[
                shared.card,
                { marginBottom: 10, borderColor: hostId === id ? colors.red : colors.border },
              ]}
            >
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>
                {HOSTS[id].label}
                {hostId === id ? ' · Connected' : ''}
              </Text>
              <Text style={[shared.mutedText, { marginTop: 4 }]}>{HOSTS[id].url}</Text>
            </Pressable>
          ))}
          <Text style={shared.mutedText}>Currently connected to: {hostUrl}</Text>

          <Text style={shared.sectionTitle}>Subscription</Text>
          <View style={shared.card}>
            {sub ? (
              <>
                <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>
                  {sub.planDetails?.name ?? sub.plan}
                </Text>
                <Text style={[shared.mutedText, { marginTop: 6 }]}>
                  Status: {sub.isActive ? 'Active' : 'Not active'}
                  {sub.expiresAt ? ` · Expires ${new Date(sub.expiresAt).toLocaleDateString()}` : ''}
                </Text>
                {sub.planDetails ? (
                  <>
                    <Text style={[shared.mutedText, { marginTop: 4 }]}>
                      {sub.planDetails.maxBots} bots · {sub.planDetails.maxWebApps} web apps ·
                      KES {sub.planDetails.priceKes}/mo
                    </Text>
                    <UsageBar label="Bots used" used={botsUsed} max={sub.planDetails.maxBots} />
                    <UsageBar label="Web apps used" used={webUsed} max={sub.planDetails.maxWebApps} />
                  </>
                ) : null}
                {!sub.isActive ? (
                  <Text style={[shared.mutedText, { marginTop: 8 }]}>
                    Deploying needs an active subscription. Renewal / checkout happens on the
                    BeraHost website — the API offers no in-app subscribe (POST
                    /subscriptions/subscribe returns 410).
                  </Text>
                ) : null}
              </>
            ) : (
              <Text style={shared.mutedText}>Subscription status not available.</Text>
            )}
          </View>

          {plans.length > 0 ? (
            <>
              <Text style={shared.sectionTitle}>Plans</Text>
              {plans.map((p) => (
                <View key={p.id} style={[shared.card, { marginBottom: 10 }]}>
                  <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>
                    {p.name} · KES {p.priceKes}/mo
                  </Text>
                  <Text style={[shared.mutedText, { marginTop: 4 }]}>
                    {(p.features ?? []).join(' · ') || 'No features listed.'}
                  </Text>
                </View>
              ))}
            </>
          ) : null}

          <Pressable
            onPress={() => router.push('/more/payments')}
            style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
          >
            <Text style={shared.outlineButtonText}>Payments & subscribe</Text>
          </Pressable>

          <Text style={shared.sectionTitle}>Platform status</Text>
          <View style={shared.card}>
            {platform ? (
              platform.services.map((s) => (
                <View key={s.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
                  <Text style={{ color: colors.text, fontSize: 14 }}>{s.name}</Text>
                  <Text style={{ color: s.status === 'operational' ? colors.green : colors.muted, fontSize: 14, fontWeight: '700' }}>
                    {s.status.replace('_', ' ')}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={shared.mutedText}>Platform status not available.</Text>
            )}
          </View>

          <Pressable onPress={confirmSignOut} style={[shared.dangerButton, { marginTop: 28 }]}>
            <Text style={shared.dangerButtonText}>Sign out</Text>
          </Pressable>
          <Text style={[shared.mutedText, { marginTop: 16, textAlign: 'center' }]}>
            BeraHost app v1.1.2 · Not phone-verified yet.
          </Text>
        </>
      )}
    </ScrollView>
  );
}
