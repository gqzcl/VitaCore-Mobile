import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import {
  createTransferSession,
  discoverAccessAppInfo,
  pollTransferOnce,
  type TransferSession,
} from '@/api/cf-transfer';
import { VitaCoreClient } from '@/api/client';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';

type LoginMode = 'external' | 'webview';
type ExternalPhase = 'idle' | 'discovering' | 'waiting' | 'verifying' | 'error';

const MAX_POLL_ATTEMPTS = 12;

export function CfLoginScreen() {
  const colors = useThemeColors();
  const { activeProfile, onCloudflareLoginSuccess, onCloudflareTokenLogin } = useVitaCore();

  const [mode, setMode] = useState<LoginMode>('external');
  const [phase, setPhase] = useState<ExternalPhase>('idle');
  const [statusMsg, setStatusMsg] = useState(
    '使用手机默认浏览器完成 GitHub 登录，直接复用已保存的密码、通行密钥与登录态。'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // WebView fallback state
  const [probing, setProbing] = useState(false);
  const [wvStatusMsg, setWvStatusMsg] = useState('请在下方完成 GitHub / Cloudflare Access 登录');
  const [wvIsError, setWvIsError] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);

  const sessionRef = useRef<TransferSession | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const completedRef = useRef(false);
  const pollingLoopActiveRef = useRef(false);

  const origin = activeProfile?.url?.replace(/\/+$/, '') ?? '';
  const loginUrl = origin ? `${origin}/admin/` : '';
  const host = origin.replace(/^https?:\/\//i, '');

  const cancelExternalFlow = useCallback(() => {
    pollingLoopActiveRef.current = false;
    abortRef.current?.abort();
    abortRef.current = null;
    sessionRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cancelExternalFlow();
    };
  }, [cancelExternalFlow]);

  const finishWithToken = useCallback(
    async (appToken: string) => {
      if (completedRef.current) return;
      completedRef.current = true;
      pollingLoopActiveRef.current = false;
      abortRef.current?.abort();
      setPhase('verifying');
      setErrorMsg(null);
      setStatusMsg('已收到加密凭证，正在验证连接…');
      try {
        await onCloudflareTokenLogin(appToken);
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/');
        }
      } catch (err) {
        completedRef.current = false;
        setPhase('error');
        setErrorMsg(err instanceof Error ? err.message : '凭证校验失败，请重试登录');
      }
    },
    [onCloudflareTokenLogin]
  );

  const runPollLoop = useCallback(
    async (session: TransferSession) => {
      if (pollingLoopActiveRef.current) return;
      pollingLoopActiveRef.current = true;
      setPhase('waiting');
      setErrorMsg(null);
      setStatusMsg('已在外部浏览器打开登录页，完成授权后会自动回传凭证…');

      for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt++) {
        if (!pollingLoopActiveRef.current || completedRef.current) return;
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          const tokens = await pollTransferOnce(session.pollUrl, session.secretKey, {
            signal: controller.signal,
            timeoutMs: 35_000,
          });
          if (tokens?.appToken) {
            await finishWithToken(tokens.appToken);
            return;
          }
        } catch (err) {
          if (!pollingLoopActiveRef.current || completedRef.current) return;
          pollingLoopActiveRef.current = false;
          setPhase('error');
          setErrorMsg(err instanceof Error ? err.message : '获取登录凭证失败，请重试');
          return;
        }
      }

      if (pollingLoopActiveRef.current && !completedRef.current) {
        pollingLoopActiveRef.current = false;
        setPhase('error');
        setErrorMsg('等待浏览器登录超时，请重新点击开始登录。');
      }
    },
    [finishWithToken]
  );

  const checkTransferNow = useCallback(async () => {
    const session = sessionRef.current;
    if (!session || completedRef.current) return;
    setStatusMsg('正在立即检查浏览器授权结果…');
    try {
      const tokens = await pollTransferOnce(session.pollUrl, session.secretKey, {
        timeoutMs: 8_000,
      });
      if (tokens?.appToken) {
        await finishWithToken(tokens.appToken);
      } else {
        setStatusMsg('尚未收到凭证，请确认已在浏览器完成授权。');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '检查失败，请重试');
    }
  }, [finishWithToken]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && mode === 'external' && sessionRef.current && !completedRef.current) {
        void checkTransferNow();
      }
    });
    return () => sub.remove();
  }, [mode, checkTransferNow]);

  const startExternalLogin = useCallback(async () => {
    if (!origin) return;
    cancelExternalFlow();
    completedRef.current = false;
    setErrorMsg(null);
    setPhase('discovering');
    setStatusMsg('正在探测 Cloudflare Access 应用参数…');
    try {
      const appInfo = await discoverAccessAppInfo(origin);
      const session = createTransferSession(origin, appInfo.aud, appInfo.storeBaseUrl, () =>
        Crypto.getRandomBytes(32)
      );
      sessionRef.current = session;
      await Linking.openURL(session.authUrl);
      void runPollLoop(session);
    } catch (err) {
      setPhase('error');
      setErrorMsg(err instanceof Error ? err.message : '启动外部浏览器登录失败');
    }
  }, [origin, cancelExternalFlow, runPollLoop]);

  const reopenExternalBrowser = useCallback(async () => {
    const session = sessionRef.current;
    if (!session) {
      await startExternalLogin();
      return;
    }
    try {
      await Linking.openURL(session.authUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '无法打开外部浏览器');
    }
  }, [startExternalLogin]);

  const verifyWebViewSession = useCallback(
    async (manual = false) => {
      if (!activeProfile || !origin || completedRef.current) return;
      setProbing(true);
      setWvIsError(false);
      setWvStatusMsg('正在验证 Cloudflare Access 会话…');
      try {
        const client = new VitaCoreClient({
          baseUrl: origin,
          authMode: 'cloudflare_access',
        });
        await client.getRuntimeMode();
        completedRef.current = true;
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        await onCloudflareLoginSuccess();
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/');
        }
      } catch (err) {
        if (manual) {
          setWvIsError(true);
          setWvStatusMsg(err instanceof Error ? err.message : '尚未检测到有效会话，请先完成登录');
        } else {
          setWvStatusMsg('等待登录完成后自动验证…');
        }
      } finally {
        setProbing(false);
      }
    },
    [activeProfile, origin, onCloudflareLoginSuccess]
  );

  const handleNavChange = useCallback(
    (nav: WebViewNavigation) => {
      if (!origin || completedRef.current) return;
      if (nav.url && nav.url.startsWith(origin) && !nav.url.includes('/cdn-cgi/access/')) {
        if (!nav.loading) {
          setTimeout(() => {
            void verifyWebViewSession(false);
          }, 450);
        }
      }
    },
    [origin, verifyWebViewSession]
  );

  const switchToWebView = () => {
    cancelExternalFlow();
    setPhase('idle');
    setErrorMsg(null);
    setMode('webview');
  };

  const switchToExternal = () => {
    setMode('external');
  };

  const closeModal = () => {
    cancelExternalFlow();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
        <View style={styles.headerLeft}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            Cloudflare Access 登录
          </Text>
          <Text selectable style={[styles.host, { color: colors.textMuted }]} numberOfLines={1}>
            {host || '未配置地址'}
          </Text>
        </View>
        <View style={styles.headerActions}>
          {mode === 'webview' ? (
            <Pressable
              onPress={() => void verifyWebViewSession(true)}
              disabled={probing || !origin}
              style={[styles.headerBtn, { backgroundColor: colors.primarySoft }]}
            >
              {probing ? (
                <ActivityIndicator size="small" color={colors.primaryText} />
              ) : (
                <Text style={[styles.headerBtnText, { color: colors.primaryText }]}>验证连接</Text>
              )}
            </Pressable>
          ) : null}
          <Pressable
            onPress={closeModal}
            style={[styles.headerBtn, { backgroundColor: colors.surfaceAlt }]}
          >
            <Text style={[styles.headerBtnText, { color: colors.textSecondary }]}>关闭</Text>
          </Pressable>
        </View>
      </View>

      {mode === 'external' ? (
        <ScrollView contentContainerStyle={styles.externalContent}>
          <Card style={styles.card}>
            <View style={styles.iconRow}>
              <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
                <MaterialIcons name="open-in-browser" size={28} color={colors.primary} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Badge label="推荐" tone="primary" />
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  通过系统外部浏览器登录
                </Text>
              </View>
            </View>

            <Text style={[styles.cardDesc, { color: colors.textSecondary }]}>
              {statusMsg}
            </Text>

            <View style={[styles.infoBox, { backgroundColor: colors.surfaceAlt }]}>
              <Text style={[styles.infoLine, { color: colors.textSecondary }]}>
                • 直接复用 Chrome / 系统浏览器里已保存的 GitHub 账号与密码
              </Text>
              <Text style={[styles.infoLine, { color: colors.textSecondary }]}>
                • 采用 Cloudflare 官方端到端加密通道（同 cloudflared CLI）回传凭证，小主机无需改动
              </Text>
              <Text style={[styles.infoLine, { color: colors.textSecondary }]}>
                • 登录完成后切回本应用即可自动连接
              </Text>
            </View>

            {errorMsg ? (
              <View style={[styles.errorBox, { backgroundColor: colors.redSoft }]}>
                <Text selectable style={[styles.errorText, { color: colors.red }]}>
                  {errorMsg}
                </Text>
              </View>
            ) : null}

            {phase === 'idle' || phase === 'error' ? (
              <Button
                label="打开系统浏览器登录"
                disabled={!origin}
                onPress={() => void startExternalLogin()}
              />
            ) : null}

            {phase === 'discovering' || phase === 'verifying' ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                  {phase === 'discovering' ? '正在准备加密登录通道…' : '正在验证并保存凭证…'}
                </Text>
              </View>
            ) : null}

            {phase === 'waiting' ? (
              <View style={styles.waitingWrap}>
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>
                    等待外部浏览器完成授权…
                  </Text>
                </View>
                <Button
                  label="我已完成登录，立即获取"
                  onPress={() => void checkTransferNow()}
                />
                <View style={styles.secondaryRow}>
                  <Button
                    compact
                    variant="secondary"
                    label="重新打开浏览器"
                    onPress={() => void reopenExternalBrowser()}
                    style={{ flex: 1 }}
                  />
                  <Button
                    compact
                    variant="danger"
                    label="取消等待"
                    onPress={() => {
                      cancelExternalFlow();
                      setPhase('idle');
                      setStatusMsg('已取消等待，可随时重新发起登录。');
                    }}
                  />
                </View>
              </View>
            ) : null}
          </Card>

          <Pressable onPress={switchToWebView} style={styles.fallbackLink}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              外部浏览器不可用？<Text style={{ color: colors.primaryText, fontWeight: '600' }}>改用内置浏览器登录（备用）</Text>
            </Text>
          </Pressable>
        </ScrollView>
      ) : (
        <>
          <View
            style={[
              styles.banner,
              {
                backgroundColor: wvIsError ? colors.redSoft : colors.surfaceAlt,
                borderBottomColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.bannerText, { color: wvIsError ? colors.red : colors.textSecondary }]}>
              {wvStatusMsg}
            </Text>
            <Pressable onPress={switchToExternal}>
              <Text style={{ color: colors.primaryText, fontSize: 12, fontWeight: '600' }}>
                切回外部浏览器
              </Text>
            </Pressable>
            {pageLoading ? <ActivityIndicator size="small" color={colors.primary} /> : null}
          </View>

          {loginUrl ? (
            <WebView
              source={{ uri: loginUrl }}
              sharedCookiesEnabled
              thirdPartyCookiesEnabled
              domStorageEnabled
              javaScriptEnabled
              javaScriptCanOpenWindowsAutomatically
              setSupportMultipleWindows={false}
              onNavigationStateChange={handleNavChange}
              onLoadStart={() => setPageLoading(true)}
              onLoadEnd={() => setPageLoading(false)}
              style={styles.webview}
            />
          ) : (
            <View style={styles.center}>
              <Text style={{ color: colors.textSecondary }}>请先配置 Cloudflare Access 域名。</Text>
            </View>
          )}
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  headerLeft: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '700' },
  host: { fontSize: 11 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    borderCurve: 'continuous',
    minHeight: 32,
    justifyContent: 'center',
  },
  headerBtnText: { fontSize: 12, fontWeight: '600' },
  externalContent: { padding: 16, gap: 16 },
  card: { gap: 14 },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBox: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 18, fontWeight: '700' },
  cardDesc: { fontSize: 13, lineHeight: 20 },
  infoBox: {
    borderRadius: 12,
    borderCurve: 'continuous',
    padding: 12,
    gap: 6,
  },
  infoLine: { fontSize: 12, lineHeight: 18 },
  errorBox: {
    borderRadius: 10,
    borderCurve: 'continuous',
    padding: 10,
  },
  errorText: { fontSize: 12, lineHeight: 17 },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  waitingWrap: { gap: 10 },
  secondaryRow: { flexDirection: 'row', gap: 8 },
  fallbackLink: { alignItems: 'center', paddingVertical: 8 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  bannerText: { flex: 1, fontSize: 12 },
  webview: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
