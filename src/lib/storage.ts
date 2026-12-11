import * as SecureStore from 'expo-secure-store';
import { DEFAULT_HOST_ID, type AuthUser, type HostId } from './api';
import { parseChatMessages, trimMessages, type ChatMessage } from './agentChat';

const KEY_API_KEY = 'berahost.apiKey';
const KEY_HOST_ID = 'berahost.hostId';
const KEY_USER = 'berahost.user';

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

/** Signed-in account (email + display name only — no password, no key). */
export interface StoredUser {
  id: number;
  email: string;
  displayName: string | null;
}

export function toStoredUser(user: AuthUser): StoredUser {
  return { id: user.id, email: user.email, displayName: user.displayName };
}

export async function loadUser(): Promise<StoredUser | null> {
  const raw = await SecureStore.getItemAsync(KEY_USER);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as Record<string, unknown>).email === 'string' &&
      typeof (parsed as Record<string, unknown>).id === 'number'
    ) {
      return {
        id: (parsed as StoredUser).id,
        email: (parsed as StoredUser).email,
        displayName: typeof (parsed as StoredUser).displayName === 'string' ? (parsed as StoredUser).displayName : null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveUser(user: AuthUser): Promise<void> {
  await SecureStore.setItemAsync(KEY_USER, JSON.stringify(toStoredUser(user)));
}

export async function clearUser(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_USER);
}

/** Agent Bera chat history, per host, newest 60 messages. */
export function chatHistoryKey(hostId: HostId): string {
  return `berahost.agentChat.${hostId}`;
}

export async function loadChatHistory(hostId: HostId): Promise<ChatMessage[]> {
  const raw = await SecureStore.getItemAsync(chatHistoryKey(hostId));
  if (!raw) return [];
  try {
    return parseChatMessages(JSON.parse(raw));
  } catch {
    return [];
  }
}

export async function saveChatHistory(hostId: HostId, messages: ChatMessage[]): Promise<void> {
  await SecureStore.setItemAsync(
    chatHistoryKey(hostId),
    JSON.stringify(trimMessages(messages)),
  );
}

export async function clearChatHistory(hostId: HostId): Promise<void> {
  await SecureStore.deleteItemAsync(chatHistoryKey(hostId));
}
