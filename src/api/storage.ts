import * as SecureStore from 'expo-secure-store';
import type { ServerProfile } from './types';

const PROFILES_KEY = 'vitacore_profiles_v1';
const ACTIVE_PROFILE_KEY = 'vitacore_active_profile_v1';
const BIOMETRIC_KEY = 'vitacore_biometric_enabled_v1';

function apiKeySlot(profileId: string): string {
  const safe = profileId.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `vitacore_apikey_${safe}`;
}

function cfTokenSlot(profileId: string): string {
  const safe = profileId.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `vitacore_cftoken_${safe}`;
}

export async function loadProfiles(): Promise<ServerProfile[]> {
  try {
    const raw = await SecureStore.getItemAsync(PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ServerProfile[]) : [];
  } catch {
    return [];
  }
}

export async function saveProfiles(profiles: ServerProfile[]): Promise<void> {
  await SecureStore.setItemAsync(PROFILES_KEY, JSON.stringify(profiles));
}

export async function loadActiveProfileId(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(ACTIVE_PROFILE_KEY);
  } catch {
    return null;
  }
}

export async function saveActiveProfileId(id: string | null): Promise<void> {
  if (!id) {
    await SecureStore.deleteItemAsync(ACTIVE_PROFILE_KEY);
  } else {
    await SecureStore.setItemAsync(ACTIVE_PROFILE_KEY, id);
  }
}

export async function loadApiKey(profileId: string): Promise<string> {
  try {
    return (await SecureStore.getItemAsync(apiKeySlot(profileId))) ?? '';
  } catch {
    return '';
  }
}

export async function saveApiKey(profileId: string, apiKey: string): Promise<void> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    await SecureStore.deleteItemAsync(apiKeySlot(profileId));
  } else {
    await SecureStore.setItemAsync(apiKeySlot(profileId), trimmed);
  }
}

export async function deleteApiKey(profileId: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(apiKeySlot(profileId));
  } catch {
    // ignore missing key
  }
}

export async function loadBiometricEnabled(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(BIOMETRIC_KEY)) === '1';
  } catch {
    return false;
  }
}

export async function saveBiometricEnabled(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(BIOMETRIC_KEY, enabled ? '1' : '0');
}

export async function loadCfAccessToken(profileId: string): Promise<string> {
  try {
    return (await SecureStore.getItemAsync(cfTokenSlot(profileId))) ?? '';
  } catch {
    return '';
  }
}

export async function saveCfAccessToken(profileId: string, token: string): Promise<void> {
  const trimmed = token.trim();
  if (!trimmed) {
    await SecureStore.deleteItemAsync(cfTokenSlot(profileId));
  } else {
    await SecureStore.setItemAsync(cfTokenSlot(profileId), trimmed);
  }
}

export async function deleteCfAccessToken(profileId: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(cfTokenSlot(profileId));
  } catch {
    // ignore missing token
  }
}
