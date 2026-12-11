import * as SecureStore from 'expo-secure-store';
import { DEFAULT_HOST_ID, type HostId } from './api';

const KEY_API_KEY = 'berahost.apiKey';
const KEY_HOST_ID = 'berahost.hostId';

/** The API key lives only in SecureStore. It is never logged or printed. */
export async function loadApiKey(): Promise<string | null> {
  return SecureStore.getItemAsync(KEY_API_KEY);
}

export async function saveApiKey(key: string): Promise<void> {
  await SecureStore.setItemAsync(KEY_API_KEY, key.trim());
}

export async function clearApiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_API_KEY);
}

export async function loadHostId(): Promise<HostId> {
  const v = await SecureStore.getItemAsync(KEY_HOST_ID);
  return v === 'old' || v === 'new' ? v : DEFAULT_HOST_ID;
}

export async function saveHostId(id: HostId): Promise<void> {
  await SecureStore.setItemAsync(KEY_HOST_ID, id);
}
