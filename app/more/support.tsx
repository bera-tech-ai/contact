import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrCard, Field } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { StatusBadge } from '../../src/components/StatusBadge';
import { ApiError, type SupportTicket } from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

const PRIORITIES = ['low', 'medium', 'high'] as const;

export default function SupportScreen() {
  const router = useRouter();
  const { client } = useSession();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState<string>('medium');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setTickets(await client.listSupportTickets());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load support tickets.');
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

  async function create() {
    if (!subject.trim() || !message.trim()) {
      setFormError('Subject and message are required.');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const t = await client.createSupportTicket({
        subject: subject.trim(),
        message: message.trim(),
        priority,
      });
      setSubject('');
      setMessage('');
      setTickets((prev) => [t, ...prev]);
      router.push(`/more/support/${t.id}`);
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'Could not create the ticket.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={shared.screen}>
      <FlatList
        data={tickets}
        keyExtractor={(t) => String(t.id)}
        contentContainerStyle={shared.scroll}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <Text style={shared.heading}>Support</Text>
            <Text style={shared.subheading}>
              Your tickets from GET /api/support/tickets. Tap one to read and reply.
            </Text>
            {error ? <ErrCard message={error} onRetry={load} /> : null}

            <Field label="Subject" value={subject} onChangeText={setSubject} placeholder="e.g. Bot keeps crashing" />
            <Field
              label="Message"
              value={message}
              onChangeText={setMessage}
              placeholder="Describe the problem…"
              multiline
            />
            <Text style={[shared.label, { marginTop: 14 }]}>Priority</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {PRIORITIES.map((p) => (
                <Pressable
                  key={p}
                  onPress={() => setPriority(p)}
                  style={[
                    shared.outlineButton,
                    { borderColor: priority === p ? colors.red : colors.border },
                  ]}
                >
                  <Text style={shared.outlineButtonText}>{p}</Text>
                </Pressable>
              ))}
            </View>
            {formError ? <Text style={[shared.errorText, { marginTop: 12 }]}>{formError}</Text> : null}
            <Pressable
              onPress={create}
              disabled={busy}
              style={[shared.primaryButton, { marginTop: 14, opacity: busy ? 0.6 : 1 }]}
            >
              <Text style={shared.primaryButtonText}>{busy ? 'Creating…' : 'Create ticket'}</Text>
            </Pressable>
          </View>
        }
        ListEmptyComponent={
          loading ? null : (
            <EmptyState title="No tickets" body="You have not opened any support tickets yet." />
          )
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/more/support/${item.id}`)}
            style={[shared.card, { marginBottom: 10 }]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700', flex: 1 }} numberOfLines={1}>
                {item.subject}
              </Text>
              <StatusBadge status={item.status} />
            </View>
            <Text style={[shared.mutedText, { marginTop: 4 }]}>
              Priority: {item.priority}
              {item.createdAt ? ` · ${new Date(item.createdAt).toLocaleDateString()}` : ''}
            </Text>
            {item.adminReply ? (
              <Text style={[shared.mutedText, { marginTop: 4 }]} numberOfLines={2}>
                Admin: {item.adminReply}
              </Text>
            ) : null}
          </Pressable>
        )}
        ListFooterComponent={
          loading ? <ActivityIndicator color={colors.red} style={{ marginTop: 20 }} /> : null
        }
      />
    </View>
  );
}
