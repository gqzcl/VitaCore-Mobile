import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import { VitaCoreClient } from '@/api/client';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';

export function CfLoginScreen() {
  const colors = useThemeColors();
  const { activeProfile, onCloudflareLoginSuccess } = useVitaCore();
  const [probing, setProbing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('请在下方完成 GitHub / Cloudflare Access 登录');
  const [isError, setIsError] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const completedRef = useRef(false);

  const origin = activeProfile?.url?.replace(/\/+$/, '') ?? '';
  const loginUrl = origin ? `${origin}/admin/` : '';
  const host = origin.replace(/^https?:\/\//i, '');

  const verifySession = useCallback(
    async (manual = false) => {
      if (!activeProfile || !origin || completedRef.current) return;
      setProbing(true);
      setIsError(false);
      setStatusMsg('正在验证 Cloudflare Access 会话…');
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
          setIsError(true);
          setStatusMsg(err instanceof Error ? err.message : '尚未检测到有效会话，请先完成登录');
        } else {
          setStatusMsg('等待登录完成后自动验证…');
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
            void verifySession(false);
          }, 450);
        }
      }
    },
    [origin, verifySession]
  );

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
          <Pressable
            onPress={() => void verifySession(true)}
            disabled={probing || !origin}
            style={[styles.headerBtn, { backgroundColor: colors.primarySoft }]}
          >
            {probing ? (
              <ActivityIndicator size="small" color={colors.primaryText} />
            ) : (
              <Text style={[styles.headerBtnText, { color: colors.primaryText }]}>验证连接</Text>
            )}
          </Pressable>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            style={[styles.headerBtn, { backgroundColor: colors.surfaceAlt }]}
          >
            <Text style={[styles.headerBtnText, { color: colors.textSecondary }]}>关闭</Text>
          </Pressable>
        </View>
      </View>

      <View
        style={[
          styles.banner,
          { backgroundColor: isError ? colors.redSoft : colors.surfaceAlt, borderBottomColor: colors.border },
        ]}
      >
        <Text style={[styles.bannerText, { color: isError ? colors.red : colors.textSecondary }]}>
          {statusMsg}
        </Text>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  headerLeft: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  host: {
    fontSize: 11,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    borderCurve: 'continuous',
    minHeight: 32,
    justifyContent: 'center',
  },
  headerBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  bannerText: {
    flex: 1,
    fontSize: 12,
  },
  webview: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
