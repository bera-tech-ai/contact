import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ApiError, type AnyDeployment } from '../lib/api';
import { useSession } from './session';

export interface DeploymentsState {
  deployments: AnyDeployment[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/** Loads bot + web deployments together, newest first. */
export function useDeployments(): DeploymentsState {
  const { client, apiKey } = useSession();
  const [deployments, setDeployments] = useState<AnyDeployment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!apiKey) return;
    setError(null);
    try {
      const [bots, webs] = await Promise.all([
        client.listBotDeployments(),
        client.listWebDeployments(),
      ]);
      const all: AnyDeployment[] = [...bots, ...webs];
      all.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      setDeployments(all);
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.message
          : 'Could not load deployments. Check your connection and try again.',
      );
    } finally {
      setLoading(false);
    }
  }, [client, apiKey]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      refresh();
    }, [refresh]),
  );

  return { deployments, loading, error, refresh };
}
