import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BeraHostClient, HOSTS, type HostId } from '../lib/api';
import { clearApiKey, loadApiKey, loadHostId, saveApiKey, saveHostId } from '../lib/storage';

interface Session {
  ready: boolean;
  apiKey: string | null;
  hostId: HostId;
  hostUrl: string;
  client: BeraHostClient;
  signIn: (key: string, hostId: HostId) => Promise<void>;
  switchHost: (hostId: HostId) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [hostId, setHostId] = useState<HostId>('new');

  useEffect(() => {
    (async () => {
      const [key, host] = await Promise.all([loadApiKey(), loadHostId()]);
      setApiKey(key);
      setHostId(host);
      setReady(true);
    })();
  }, []);

  const client = useMemo(
    () => new BeraHostClient({ hostUrl: HOSTS[hostId].url, apiKey: apiKey ?? undefined }),
    [hostId, apiKey],
  );

  const signIn = useCallback(async (key: string, host: HostId) => {
    await saveApiKey(key);
    await saveHostId(host);
    setApiKey(key.trim());
    setHostId(host);
  }, []);

  const switchHost = useCallback(async (host: HostId) => {
    await saveHostId(host);
    setHostId(host);
  }, []);

  const signOut = useCallback(async () => {
    await clearApiKey();
    setApiKey(null);
  }, []);

  const value: Session = {
    ready,
    apiKey,
    hostId,
    hostUrl: HOSTS[hostId].url,
    client,
    signIn,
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
