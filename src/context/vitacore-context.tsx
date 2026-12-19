import * as LocalAuthentication from 'expo-local-authentication';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { VitaCoreClient } from '@/api/client';
import {
  deleteApiKey,
  loadActiveProfileId,
  loadApiKey,
  loadBiometricEnabled,
  loadProfiles,
  saveActiveProfileId,
  saveApiKey,
  saveBiometricEnabled,
  saveProfiles,
} from '@/api/storage';
import {
  type HealthCheckResult,
  type RuntimeModeState,
  type ServerProfile,
} from '@/api/types';
import { VitaCoreService } from '@/api/vitacore';
import { isUnauthorizedError } from '@/utils/format';

export type ConnectionStatus =
  | 'unconfigured'
  | 'auth_required'
  | 'connecting'
  | 'connected'
  | 'error';

export interface SaveProfileInput {
  id?: string;
  name: string;
  url: string;
  authMode: 'cloudflare_access' | 'api_key';
  apiKey?: string;
  tenantId?: string;
}

interface VitaCoreContextValue {
  ready: boolean;
  profiles: ServerProfile[];
  activeProfile: ServerProfile | null;
  service: VitaCoreService | null;
  connectionStatus: ConnectionStatus;
  connectionError: string | null;
  health: HealthCheckResult | null;
  runtimeMode: RuntimeModeState | null;
  pendingBadgeCount: number;
  refreshTick: number;
  biometricEnabled: boolean;
  biometricLocked: boolean;
  saveProfile: (input: SaveProfileInput) => Promise<ServerProfile>;
  selectProfile: (id: string) => Promise<void>;
  deleteProfile: (id: string) => Promise<void>;
  refreshAll: () => Promise<void>;
  refreshPendingCount: (svc?: VitaCoreService) => Promise<number>;
  setServerMode: (modeId: string) => Promise<void>;
  markAuthRequired: (message?: string) => void;
  onCloudflareLoginSuccess: () => Promise<void>;
  toggleBiometric: (enable: boolean) => Promise<boolean>;
  unlockBiometric: () => Promise<boolean>;
}

const VitaCoreContext = createContext<VitaCoreContextValue | null>(null);

export function VitaCoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [profiles, setProfiles] = useState<ServerProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [activeApiKey, setActiveApiKey] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('unconfigured');
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthCheckResult | null>(null);
  const [runtimeMode, setRuntimeMode] = useState<RuntimeModeState | null>(null);
  const [pendingBadgeCount, setPendingBadgeCount] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricLocked, setBiometricLocked] = useState(false);

  const lastActiveBgRef = useRef<number>(0);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? null,
    [profiles, activeProfileId]
  );

  const service = useMemo(() => {
    if (!activeProfile) return null;
    try {
      const client = new VitaCoreClient({
        baseUrl: activeProfile.url,
        authMode: activeProfile.authMode,
        apiKey: activeProfile.authMode === 'api_key' ? activeApiKey : undefined,
      });
      return new VitaCoreService(client, activeProfile.tenantId || 'default');
    } catch {
      return null;
    }
  }, [activeProfile, activeApiKey]);

  const serviceRef = useRef<VitaCoreService | null>(service);
  serviceRef.current = service;

  const markAuthRequired = useCallback((message?: string) => {
    setConnectionStatus('auth_required');
    setConnectionError(message ?? 'Cloudflare Access 会话已过期，请重新登录');
  }, []);

  const refreshPendingCount = useCallback(
    async (overrideService?: VitaCoreService): Promise<number> => {
      const svc = overrideService ?? serviceRef.current;
      if (!svc) return 0;
      const [dreamRes, memRes, kbRes, maskRes] = await Promise.allSettled([
        svc.dream(),
        svc.adminMemories({ limit: 1 }),
        svc.kbListProposals('pending'),
        svc.getMaskLessons(),
      ]);

      let count = 0;
      if (dreamRes.status === 'fulfilled' && dreamRes.value?.proposals) {
        count += dreamRes.value.proposals.filter(
          (p) => !p.decision || p.decision === 'pending'
        ).length;
      }
      if (memRes.status === 'fulfilled') {
        const c = memRes.value.counts;
        count += (c?.pending_edges ?? 0) + (c?.pending_episodes ?? 0) + (c?.pending_proposals ?? 0);
      }
      if (kbRes.status === 'fulfilled') {
        count += (kbRes.value.proposals ?? []).length;
      }
      if (maskRes.status === 'fulfilled') {
        count += maskRes.value.items.filter((m) => m.status === 'pending').length;
      }
      setPendingBadgeCount(count);
      return count;
    },
    []
  );

  const connectWithService = useCallback(
    async (svc: VitaCoreService | null, profile: ServerProfile | null) => {
      if (!svc || !profile) {
        setConnectionStatus('unconfigured');
        setConnectionError(null);
        setHealth(null);
        setRuntimeMode(null);
        setPendingBadgeCount(0);
        return;
      }
      setConnectionStatus('connecting');
      setConnectionError(null);
      try {
        const [healthRes, modeRes] = await Promise.all([
          svc.checkHealth(),
          svc.getRuntimeMode(),
        ]);
        setHealth(healthRes);
        setRuntimeMode(modeRes);
        setConnectionStatus('connected');
        setConnectionError(null);
        setRefreshTick((t) => t + 1);
        void refreshPendingCount(svc);
      } catch (err) {
        if (isUnauthorizedError(err)) {
          setConnectionStatus('auth_required');
          setConnectionError(err instanceof Error ? err.message : '需要重新认证');
        } else {
          setConnectionStatus('error');
          setConnectionError(err instanceof Error ? err.message : String(err));
        }
      }
    },
    [refreshPendingCount]
  );

  const refreshAll = useCallback(async () => {
    await connectWithService(serviceRef.current, activeProfile);
  }, [connectWithService, activeProfile]);

  const onCloudflareLoginSuccess = useCallback(async () => {
    await connectWithService(serviceRef.current, activeProfile);
  }, [connectWithService, activeProfile]);

  const setServerMode = useCallback(
    async (modeId: string) => {
      const svc = serviceRef.current;
      if (!svc) throw new Error('尚未连接服务器');
      try {
        const updated = await svc.setRuntimeMode(modeId);
        setRuntimeMode(updated);
        setRefreshTick((t) => t + 1);
      } catch (err) {
        if (isUnauthorizedError(err)) {
          markAuthRequired(err instanceof Error ? err.message : undefined);
        }
        throw err;
      }
    },
    [markAuthRequired]
  );

  const saveProfile = useCallback(
    async (input: SaveProfileInput): Promise<ServerProfile> => {
      const id = input.id || `srv_${Date.now()}`;
      const cleanUrl = input.url.trim().replace(/\/+$/, '');
      const profile: ServerProfile = {
        id,
        name: input.name.trim() || cleanUrl.replace(/^https?:\/\//, ''),
        url: /^https?:\/\//i.test(cleanUrl) ? cleanUrl : `https://${cleanUrl}`,
        authMode: input.authMode,
        tenantId: input.tenantId?.trim() || undefined,
      };
      const nextProfiles = profiles.some((p) => p.id === id)
        ? profiles.map((p) => (p.id === id ? profile : p))
        : [...profiles, profile];

      await saveProfiles(nextProfiles);
      await saveActiveProfileId(id);
      let keyToUse = activeApiKey;
      if (profile.authMode === 'api_key') {
        if (input.apiKey !== undefined) {
          await saveApiKey(id, input.apiKey);
          keyToUse = input.apiKey.trim();
        } else {
          keyToUse = await loadApiKey(id);
        }
      } else {
        keyToUse = '';
      }

      setProfiles(nextProfiles);
      setActiveProfileId(id);
      setActiveApiKey(keyToUse);

      try {
        const client = new VitaCoreClient({
          baseUrl: profile.url,
          authMode: profile.authMode,
          apiKey: profile.authMode === 'api_key' ? keyToUse : undefined,
        });
        const svc = new VitaCoreService(client, profile.tenantId || 'default');
        void connectWithService(svc, profile);
      } catch (err) {
        setConnectionStatus('error');
        setConnectionError(err instanceof Error ? err.message : String(err));
      }
      return profile;
    },
    [profiles, activeApiKey, connectWithService]
  );

  const selectProfile = useCallback(
    async (id: string) => {
      const found = profiles.find((p) => p.id === id);
      if (!found) return;
      const key = found.authMode === 'api_key' ? await loadApiKey(id) : '';
      await saveActiveProfileId(id);
      setActiveProfileId(id);
      setActiveApiKey(key);
      try {
        const client = new VitaCoreClient({
          baseUrl: found.url,
          authMode: found.authMode,
          apiKey: found.authMode === 'api_key' ? key : undefined,
        });
        const svc = new VitaCoreService(client, found.tenantId || 'default');
        await connectWithService(svc, found);
      } catch (err) {
        setConnectionStatus('error');
        setConnectionError(err instanceof Error ? err.message : String(err));
      }
    },
    [profiles, connectWithService]
  );

  const deleteProfile = useCallback(
    async (id: string) => {
      const nextProfiles = profiles.filter((p) => p.id !== id);
      await saveProfiles(nextProfiles);
      await deleteApiKey(id);
      setProfiles(nextProfiles);

      if (activeProfileId === id) {
        const fallback = nextProfiles[0] ?? null;
        await saveActiveProfileId(fallback?.id ?? null);
        setActiveProfileId(fallback?.id ?? null);
        if (fallback) {
          const key = fallback.authMode === 'api_key' ? await loadApiKey(fallback.id) : '';
          setActiveApiKey(key);
          const client = new VitaCoreClient({
            baseUrl: fallback.url,
            authMode: fallback.authMode,
            apiKey: fallback.authMode === 'api_key' ? key : undefined,
          });
          await connectWithService(new VitaCoreService(client, fallback.tenantId || 'default'), fallback);
        } else {
          setActiveApiKey('');
          await connectWithService(null, null);
        }
      }
    },
    [profiles, activeProfileId, connectWithService]
  );

  const unlockBiometric = useCallback(async (): Promise<boolean> => {
    try {
      const hasHw = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHw || !enrolled) {
        setBiometricLocked(false);
        return true;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: '解锁 VitaCore',
        cancelLabel: '取消',
        fallbackLabel: '使用系统密码',
      });
      if (res.success) {
        setBiometricLocked(false);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, []);

  const toggleBiometric = useCallback(async (enable: boolean): Promise<boolean> => {
    if (enable) {
      const hasHw = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHw || !enrolled) {
        return false;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: '验证以开启生物识别锁定',
        cancelLabel: '取消',
      });
      if (!res.success) return false;
    }
    await saveBiometricEnabled(enable);
    setBiometricEnabled(enable);
    if (!enable) setBiometricLocked(false);
    return true;
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [loadedProfiles, loadedActiveId, bioEnabled] = await Promise.all([
        loadProfiles(),
        loadActiveProfileId(),
        loadBiometricEnabled(),
      ]);
      if (!mounted) return;
      setProfiles(loadedProfiles);
      setBiometricEnabled(bioEnabled);
      if (bioEnabled) {
        setBiometricLocked(true);
      }

      const target =
        loadedProfiles.find((p) => p.id === loadedActiveId) ?? loadedProfiles[0] ?? null;
      setActiveProfileId(target?.id ?? null);

      if (target) {
        const key = target.authMode === 'api_key' ? await loadApiKey(target.id) : '';
        if (!mounted) return;
        setActiveApiKey(key);
        try {
          const client = new VitaCoreClient({
            baseUrl: target.url,
            authMode: target.authMode,
            apiKey: target.authMode === 'api_key' ? key : undefined,
          });
          const svc = new VitaCoreService(client, target.tenantId || 'default');
          await connectWithService(svc, target);
        } catch (err) {
          setConnectionStatus('error');
          setConnectionError(err instanceof Error ? err.message : String(err));
        }
      }
      if (mounted) {
        setReady(true);
        if (bioEnabled) {
          void unlockBiometric();
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [connectWithService, unlockBiometric]);

  useEffect(() => {
    const onAppState = (state: AppStateStatus) => {
      if (state === 'background') {
        lastActiveBgRef.current = Date.now();
      } else if (state === 'active' && biometricEnabled) {
        const awayMs = Date.now() - lastActiveBgRef.current;
        if (lastActiveBgRef.current > 0 && awayMs > 60_000) {
          setBiometricLocked(true);
          void unlockBiometric();
        }
      }
    };
    const sub = AppState.addEventListener('change', onAppState);
    return () => sub.remove();
  }, [biometricEnabled, unlockBiometric]);

  const value = useMemo<VitaCoreContextValue>(
    () => ({
      ready,
      profiles,
      activeProfile,
      service,
      connectionStatus,
      connectionError,
      health,
      runtimeMode,
      pendingBadgeCount,
      refreshTick,
      biometricEnabled,
      biometricLocked,
      saveProfile,
      selectProfile,
      deleteProfile,
      refreshAll,
      refreshPendingCount,
      setServerMode,
      markAuthRequired,
      onCloudflareLoginSuccess,
      toggleBiometric,
      unlockBiometric,
    }),
    [
      ready,
      profiles,
      activeProfile,
      service,
      connectionStatus,
      connectionError,
      health,
      runtimeMode,
      pendingBadgeCount,
      refreshTick,
      biometricEnabled,
      biometricLocked,
      saveProfile,
      selectProfile,
      deleteProfile,
      refreshAll,
      refreshPendingCount,
      setServerMode,
      markAuthRequired,
      onCloudflareLoginSuccess,
      toggleBiometric,
      unlockBiometric,
    ]
  );

  return <VitaCoreContext value={value}>{children}</VitaCoreContext>;
}

export function useVitaCore(): VitaCoreContextValue {
  const ctx = use(VitaCoreContext);
  if (!ctx) {
    throw new Error('useVitaCore must be used inside VitaCoreProvider');
  }
  return ctx;
}
