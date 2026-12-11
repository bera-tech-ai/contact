import { useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { EmptyState } from '../../../src/components/EmptyState';
import { ErrCard, Field } from '../../../src/components/kit';
import { shared } from '../../../src/components/styles';
import { StatusBadge } from '../../../src/components/StatusBadge';
import { ApiError, type SupportTicket, type TicketMessage } from '../../../src/lib/api';
import { colors } from '../../../src/lib/theme';
import { useSession } from '../../../src/state/session';

/** Ticket detail — GET/POST /support/tickets/{id}/messages (support.ts:60,94). */
export default function TicketDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ticketId = Number(id);
  const { client } = useSession();
  const [ticket, setTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await client.getSupportTicketMessages(ticketId);
      setTicket(r.ticket);
      setMessages(r.messages);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load this ticket.');
    } finally {
      setLoading(false);
    }
  }, [client, ticketId]);

  useEffect(() => {
    load();
  }, [load]);

  async function send() {
    if (!reply.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const m = await client.postSupportTicketMessage(ticketId, reply.trim());
      setMessages((prev) => [...prev, m]);
      setReply('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send the reply.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <View style={[shared.screen, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.red} size="large" />
      </View>
    );
  }

  if (error && !ticket) {
    return (
      <View style={shared.screen}>
        <View style={{ padding: 16 }}>
          <ErrCard message={error} onRetry={load} />
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.scroll}>
      <View style={shared.row}>
        <Text style={[shared.heading, { flex: 1 }]}>{ticket?.subject ?? `Ticket #${ticketId}`}</Text>
        {ticket ? <StatusBadge status={ticket.status} /> : null}
      </View>
      <Text style={shared.subheading}>
        Priority: {ticket?.priority ?? '—'}
        {ticket?.createdAt ? ` · Opened ${new Date(ticket.createdAt).toLocaleDateString()}` : ''}
        {ticket?.closedAt ? ` · Closed ${new Date(ticket.closedAt).toLocaleDateString()}` : ''}
      </Text>
      {error ? <ErrCard message={error} /> : null}

      {messages.length === 0 ? (
        <View style={{ marginTop: 16 }}>
          <EmptyState title="No messages yet" body="No replies on this ticket yet." />
        </View>
      ) : (
        <View style={{ marginTop: 16 }}>
          {messages.map((m) => (
            <View
              key={m.id}
              style={[
                shared.card,
                {
                  marginBottom: 10,
                  borderColor: m.isAdmin ? colors.red : colors.border,
                  marginLeft: m.isAdmin ? 0 : 24,
                  marginRight: m.isAdmin ? 24 : 0,
                },
              ]}
            >
              <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>{m.message}</Text>
              <Text style={[shared.mutedText, { marginTop: 6 }]}>
                {m.isAdmin ? 'Support' : 'You'}
                {m.createdAt ? ` · ${new Date(m.createdAt).toLocaleString()}` : ''}
              </Text>
            </View>
          ))}
        </View>
      )}

      <Field
        label="Reply"
        value={reply}
        onChangeText={setReply}
        placeholder="Write a reply…"
        multiline
      />
      <Pressable
        onPress={send}
        disabled={busy || !reply.trim()}
        style={[shared.primaryButton, { marginTop: 12, opacity: busy || !reply.trim() ? 0.6 : 1 }]}
      >
        <Text style={shared.primaryButtonText}>{busy ? 'Sending…' : 'Send reply'}</Text>
      </Pressable>
    </ScrollView>
  );
}
