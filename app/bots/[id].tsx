import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { ErrCard } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { ToggleField } from '../../src/components/ToggleField';
import { ApiError, varMeta, type Bot } from '../../src/lib/api';
import { colors } from '../../src/lib/theme';
import { useSession } from '../../src/state/session';

/**
 * Bot marketplace detail — GET /bots/{id} (bots.ts:54).
 * Note: the list and detail serializers omit repoUrl, so the API returns
 * no repository URL here; the screen says so instead of inventing one.
 */
export default function BotDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const botId = Number(id);
  const router = useRouter();
  const { client } = useSession();
  const [bot, setBot] = useState<Bot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setBot(await client.getBot(botId));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load this bot.');
    } finally {
      setLoading(false);
    }
  }, [client, botId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <View style={[shared.screen, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.red} size="large" />
      </View>
    );
  }

  if (error || !bot) {
    return (
      <View style={shared.screen}>
        <View style={{ padding: 16 }}>
          <ErrCard message={error ?? 'Bot not found.'} onRetry={load} />
        </View>
      </View>
    );
  }

  const required = varMeta(bot.requiredVars);
  const optional = varMeta(bot.optionalVars);

  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.scroll}>
      <Text style={shared.heading}>{bot.name}</Text>
      <Text style={shared.subheading}>
        {bot.platform || 'Platform not listed'}
        {bot.isFeatured ? ' · Featured' : ''} · v{bot.version}
      </Text>

      <View style={[shared.card, { marginTop: 16 }]}>
        <Text style={{ color: colors.text, fontSize: 15, lineHeight: 22 }}>
          {bot.description ?? 'No description returned by the API.'}
        </Text>
        {bot.repoUrl ? (
          <Text style={[shared.mutedText, { marginTop: 10 }]}>{bot.repoUrl}</Text>
        ) : null}
        {bot.startCommand ? (
          <Text style={[shared.mutedText, { marginTop: 6 }]}>Start: {bot.startCommand}</Text>
        ) : null}
        {bot.systemDeps && bot.systemDeps.length > 0 ? (
          <Text style={[shared.mutedText, { marginTop: 6 }]}>
            System deps: {bot.systemDeps.join(', ')}
          </Text>
        ) : null}
      </View>

      <Text style={shared.sectionTitle}>Environment variables</Text>
      <View style={shared.card}>
        <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>
          Required ({required.length})
        </Text>
        {required.length > 0 ? (
          required.map((v) => (
            <Text key={v.key} style={[shared.mutedText, { marginTop: 4 }]}>
              {v.key}
              {v.desc ? ` — ${v.desc}` : ''}
            </Text>
          ))
        ) : (
          <Text style={[shared.mutedText, { marginTop: 4 }]}>None listed.</Text>
        )}
        <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700', marginTop: 14 }}>
          Optional ({optional.length})
        </Text>
        {optional.length > 0 ? (
          optional.map((v) => (
            <Text key={v.key} style={[shared.mutedText, { marginTop: 4 }]}>
              {v.key}
              {v.desc ? ` — ${v.desc}` : ''}
            </Text>
          ))
        ) : (
          <Text style={[shared.mutedText, { marginTop: 4 }]}>None listed.</Text>
        )}
        <Text style={[shared.mutedText, { marginTop: 10 }]}>
          Set each value on the Deploy screen — one field per variable.
        </Text>
      </View>

      {bot.envFields.length > 0 ? (
        <>
          <Text style={shared.sectionTitle}>Bera AI settings</Text>
          <View style={shared.card}>
            <Text style={shared.mutedText}>
              Set on the Deploy screen — one field per setting. These are starting
              values only; the bot&apos;s own settings win after the first run, and
              its WhatsApp commands flip them live.
            </Text>
            {bot.envFields.filter((f) => f.type === 'text').length > 0 ? (
              <>
                <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700', marginTop: 12 }}>
                  Your details
                </Text>
                {bot.envFields
                  .filter((f) => f.type === 'text')
                  .map((f) => (
                    <Text key={f.env} style={[shared.mutedText, { marginTop: 4 }]}>
                      {f.label}
                      {f.required ? ' *' : ''}
                      {typeof f.default === 'string' && f.default ? ` — default ${f.default}` : ''}
                      {` — ${f.desc}`}
                    </Text>
                  ))}
              </>
            ) : null}
            {bot.envFields.filter((f) => f.type === 'boolean').length > 0 ? (
              <>
                <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700', marginTop: 12 }}>
                  Bot features
                </Text>
                {bot.envFields
                  .filter((f) => f.type === 'boolean')
                  .map((f) => (
                    <ToggleField
                      key={f.env}
                      label={f.label}
                      desc={f.desc}
                      envLine={`${f.env} · default ${f.default === true ? 'on' : 'off'}`}
                      value={f.default === true}
                      onChange={() => {}}
                      editable={false}
                    />
                  ))}
              </>
            ) : null}
            {bot.envFields.filter((f) => f.type === 'secret').length > 0 ? (
              <>
                <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700', marginTop: 12 }}>
                  AI keys
                </Text>
                {bot.envFields
                  .filter((f) => f.type === 'secret')
                  .map((f) => (
                    <Text key={f.env} style={[shared.mutedText, { marginTop: 4 }]}>
                      {f.label} — {f.desc}
                    </Text>
                  ))}
              </>
            ) : null}
          </View>
        </>
      ) : null}

      {bot.sessionGuideUrl ? (
        <Pressable
          onPress={() => Linking.openURL(bot.sessionGuideUrl!)}
          style={[shared.outlineButton, { marginTop: 16 }]}
        >
          <Text style={shared.outlineButtonText}>Open session guide</Text>
        </Pressable>
      ) : (
        <View style={{ marginTop: 16 }}>
          <EmptyState
            title="No session guide"
            body="This bot has no session guide."
          />
        </View>
      )}

      <Pressable
        onPress={() => router.push(`/deploy-new?kind=bot&botId=${bot.id}`)}
        style={[shared.primaryButton, { marginTop: 20 }]}
      >
        <Text style={shared.primaryButtonText}>Deploy this bot</Text>
      </Pressable>
      <Text style={[shared.mutedText, { marginTop: 8, textAlign: 'center' }]}>
        Opens Deploy new with this template pre-selected. Deploying needs an active subscription.
      </Text>
    </ScrollView>
  );
}
