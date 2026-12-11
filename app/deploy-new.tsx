import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { shared } from '../src/components/styles';
import { ToggleField } from '../src/components/ToggleField';
import {
  ApiError,
  deploymentName,
  envVarsFromFieldValues,
  isSecretVar,
  mergeEnvFields,
  parseEnvText,
  validateEnvFields,
  varMeta,
  type AnyDeployment,
  type Bot,
} from '../src/lib/api';
import { colors } from '../src/lib/theme';
import { useSession } from '../src/state/session';

/**
 * Deploy new.
 * - Bot: POST /api/deployments {botId, envVars, customName} — the bot is
 *   picked from the public GET /api/bots template list. Requires an
 *   active subscription (the server answers 402 without one).
 * - Web: POST /api/web-deployments {repoUrl, branch, customName, envVars}
 *   — created with status "queued"; the build then runs on the server.
 * After submit the new deployment's live status is shown and polled.
 */
export default function DeployNewScreen() {
  const { client } = useSession();
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string; botId?: string }>();
  const [kind, setKind] = useState<'bot' | 'web'>(params.kind === 'bot' ? 'bot' : 'web');
  const [bots, setBots] = useState<Bot[]>([]);
  const [botsLoading, setBotsLoading] = useState(true);
  const [selectedBot, setSelectedBot] = useState<Bot | null>(null);
  const [repoUrl, setRepoUrl] = useState('');
  const [name, setName] = useState('');
  const [branch, setBranch] = useState('main');
  const [envText, setEnvText] = useState('');
  // One labelled input per template variable (required + optional).
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<AnyDeployment | null>(null);
  const [pollStatus, setPollStatus] = useState<string | null>(null);
  // Bera AI env fields (bot.envFields from GET /api/bots) — identity,
  // feature switches, masked AI keys. Pre-filled from each field's
  // default; deploy env is starting values only (the bot's DB wins after
  // the first run; its WhatsApp commands flip settings live).
  const [envFieldValues, setEnvFieldValues] = useState<Record<string, string | boolean>>({});
  // PHONE_NUMBER (the pairing number, a template var) is pre-filled from
  // OWNER_NUMBER so Bera types his number once — until he edits it by hand.
  const [phoneEdited, setPhoneEdited] = useState(false);
  useEffect(() => {
    if (selectedBot && selectedBot.envFields.length > 0) {
      setEnvFieldValues(
        Object.fromEntries(
          selectedBot.envFields.map((f) => [
            f.env,
            f.type === 'boolean'
              ? typeof f.default === 'boolean'
                ? f.default
                : false
              : typeof f.default === 'string'
                ? f.default
                : '',
          ]),
        ),
      );
    } else {
      setEnvFieldValues({});
    }
    // Fresh blank fields whenever the template changes.
    setFieldValues({});
    setEnvText('');
    setPhoneEdited(false);
  }, [selectedBot]);

  function setTemplateVar(key: string, value: string) {
    if (key === 'PHONE_NUMBER') setPhoneEdited(true);
    setFieldValues((p) => ({ ...p, [key]: value }));
  }

  function handleEnvFieldChange(env: string, value: string | boolean) {
    setEnvFieldValues((prev) => ({ ...prev, [env]: value }));
    if (env === 'OWNER_NUMBER' && typeof value === 'string' && selectedBot && !phoneEdited) {
      const hasPhoneVar =
        varMeta(selectedBot.requiredVars).some((v) => v.key === 'PHONE_NUMBER') ||
        varMeta(selectedBot.optionalVars).some((v) => v.key === 'PHONE_NUMBER');
      if (hasPhoneVar) setFieldValues((p) => ({ ...p, PHONE_NUMBER: value }));
    }
  }

  useEffect(() => {
    client
      .listBots()
      .then((list) => {
        setBots(list);
        if (params.botId) {
          const match = list.find((b) => b.id === Number(params.botId));
          if (match) setSelectedBot(match);
        }
      })
      .catch(() => setBots([]))
      .finally(() => setBotsLoading(false));
    // Pre-selection params are read once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  useEffect(() => {
    if (!created) return;
    let tries = 0;
    const t = setInterval(async () => {
      tries += 1;
      if (tries > 12) {
        clearInterval(t);
        return;
      }
      try {
        const fresh =
          created.kind === 'bot'
            ? await client.getBotDeployment(created.id)
            : await client.getWebDeployment(created.id);
        setCreated(fresh);
        setPollStatus(fresh.status);
        if (fresh.status === 'running' || fresh.status === 'failed' || fresh.status === 'crashed') {
          clearInterval(t);
        }
      } catch {
        clearInterval(t);
      }
    }, 5000);
    return () => clearInterval(t);
  }, [created, client]);

  async function submit() {
    const { env: advancedEnv, errors } = parseEnvText(envText);
    if (errors.length > 0) {
      setError(errors.join('\n'));
      return;
    }
    // Per-field validation for bots: required template vars + required
    // Bera AI fields (OWNER_NUMBER) must be filled.
    if (kind === 'bot' && selectedBot) {
      const requiredKeys = varMeta(selectedBot.requiredVars).map((v) => v.key);
      const fieldErrors = validateEnvFields(fieldValues, requiredKeys);
      const requiredEnvKeys = selectedBot.envFields.filter((f) => f.required).map((f) => f.env);
      const envTextValues = Object.fromEntries(
        Object.entries(envFieldValues).map(([k, v]) => [k, typeof v === 'string' ? v : '']),
      );
      fieldErrors.push(...validateEnvFields(envTextValues, requiredEnvKeys));
      if (fieldErrors.length > 0) {
        setError(fieldErrors.join('\n'));
        return;
      }
    }
    setBusy(true);
    setError(null);
    setCreated(null);
    setPollStatus(null);
    try {
      if (kind === 'bot') {
        if (!selectedBot) {
          setError('Pick a bot template first.');
          setBusy(false);
          return;
        }
        // If the pairing number was never typed, take it from OWNER_NUMBER.
        const deployFields = { ...fieldValues };
        const ownerNumber = envFieldValues.OWNER_NUMBER;
        const hasPhoneVar =
          varMeta(selectedBot.requiredVars).some((v) => v.key === 'PHONE_NUMBER') ||
          varMeta(selectedBot.optionalVars).some((v) => v.key === 'PHONE_NUMBER');
        if (
          hasPhoneVar &&
          !(deployFields.PHONE_NUMBER ?? '').trim() &&
          typeof ownerNumber === 'string' &&
          ownerNumber.trim() !== ''
        ) {
          deployFields.PHONE_NUMBER = ownerNumber.trim();
        }
        const d = await client.createBotDeployment({
          botId: selectedBot.id,
          // Per-field values + advanced text (advanced wins on conflict);
          // Bera AI env fields go out as env vars — booleans "true"/"false",
          // empty text dropped — and always win.
          envVars: {
            ...mergeEnvFields(deployFields, advancedEnv),
            ...envVarsFromFieldValues(envFieldValues, selectedBot.envFields),
          },
          customName: name.trim() || undefined,
        });
        setCreated(d);
        setPollStatus(d.status);
      } else {
        if (!repoUrl.trim()) {
          setError('Enter a public GitHub repository URL.');
          setBusy(false);
          return;
        }
        const d = await client.createWebDeployment({
          repoUrl: repoUrl.trim(),
          branch: branch.trim() || 'main',
          customName: name.trim() || undefined,
          envVars: advancedEnv,
        });
        setCreated(d);
        setPollStatus(d.status);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 402) {
        setError(
          'An active BeraHost subscription is required before deploying. Renew on the BeraHost website, then try again.',
        );
      } else if (e instanceof ApiError) {
        setError(e.message);
      } else {
        setError('Deploy failed. Check your connection and try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.scroll}>
      <Text style={shared.heading}>Deploy new</Text>
      <Text style={shared.subheading}>
        Bots deploy from a BeraHost bot template; web apps deploy from a public GitHub repository.
      </Text>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
        {(['web', 'bot'] as const).map((k) => (
          <Pressable
            key={k}
            onPress={() => {
              setKind(k);
              setCreated(null);
              setError(null);
            }}
            style={[
              shared.outlineButton,
              { flex: 1, paddingVertical: 12, borderColor: kind === k ? colors.red : colors.border },
            ]}
          >
            <Text style={[shared.outlineButtonText, { fontSize: 15 }]}>
              {k === 'web' ? 'Web app' : 'Bot'}
            </Text>
          </Pressable>
        ))}
      </View>

      {kind === 'bot' ? (
        <>
          <Text style={shared.sectionTitle}>Bot template</Text>
          {botsLoading ? (
            <ActivityIndicator color={colors.red} />
          ) : bots.length === 0 ? (
            <Text style={shared.mutedText}>No bot templates returned by the host.</Text>
          ) : (
            bots.map((b) => (
              <Pressable
                key={b.id}
                onPress={() => setSelectedBot(b)}
                style={[
                  shared.card,
                  { marginBottom: 10, borderColor: selectedBot?.id === b.id ? colors.red : colors.border },
                ]}
              >
                <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{b.name}</Text>
                <Text style={[shared.mutedText, { marginTop: 4 }]} numberOfLines={2}>
                  {b.description ?? b.repoUrl}
                </Text>
                {b.requiredVars && Object.keys(b.requiredVars).length > 0 ? (
                  <Text style={[shared.mutedText, { marginTop: 4 }]}>
                    Required env: {Object.keys(b.requiredVars).join(', ')}
                  </Text>
                ) : null}
              </Pressable>
            ))
          )}
        </>
      ) : (
        <>
          <Text style={shared.sectionTitle}>Repository URL</Text>
          <TextInput
            style={shared.input}
            value={repoUrl}
            onChangeText={setRepoUrl}
            placeholder="https://github.com/owner/repository"
            placeholderTextColor={colors.faint}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Text style={shared.sectionTitle}>Branch</Text>
          <TextInput
            style={shared.input}
            value={branch}
            onChangeText={setBranch}
            placeholder="main"
            placeholderTextColor={colors.faint}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </>
      )}

      <Text style={shared.sectionTitle}>Name (optional)</Text>
      <TextInput
        style={shared.input}
        value={name}
        onChangeText={setName}
        placeholder="e.g. Bera AI"
        placeholderTextColor={colors.faint}
      />

      {kind === 'bot' && selectedBot ? (
        <>
          <Text style={shared.sectionTitle}>Environment variables</Text>
          {varMeta(selectedBot.requiredVars).length === 0 &&
          varMeta(selectedBot.optionalVars).length === 0 ? (
            <Text style={shared.mutedText}>This template lists no variables.</Text>
          ) : (
            <>
              {varMeta(selectedBot.requiredVars).map((v) => (
                <View key={v.key} style={{ marginBottom: 12 }}>
                  <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>
                    {v.key} *
                  </Text>
                  {v.desc ? (
                    <Text style={[shared.mutedText, { marginTop: 2 }]}>{v.desc}</Text>
                  ) : null}
                  <TextInput
                    style={[shared.input, { marginTop: 6 }]}
                    value={fieldValues[v.key] ?? ''}
                    onChangeText={(t) => setTemplateVar(v.key, t)}
                    placeholder={v.desc || v.key}
                    placeholderTextColor={colors.faint}
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry={isSecretVar(v.key)}
                    keyboardType={v.key.includes('NUMBER') ? 'phone-pad' : 'default'}
                  />
                </View>
              ))}
              {varMeta(selectedBot.optionalVars).map((v) => (
                <View key={v.key} style={{ marginBottom: 12 }}>
                  <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>
                    {v.key} <Text style={{ color: colors.muted, fontWeight: '400' }}>(optional)</Text>
                  </Text>
                  {v.desc ? (
                    <Text style={[shared.mutedText, { marginTop: 2 }]}>{v.desc}</Text>
                  ) : null}
                  <TextInput
                    style={[shared.input, { marginTop: 6 }]}
                    value={fieldValues[v.key] ?? ''}
                    onChangeText={(t) => setTemplateVar(v.key, t)}
                    placeholder={v.desc || v.key}
                    placeholderTextColor={colors.faint}
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry={isSecretVar(v.key)}
                  />
                </View>
              ))}
            </>
          )}
        </>
      ) : null}

      <Pressable onPress={() => setShowAdvanced((s) => !s)} style={{ marginTop: 8 }}>
        <Text style={{ color: colors.red, fontSize: 14, fontWeight: '700' }}>
          {showAdvanced ? 'Hide advanced variables' : 'Advanced — extra variables (KEY=value)'}
        </Text>
      </Pressable>
      {showAdvanced || kind === 'web' ? (
        <>
          <TextInput
            style={[shared.input, shared.inputMultiline, { marginTop: 10 }]}
            value={envText}
            onChangeText={setEnvText}
            placeholder={'KEY=value\nSESSION_ID=...'}
            placeholderTextColor={colors.faint}
            autoCapitalize="none"
            autoCorrect={false}
            multiline
          />
          <Text style={[shared.mutedText, { marginTop: 8 }]}>
            One KEY=value per line. Keys must match [A-Za-z_][A-Za-z0-9_]*. Values typed
            here override the fields above; Bera AI settings always win. For bots,
            SESSION_ID is locked after deploy and must match the template&apos;s required
            prefix.
          </Text>
        </>
      ) : null}

      {kind === 'bot' && selectedBot && selectedBot.envFields.length > 0 ? (
        <>
          <Text style={shared.sectionTitle}>Bera AI settings</Text>
          <Text style={shared.mutedText}>
            Starting values only — the bot&apos;s own settings win after the first run, and
            its WhatsApp commands flip them live. Anti-delete stays per-chat, with
            .antidelete. You can change these later from the deployment&apos;s Bera AI
            settings section (takes effect after a restart).
          </Text>
          {selectedBot.envFields.filter((f) => f.type === 'text').length > 0 ? (
            <>
              <Text style={[shared.sectionTitle, { fontSize: 15 }]}>Your details</Text>
              {selectedBot.envFields
                .filter((f) => f.type === 'text')
                .map((f) => (
                  <View key={f.env} style={{ marginBottom: 12 }}>
                    <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>
                      {f.label}
                      {f.required ? ' *' : ''}
                    </Text>
                    <Text style={[shared.mutedText, { marginTop: 2 }]}>{f.desc}</Text>
                    <TextInput
                      style={[shared.input, { marginTop: 6 }]}
                      value={typeof envFieldValues[f.env] === 'string' ? (envFieldValues[f.env] as string) : ''}
                      onChangeText={(t) => handleEnvFieldChange(f.env, t)}
                      placeholder={f.desc}
                      placeholderTextColor={colors.faint}
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType={f.env.includes('NUMBER') ? 'phone-pad' : 'default'}
                    />
                  </View>
                ))}
            </>
          ) : null}
          {selectedBot.envFields.filter((f) => f.type === 'boolean').length > 0 ? (
            <>
              <Text style={[shared.sectionTitle, { fontSize: 15 }]}>Bot features</Text>
              <View style={[shared.card, { marginTop: 12 }]}>
                {selectedBot.envFields
                  .filter((f) => f.type === 'boolean')
                  .map((f) => (
                    <ToggleField
                      key={f.env}
                      label={f.label}
                      desc={f.desc}
                      envLine={`${f.env} · default ${f.default === true ? 'on' : 'off'}`}
                      value={
                        typeof envFieldValues[f.env] === 'boolean'
                          ? (envFieldValues[f.env] as boolean)
                          : f.default === true
                      }
                      onChange={(v) => handleEnvFieldChange(f.env, v)}
                    />
                  ))}
              </View>
            </>
          ) : null}
          {selectedBot.envFields.filter((f) => f.type === 'secret').length > 0 ? (
            <>
              <Text style={[shared.sectionTitle, { fontSize: 15 }]}>AI keys</Text>
              <Text style={shared.mutedText}>Optional — leave blank if unused.</Text>
              {selectedBot.envFields
                .filter((f) => f.type === 'secret')
                .map((f) => (
                  <View key={f.env} style={{ marginBottom: 12 }}>
                    <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>
                      {f.label}
                    </Text>
                    <Text style={[shared.mutedText, { marginTop: 2 }]}>{f.desc}</Text>
                    <TextInput
                      style={[shared.input, { marginTop: 6 }]}
                      value={typeof envFieldValues[f.env] === 'string' ? (envFieldValues[f.env] as string) : ''}
                      onChangeText={(t) => handleEnvFieldChange(f.env, t)}
                      placeholder={f.desc}
                      placeholderTextColor={colors.faint}
                      autoCapitalize="none"
                      autoCorrect={false}
                      secureTextEntry
                    />
                  </View>
                ))}
            </>
          ) : null}
        </>
      ) : null}

      {error ? (
        <View style={{ marginTop: 16 }}>
          <Text style={shared.errorText}>{error}</Text>
        </View>
      ) : null}

      <Pressable
        onPress={submit}
        disabled={busy}
        style={[shared.primaryButton, { marginTop: 24, opacity: busy ? 0.6 : 1 }]}
      >
        <Text style={shared.primaryButtonText}>{busy ? 'Deploying…' : 'Deploy'}</Text>
      </Pressable>

      {created ? (
        <View style={[shared.card, { marginTop: 20 }]}>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>
            {deploymentName(created)}
          </Text>
          <Text style={[shared.mutedText, { marginTop: 6 }]}>
            Status: {pollStatus ?? created.status}
            {created.kind === 'bot'
              ? ' — the bot process starts on the server; watch it flip from deploying to running.'
              : ' — queued on the server; the build runs there, this screen polls the live status.'}
          </Text>
          <Pressable
            onPress={() => router.push(`/deployment/${created.kind}/${created.id}`)}
            style={[shared.outlineButton, { marginTop: 14 }]}
          >
            <Text style={shared.outlineButtonText}>Open deployment</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}
