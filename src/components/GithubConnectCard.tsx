import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { ErrCard, Field } from './kit';
import { shared } from './styles';
import { colors } from '../lib/theme';
import type { GithubStatus } from '../lib/api';

/**
 * GitHub connection, inline — same API calls as More → GitHub
 * (GET /github/status, POST /github/token, POST /github/disconnect).
 * The token is masked, sent once over HTTPS, verified and stored
 * encrypted by the server, and never stored in the app — the field is
 * cleared on success and the token value is never shown again.
 * State lives in the parent screen so the card can render in two
 * places (header + pending-build card) without going stale.
 */
export function GithubConnectCard({
  status,
  loading,
  error,
  token,
  onTokenChange,
  busy,
  note,
  onConnect,
  onDisconnect,
  onRetry,
}: {
  status: GithubStatus | null;
  loading: boolean;
  error: string | null;
  token: string;
  onTokenChange: (v: string) => void;
  busy: string | null;
  note: string | null;
  onConnect: () => void;
  onDisconnect: () => void;
  onRetry: () => void;
}) {
  return (
    <View style={[shared.card, { marginTop: 12 }]}>
      <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>
        GitHub
      </Text>
      {loading ? (
        <ActivityIndicator color={colors.red} style={{ marginTop: 12 }} />
      ) : error ? (
        <ErrCard message={error} onRetry={onRetry} />
      ) : status ? (
        <>
          <Text style={[shared.mutedText, { marginTop: 4 }]}>
            {status.connected
              ? `Connected${status.login ? ` as ${status.login}` : ''} — publishing uses this account.`
              : 'Not connected — publishing needs a connected GitHub account.'}
          </Text>
          {status.connected ? (
            <>
              <Text style={[shared.mutedText, { marginTop: 4 }]}>
                Method: {status.method ?? 'unknown'}
                {status.userId ? ` · GitHub user ID: ${status.userId}` : ''}
              </Text>
              {note ? (
                <Text style={[shared.mutedText, { marginTop: 8 }]}>{note}</Text>
              ) : null}
              <Pressable
                onPress={onDisconnect}
                disabled={!!busy}
                style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
              >
                <Text style={shared.outlineButtonText}>
                  {busy === 'Disconnecting…' ? 'Disconnecting…' : 'Disconnect GitHub'}
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <Field
                label="GitHub personal access token"
                value={token}
                onChangeText={onTokenChange}
                placeholder="ghp_… or github_pat_…"
                secure
              />
              <Text style={[shared.mutedText, { marginTop: 6 }]}>
                Paste a token — the server checks it with GitHub and stores
                it encrypted. It is never stored in this app and is never
                shown again. Create one at github.com → Settings → Developer
                settings → Personal access tokens.
              </Text>
              <Pressable
                onPress={onConnect}
                disabled={!!busy || !token.trim()}
                style={[shared.outlineButton, { marginTop: 12, alignSelf: 'flex-start' }]}
              >
                <Text style={shared.outlineButtonText}>
                  {busy === 'Connecting…' ? 'Connecting…' : 'Connect GitHub'}
                </Text>
              </Pressable>
              {note ? (
                <Text style={[shared.mutedText, { marginTop: 8 }]}>{note}</Text>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </View>
  );
}
