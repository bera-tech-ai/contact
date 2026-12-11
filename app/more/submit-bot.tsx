import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrCard, Field } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { ApiError, parseEnvText, type MarketplaceSubmission } from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

const PLATFORMS = ['whatsapp', 'telegram', 'discord'] as const;

export default function SubmitBotScreen() {
  const router = useRouter();
  const { client } = useSession();
  const [subs, setSubs] = useState<MarketplaceSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [platform, setPlatform] = useState<string>('whatsapp');
  const [sessionGuideUrl, setSessionGuideUrl] = useState('');
  const [sessionPrefix, setSessionPrefix] = useState('');
  const [requiredVars, setRequiredVars] = useState('');
  const [optionalVars, setOptionalVars] = useState('');
  const [startCommand, setStartCommand] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNote, setFormNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setSubs(await client.listMarketplaceSubmissions());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load your submissions.');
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

  async function submit() {
    if (!name.trim() || !description.trim() || !repoUrl.trim()) {
      setFormError('Name, description, and repo URL are required.');
      return;
    }
    const req = parseEnvText(requiredVars);
    const opt = parseEnvText(optionalVars);
    if (req.errors.length > 0 || opt.errors.length > 0) {
      setFormError([...req.errors, ...opt.errors].join('\n'));
      return;
    }
    setBusy(true);
    setFormError(null);
    setFormNote(null);
    try {
      const r = await client.submitBot({
        name: name.trim(),
        description: description.trim(),
        repoUrl: repoUrl.trim(),
        platform,
        sessionGuideUrl: sessionGuideUrl.trim() || undefined,
        sessionPrefix: sessionPrefix.trim() || undefined,
        requiredVars: Object.keys(req.env).length > 0 ? req.env : undefined,
        optionalVars: Object.keys(opt.env).length > 0 ? opt.env : undefined,
        startCommand: startCommand.trim() || undefined,
      });
      setFormNote(r.message || 'Bot submitted for review.');
      setName('');
      setDescription('');
      setRepoUrl('');
      setSessionGuideUrl('');
      setSessionPrefix('');
      setRequiredVars('');
      setOptionalVars('');
      setStartCommand('');
      await load();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'Could not submit the bot.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={shared.screen}>
      <FlatList
        data={subs}
        keyExtractor={(s) => String(s.id)}
        contentContainerStyle={shared.scroll}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <Text style={shared.heading}>Submit a bot</Text>
            <Text style={shared.subheading}>
              Propose a bot for the BeraHost marketplace. Review takes 24–48 hours.
            </Text>
            {error ? <ErrCard message={error} onRetry={load} /> : null}

            <Field label="Bot name" value={name} onChangeText={setName} placeholder="e.g. My Bot" />
            <Field
              label="Description"
              value={description}
              onChangeText={setDescription}
              placeholder="What does it do?"
              multiline
            />
            <Field
              label="Repository URL"
              value={repoUrl}
              onChangeText={setRepoUrl}
              placeholder="https://github.com/owner/repo"
              keyboardType="url"
            />
            <Text style={[shared.label, { marginTop: 14 }]}>Platform</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {PLATFORMS.map((p) => (
                <Pressable
                  key={p}
                  onPress={() => setPlatform(p)}
                  style={[
                    shared.outlineButton,
                    { borderColor: platform === p ? colors.red : colors.border },
                  ]}
                >
                  <Text style={shared.outlineButtonText}>{p}</Text>
                </Pressable>
              ))}
            </View>
            <Field
              label="Session guide URL (optional)"
              value={sessionGuideUrl}
              onChangeText={setSessionGuideUrl}
              placeholder="https://…"
              keyboardType="url"
            />
            <Field
              label="Session prefix (optional)"
              value={sessionPrefix}
              onChangeText={setSessionPrefix}
              placeholder="e.g. MYBOT~"
            />
            <Field
              label="Required vars (optional, KEY=description per line)"
              value={requiredVars}
              onChangeText={setRequiredVars}
              placeholder="SESSION_ID=WhatsApp session"
              multiline
            />
            <Field
              label="Optional vars (optional, KEY=description per line)"
              value={optionalVars}
              onChangeText={setOptionalVars}
              placeholder="PREFIX=!"
              multiline
            />
            <Field
              label="Start command (optional)"
              value={startCommand}
              onChangeText={setStartCommand}
              placeholder="node index.js"
            />
            {formError ? <Text style={[shared.errorText, { marginTop: 12 }]}>{formError}</Text> : null}
            {formNote ? (
              <Text style={{ color: colors.green, fontSize: 14, marginTop: 12 }}>{formNote}</Text>
            ) : null}
            <Pressable
              onPress={submit}
              disabled={busy}
              style={[shared.primaryButton, { marginTop: 14, opacity: busy ? 0.6 : 1 }]}
            >
              <Text style={shared.primaryButtonText}>{busy ? 'Submitting…' : 'Submit bot'}</Text>
            </Pressable>

            <Text style={shared.sectionTitle}>Your submissions</Text>
          </View>
        }
        ListEmptyComponent={
          loading ? null : (
            <EmptyState title="No submissions" body="You have not submitted any bots yet." />
          )
        }
        renderItem={({ item }) => (
          <View style={[shared.card, { marginBottom: 10 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700', flex: 1 }}>
                {item.name}
              </Text>
              <Text
                style={{
                  color: item.status === 'approved' ? colors.green : colors.muted,
                  fontSize: 13,
                  fontWeight: '700',
                }}
              >
                {item.status}
              </Text>
            </View>
            <Text style={[shared.mutedText, { marginTop: 4 }]} numberOfLines={2}>
              {item.description}
            </Text>
            <Text style={[shared.mutedText, { marginTop: 4 }]}>
              {item.platform}
              {item.createdAt ? ` · ${new Date(item.createdAt).toLocaleDateString()}` : ''}
            </Text>
            {item.adminNote ? (
              <Text style={[shared.mutedText, { marginTop: 4 }]}>Admin note: {item.adminNote}</Text>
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
