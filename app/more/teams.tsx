import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { Copyable, ErrCard, Field, NoteCard } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { ApiError, type Team } from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

export default function TeamsScreen() {
  const { client } = useSession();
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNote, setFormNote] = useState<string | null>(null);
  const [newInvite, setNewInvite] = useState<{ team: string; code: string } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setTeams(await client.listTeams());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load teams.');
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
    if (!name.trim()) {
      setFormError('Team name is required.');
      return;
    }
    setBusy(true);
    setFormError(null);
    setFormNote(null);
    try {
      const t = await client.createTeam(name.trim());
      setName('');
      if (t.inviteCode) setNewInvite({ team: t.name, code: t.inviteCode });
      setFormNote(t.message || 'Team created.');
      await load();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'Could not create the team.');
    } finally {
      setBusy(false);
    }
  }

  async function join() {
    if (!inviteCode.trim()) {
      setFormError('Invite code is required.');
      return;
    }
    setBusy(true);
    setFormError(null);
    setFormNote(null);
    try {
      const r = await client.joinTeam(inviteCode.trim().toUpperCase());
      setInviteCode('');
      setFormNote(r.message);
      await load();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'Could not join the team.');
    } finally {
      setBusy(false);
    }
  }

  function confirmRemove(team: Team, memberId: number, label: string) {
    Alert.alert('Remove member?', `"${label}" will lose access to team "${team.name}".`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await client.removeTeamMember(team.id, memberId);
            await load();
          } catch (e) {
            setError(e instanceof ApiError ? e.message : 'Remove failed.');
          }
        },
      },
    ]);
  }

  async function regenerate(team: Team) {
    try {
      const r = await client.regenerateTeamInvite(team.id);
      if (r.inviteCode) setNewInvite({ team: team.name, code: r.inviteCode });
      setFormNote(r.message || 'Invite code regenerated.');
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not regenerate the invite code.');
    }
  }

  return (
    <View style={shared.screen}>
      <FlatList
        data={teams}
        keyExtractor={(t) => String(t.id)}
        contentContainerStyle={shared.scroll}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <Text style={shared.heading}>Teams</Text>
            <Text style={shared.subheading}>
              Teams you own or belong to, from GET /api/teams.
            </Text>
            {error ? <ErrCard message={error} onRetry={load} /> : null}
            {newInvite ? (
              <View style={[shared.card, { marginTop: 16, borderColor: colors.red }]}>
                <Text style={{ color: colors.text, fontSize: 15, fontWeight: '800' }}>
                  Invite code for “{newInvite.team}”
                </Text>
                <Text style={[shared.mutedText, { marginTop: 4 }]}>
                  Share it once — the API does not return invite codes on the teams list for
                  API-key requests.
                </Text>
                <Copyable label="Invite code" value={newInvite.code} mono />
              </View>
            ) : null}

            <Field label="Create a team" value={name} onChangeText={setName} placeholder="Team name" />
            <Pressable
              onPress={create}
              disabled={busy}
              style={[shared.primaryButton, { marginTop: 12, opacity: busy ? 0.6 : 1 }]}
            >
              <Text style={shared.primaryButtonText}>{busy ? 'Creating…' : 'Create team'}</Text>
            </Pressable>

            <Field
              label="Join a team (invite code)"
              value={inviteCode}
              onChangeText={setInviteCode}
              placeholder="e.g. A1B2C3D4E5F6"
              autoCapitalize="characters"
            />
            <Pressable
              onPress={join}
              disabled={busy}
              style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
            >
              <Text style={shared.outlineButtonText}>{busy ? 'Joining…' : 'Join team'}</Text>
            </Pressable>
            {formError ? <Text style={[shared.errorText, { marginTop: 12 }]}>{formError}</Text> : null}
            {formNote ? <NoteCard text={formNote} /> : null}
            <NoteCard text="Only the team owner can remove members or regenerate the invite code — the server answers 403 otherwise. Member emails are not returned to API-key requests." />
          </View>
        }
        ListEmptyComponent={
          loading ? null : (
            <EmptyState title="No teams" body="Create a team above or join one with an invite code." />
          )
        }
        renderItem={({ item }) => (
          <View style={[shared.card, { marginBottom: 10 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700', flex: 1 }}>
                {item.name}
              </Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                {item.isOwner ? 'Owner' : 'Member'}
              </Text>
            </View>
            <Text style={[shared.mutedText, { marginTop: 6 }]}>
              {item.members.length} member{item.members.length === 1 ? '' : 's'}
            </Text>
            {item.members.map((m) => (
              <View
                key={m.id}
                style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}
              >
                <Text style={{ color: colors.text, fontSize: 14, flex: 1 }}>
                  {m.email ?? `User #${m.userId}`} · {m.role}
                </Text>
                {item.isOwner ? (
                  <Pressable onPress={() => confirmRemove(item, m.id, m.email ?? `User #${m.userId}`)}>
                    <Text style={{ color: colors.red, fontSize: 13, fontWeight: '700' }}>Remove</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
            {item.isOwner ? (
              <Pressable onPress={() => regenerate(item)} style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}>
                <Text style={shared.outlineButtonText}>Regenerate invite code</Text>
              </Pressable>
            ) : null}
          </View>
        )}
        ListFooterComponent={
          loading ? <ActivityIndicator color={colors.red} style={{ marginTop: 20 }} /> : null
        }
      />
    </View>
  );
}
