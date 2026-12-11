import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BeraHostClient, HOSTS, type HostId } from '../lib/api';
import {
  clearApiKey,
  clearChatHistory,
  clearUser,
  loadApiKey,
  loadHostId,
  loadUser,
  saveApiKey,
  saveHostId,
  saveUser,
  type StoredUser,
} from '../lib/storage';

interface Session {
  ready: boolean;
  apiKey: string | null;
  /** Signed-in account, when the login came from email/password. Null for a manually pasted key. */
  user: StoredUser | null;
  hostId: HostId;
  hostUrl: string;
  client: BeraHostClient;
  signIn: (key: string, hostId: HostId) => Promise<void>;
  signInWithPassword: (email: string, password: string, hostId: HostId) => Promise<void>;
  signUp: (name: string, email: string, password: string, hostId: HostId) => Promise<void>;
  switchHost: (hostId: HostId) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [user, setUser] = useState<StoredUser | null>(null);
  const [hostId, setHostId] = useState<HostId>('new');

  useEffect(() => {
    (async () => {
      const [key, host, storedUser] = await Promise.all([loadApiKey(), loadHostId(), loadUser()]);
      setApiKey(key);
      setHostId(host);
      setUser(storedUser);
      setReady(true);
    })();
  }, []);

  const client = useMemo(
    () => new BeraHostClient({ hostUrl: HOSTS[hostId].url, apiKey: apiKey ?? undefined }),
    [hostId, apiKey],
  );

  const signOut = useCallback(async () => {
    await Promise.all([clearApiKey(), clearUser(), clearChatHistory(hostId)]);
    setApiKey(null);
    setUser(null);
  }, [hostId]);

  // A 401 from any authenticated call means the stored key is dead
  // (revoked/expired): drop the session and let the gate send the user
  // back to the login screen. Auth screens use their own transient
  // client with no handler, so a wrong password never signs anyone out.
  useEffect(() => {
    client.onUnauthorized = () => {
      void signOut();
    };
    return () => {
      client.onUnauthorized = undefined;
    };
  }, [client, signOut]);

  const signIn = useCallback(async (key: string, host: HostId) => {
    await saveApiKey(key);
    await saveHostId(host);
    setApiKey(key.trim());
    setHostId(host);
    // Best effort: a manually pasted key has no account attached. If the
    // host supports GET /auth/me with an API key, show who is signed in;
    // older hosts answer 401 and the user stays null — never a failure.
    try {
      const me = await new BeraHostClient({ hostUrl: HOSTS[host].url, apiKey: key.trim() }).getMe();
      await saveUser(me);
      setUser({ id: me.id, email: me.email, displayName: me.displayName });
    } catch {
      // Leave user null.
    }
  }, []);

  const signInWithPassword = useCallback(async (email: string, password: string, host: HostId) => {
    // POST /auth/login-key mints the app's API key ("BeraHost app",
    // read + write). The raw key is stored only in SecureStore.
    const { user: me, apiKey: created } = await new BeraHostClient({
      hostUrl: HOSTS[host].url,
    }).loginWithPassword({ email: email.trim(), password });
    await saveApiKey(created.key);
    await saveHostId(host);
    await saveUser(me);
    setApiKey(created.key);
    setHostId(host);
    setUser({ id: me.id, email: me.email, displayName: me.displayName });
  }, []);

  const signUp = useCallback(async (name: string, email: string, password: string, host: HostId) => {
    const transient = new BeraHostClient({ hostUrl: HOSTS[host].url });
    await transient.registerAccount({
      email: email.trim(),
      password,
      displayName: name.trim() || undefined,
    });
    await signInWithPassword(email, password, host);
  }, [signInWithPassword]);

  const switchHost = useCallback(async (host: HostId) => {
    await saveHostId(host);
    setHostId(host);
  }, []);

  const value: Session = {
    ready,
    apiKey,
    user,
    hostId,
    hostUrl: HOSTS[hostId].url,
    client,
    signIn,
    signInWithPassword,
    signUp,
    switchHost,
    signOut,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession must be used inside SessionProvider');
  return s;
}
