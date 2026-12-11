import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrCard, Field, NoteCard } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { ApiError, type PaymentRecord } from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

const PLANS = ['starter', 'silver', 'gold'] as const;

export default function PaymentsScreen() {
  const { client } = useSession();
  const [history, setHistory] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<string>('starter');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [txnId, setTxnId] = useState<number | null>(null);
  const [txnStatus, setTxnStatus] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setHistory(await client.listPayments());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load payment history.');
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

  async function subscribe() {
    if (!phone.trim()) {
      setResult('Enter the M-Pesa phone number to charge.');
      return;
    }
    setBusy(true);
    setResult(null);
    setTxnId(null);
    setTxnStatus(null);
    try {
      const r = await client.subscribePayment({ plan, phone: phone.trim() });
      setResult(
        `${r.message} Transaction ID: ${r.transactionId ?? 'unknown'}. This only means the ` +
          `payment was INITIATED — it is not complete until the status check says "success".`,
      );
      setTxnId(r.transactionId);
    } catch (e) {
      setResult(e instanceof ApiError ? e.message : 'Could not start the payment.');
    } finally {
      setBusy(false);
    }
  }

  async function checkStatus() {
    if (!txnId) return;
    setChecking(true);
    try {
      const s = await client.paymentStatus(txnId);
      setTxnStatus(`Transaction ${s.id}: ${s.status} · ${s.package ?? ''} · KES ${s.amountKes ?? '?'}`);
      if (s.status === 'success') await load();
    } catch (e) {
      setTxnStatus(e instanceof ApiError ? e.message : 'Status check failed.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <View style={shared.screen}>
      <FlatList
        data={history}
        keyExtractor={(p) => String(p.id)}
        contentContainerStyle={shared.scroll}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <Text style={shared.heading}>Payments</Text>
            <Text style={shared.subheading}>
              Payment history from GET /api/payments/history — only the fields the API returns
              (amount, package, date, status).
            </Text>
            {error ? <ErrCard message={error} onRetry={load} /> : null}

            <Text style={shared.sectionTitle}>Subscribe (PayHero / M-Pesa)</Text>
            <Text style={[shared.label]}>Plan</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {PLANS.map((p) => (
                <Pressable
                  key={p}
                  onPress={() => setPlan(p)}
                  style={[
                    shared.outlineButton,
                    { borderColor: plan === p ? colors.red : colors.border },
                  ]}
                >
                  <Text style={shared.outlineButtonText}>{p}</Text>
                </Pressable>
              ))}
            </View>
            <Field
              label="M-Pesa phone number"
              value={phone}
              onChangeText={setPhone}
              placeholder="254712345678"
              keyboardType="phone-pad"
            />
            <Text style={[shared.mutedText, { marginTop: 6 }]}>
              Needs the payments scope. The server sends an M-Pesa prompt to this number.
            </Text>
            {result ? <NoteCard text={result} /> : null}
            {txnStatus ? <NoteCard text={txnStatus} /> : null}
            <Pressable
              onPress={subscribe}
              disabled={busy}
              style={[shared.primaryButton, { marginTop: 12, opacity: busy ? 0.6 : 1 }]}
            >
              <Text style={shared.primaryButtonText}>{busy ? 'Starting…' : 'Subscribe'}</Text>
            </Pressable>
            {txnId ? (
              <Pressable
                onPress={checkStatus}
                disabled={checking}
                style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
              >
                <Text style={shared.outlineButtonText}>
                  {checking ? 'Checking…' : 'Check payment status'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          loading ? null : (
            <EmptyState title="No payments yet" body="No payment transactions returned by the API." />
          )
        }
        renderItem={({ item }) => (
          <View style={[shared.card, { marginBottom: 10 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700', flex: 1 }}>
                KES {item.amountKes} · {item.package || 'payment'}
              </Text>
              <Text style={{ color: item.status === 'success' ? colors.green : colors.muted, fontSize: 13, fontWeight: '700' }}>
                {item.status}
              </Text>
            </View>
            <Text style={[shared.mutedText, { marginTop: 4 }]}>
              {item.createdAt ? new Date(item.createdAt).toLocaleString() : 'Date unknown'}
              {item.phone ? ` · ${item.phone}` : ''}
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
