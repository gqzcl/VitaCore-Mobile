import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { AdminMemoryCounts } from '@/api/types';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ConnectionSetupCard } from '@/components/connection-setup-card';
import { EmptyState } from '@/components/empty-state';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';
import { isolationLabel, isolationTone, isUnauthorizedError } from '@/utils/format';

export function CoreScreen() {
  const colors = useThemeColors();
  const {
    ready,
    activeProfile,
    service,
    connectionStatus,
    connectionError,
    health,
    runtimeMode,
    pendingBadgeCount,
    refreshTick,
    refreshAll,
    refreshPendingCount,
    setServerMode,
    markAuthRequired,
  } = useVitaCore();

  const [counts, setCounts] = useState<AdminMemoryCounts | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [switchingMode, setSwitchingMode] = useState<string | null>(null);
  const [triggeringDream, setTriggeringDream] = useState(false);

  const loadCounts = useCallback(async () => {
    if (!service || connectionStatus !== 'connected') return;
    try {
      const snap = await service.adminMemories({ limit: 1 });
      setCounts(snap.counts);
    } catch (err) {
      if (isUnauthorizedError(err)) {
        markAuthRequired(err instanceof Error ? err.message : undefined);
      }
    }
  }, [service, connectionStatus, markAuthRequired]);

  useEffect(() => {
    void loadCounts();
  }, [loadCounts, refreshTick]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshAll();
      await loadCounts();
    } finally {
      setRefreshing(false);
    }
  }, [refreshAll, loadCounts]);

  const handleSwitchMode = (modeId: string, label: string) => {
    if (runtimeMode?.effective_mode === modeId) return;
    Alert.alert(
      '切换服务端默认情境',
      `确认将默认情境切换为「${label}」(${modeId})？所有未绑定情境的客户端都会立即生效。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确认切换',
          onPress: async () => {
            setSwitchingMode(modeId);
            try {
              await setServerMode(modeId);
            } catch (err) {
              Alert.alert('切换失败', err instanceof Error ? err.message : String(err));
            } finally {
              setSwitchingMode(null);
            }
          },
        },
      ]
    );
  };

  const handleTriggerDream = () => {
    if (!service) return;
    Alert.alert('触发离线做梦', '确认立即在后台入队一次 Light → REM → Deep 干跑？', [
      { text: '取消', style: 'cancel' },
      {
        text: '立即触发',
        onPress: async () => {
          setTriggeringDream(true);
          try {
            const jobId = await service.triggerDream();
            Alert.alert('已入队', `做梦任务已提交：${jobId}\n稍后可在「待审」页查看提案。`);
            void refreshPendingCount();
          } catch (err) {
            if (isUnauthorizedError(err)) {
              markAuthRequired(err instanceof Error ? err.message : undefined);
            } else {
              Alert.alert('触发失败', err instanceof Error ? err.message : String(err));
            }
          } finally {
            setTriggeringDream(false);
          }
        },
      },
    ]);
  };

  if (!ready) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <EmptyState loading title="正在加载配置…" />
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.flex, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} tintColor={colors.primary} />
      }
    >
      {connectionStatus === 'unconfigured' || !activeProfile ? (
        <ConnectionSetupCard />
      ) : null}

      {connectionStatus === 'auth_required' && activeProfile ? (
        <Card style={styles.authCard}>
          <Badge label="需要登录" tone="amber" />
          <Text style={[styles.authTitle, { color: colors.text }]}>
            {activeProfile.authMode === 'cloudflare_access'
              ? 'Cloudflare Access 会话已失效'
              : 'API Key 验证失败'}
          </Text>
          <Text selectable style={[styles.authDesc, { color: colors.textSecondary }]}>
            {connectionError || `请重新验证 ${activeProfile.url}`}
          </Text>
          {activeProfile.authMode === 'cloudflare_access' ? (
            <Button label="通过 Cloudflare Access 登录" onPress={() => router.push('/cf-login')} />
          ) : (
            <Button label="前往设置更新密钥" onPress={() => router.push('/(tabs)/settings')} />
          )}
          <Button label="重试连接" variant="secondary" onPress={() => void handleRefresh()} />
        </Card>
      ) : null}

      {connectionStatus === 'error' && activeProfile ? (
        <Card style={styles.authCard}>
          <Badge label="连接失败" tone="red" />
          <Text style={[styles.authTitle, { color: colors.text }]}>{activeProfile.name}</Text>
          <Text selectable style={[styles.authDesc, { color: colors.textSecondary }]}>
            {connectionError || '无法连接到 VitaCore 后端'}
          </Text>
          <Button label="重试连接" onPress={() => void handleRefresh()} />
          <Button label="检查服务器设置" variant="secondary" onPress={() => router.push('/(tabs)/settings')} />
        </Card>
      ) : null}

      {activeProfile && (connectionStatus === 'connecting' || connectionStatus === 'connected') ? (
        <>
          <Card style={styles.statusCard}>
            <View style={styles.statusTop}>
              <View style={styles.statusLeft}>
                <Text style={[styles.serverName, { color: colors.text }]} numberOfLines={1}>
                  {activeProfile.name}
                </Text>
                <Text selectable style={[styles.serverUrl, { color: colors.textMuted }]} numberOfLines={1}>
                  {activeProfile.url}
                </Text>
              </View>
              <Badge
                label={connectionStatus === 'connected' ? '已连接' : '连接中…'}
                tone={connectionStatus === 'connected' ? 'green' : 'amber'}
              />
            </View>

            <View style={styles.metricsRow}>
              <View style={[styles.metricBox, { backgroundColor: colors.surfaceAlt }]}>
                <Text style={[styles.metricLabel, { color: colors.textMuted }]}>健康延迟</Text>
                <Text style={[styles.metricVal, { color: colors.text }]}>
                  {health ? `${health.latencyMs} ms` : '—'}
                </Text>
              </View>
              <View style={[styles.metricBox, { backgroundColor: colors.surfaceAlt }]}>
                <Text style={[styles.metricLabel, { color: colors.textMuted }]}>召回熔断</Text>
                <Text
                  style={[
                    styles.metricVal,
                    { color: runtimeMode?.recall_fuse?.last_degraded ? colors.red : colors.text },
                  ]}
                >
                  {runtimeMode?.recall_fuse?.last_latency_ms !== undefined
                    ? `${runtimeMode.recall_fuse.last_latency_ms} / ${runtimeMode.recall_fuse.limit_ms} ms`
                    : `${runtimeMode?.recall_fuse?.limit_ms ?? 200} ms`}
                </Text>
              </View>
            </View>

            <View style={styles.tagRow}>
              <Badge
                label={activeProfile.authMode === 'cloudflare_access' ? 'Cloudflare Access' : 'API Key'}
                tone="primary"
              />
              {runtimeMode?.overview?.display_name ? (
                <Badge label={`L0: ${runtimeMode.overview.display_name}`} tone="neutral" />
              ) : null}
              {runtimeMode?.recall_fuse?.last_degraded ? (
                <Badge label="最近召回已降级" tone="red" />
              ) : null}
            </View>
          </Card>

          <View style={styles.grid}>
            <Card style={styles.gridCard}>
              <Text style={[styles.gridLabel, { color: colors.textMuted }]}>情景记忆</Text>
              <Text style={[styles.gridValue, { color: colors.text }]}>
                {counts?.episodes_total ?? '—'}
              </Text>
            </Card>
            <Card style={styles.gridCard}>
              <Text style={[styles.gridLabel, { color: colors.textMuted }]}>图谱事实</Text>
              <Text style={[styles.gridValue, { color: colors.text }]}>
                {counts?.edges_total ?? '—'}
              </Text>
            </Card>
            <Pressable style={styles.gridPress} onPress={() => router.push('/(tabs)/inbox')}>
              <Card style={styles.gridCardFull}>
                <Text style={[styles.gridLabel, { color: colors.amber }]}>统一待审</Text>
                <Text
                  style={[
                    styles.gridValue,
                    { color: pendingBadgeCount > 0 ? colors.amber : colors.text },
                  ]}
                >
                  {pendingBadgeCount}
                </Text>
              </Card>
            </Pressable>
            <Card style={styles.gridCard}>
              <Text style={[styles.gridLabel, { color: colors.textMuted }]}>已隔离</Text>
              <Text style={[styles.gridValue, { color: colors.text }]}>
                {counts?.quarantined_total ?? '—'}
              </Text>
            </Card>
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>快捷操作</Text>
            <View style={styles.actionRow}>
              <Pressable
                style={[styles.actionTile, { backgroundColor: colors.surface, borderColor: colors.border, boxShadow: colors.shadow }]}
                onPress={() => router.push('/quick-record')}
              >
                <MaterialIcons name="add-comment" size={22} color={colors.primary} />
                <Text style={[styles.actionText, { color: colors.text }]}>记一条记忆</Text>
              </Pressable>
              <Pressable
                style={[styles.actionTile, { backgroundColor: colors.surface, borderColor: colors.border, boxShadow: colors.shadow }]}
                onPress={() => router.push('/kb/new')}
              >
                <MaterialIcons name="note-add" size={22} color={colors.indigo} />
                <Text style={[styles.actionText, { color: colors.text }]}>新建档案</Text>
              </Pressable>
              <Pressable
                style={[styles.actionTile, { backgroundColor: colors.surface, borderColor: colors.border, boxShadow: colors.shadow, opacity: triggeringDream ? 0.6 : 1 }]}
                disabled={triggeringDream}
                onPress={handleTriggerDream}
              >
                <MaterialIcons name="bedtime" size={22} color={colors.violet} />
                <Text style={[styles.actionText, { color: colors.text }]}>
                  {triggeringDream ? '触发中…' : '触发做梦'}
                </Text>
              </Pressable>
            </View>
          </View>

          {runtimeMode?.modes?.length ? (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
                服务端默认情境
              </Text>
              <View style={styles.modeList}>
                {runtimeMode.modes.map((m) => {
                  const active = runtimeMode.effective_mode === m.id;
                  return (
                    <Pressable
                      key={m.id}
                      disabled={switchingMode !== null}
                      onPress={() => handleSwitchMode(m.id, m.label)}
                    >
                      <Card
                        style={{
                          ...styles.modeCard,
                          borderColor: active ? colors.primary : colors.border,
                          borderWidth: active ? 1.5 : StyleSheet.hairlineWidth,
                        }}
                      >
                        <View style={styles.modeHeader}>
                          <View style={styles.modeTitleWrap}>
                            <Text style={[styles.modeName, { color: colors.text }]}>
                              {m.label}
                            </Text>
                            <Text style={[styles.modeId, { color: colors.textMuted }]}>{m.id}</Text>
                          </View>
                          <View style={styles.modeBadges}>
                            <Badge
                              label={isolationLabel(m.isolation_policy)}
                              tone={isolationTone(m.isolation_policy)}
                            />
                            {active ? <Badge label="当前" tone="primary" /> : null}
                          </View>
                        </View>
                        {m.description ? (
                          <Text style={[styles.modeDesc, { color: colors.textSecondary }]} numberOfLines={2}>
                            {m.description}
                          </Text>
                        ) : null}
                      </Card>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: 16,
    gap: 14,
    paddingBottom: 32,
  },
  authCard: { gap: 10 },
  authTitle: { fontSize: 18, fontWeight: '700' },
  authDesc: { fontSize: 13, lineHeight: 19 },
  statusCard: { gap: 12 },
  statusTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  statusLeft: { flex: 1, gap: 2 },
  serverName: { fontSize: 19, fontWeight: '700' },
  serverUrl: { fontSize: 12 },
  metricsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  metricBox: {
    flex: 1,
    borderRadius: 12,
    borderCurve: 'continuous',
    padding: 10,
    gap: 3,
  },
  metricLabel: { fontSize: 11, fontWeight: '500' },
  metricVal: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  gridPress: {
    width: '48.5%',
  },
  gridCard: {
    width: '48.5%',
    flexGrow: 1,
    gap: 4,
  },
  gridCardFull: {
    width: '100%',
    gap: 4,
  },
  gridLabel: { fontSize: 12, fontWeight: '600' },
  gridValue: { fontSize: 26, fontWeight: '700', fontVariant: ['tabular-nums'] },
  section: { gap: 8 },
  sectionTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.4, paddingHorizontal: 2 },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionTile: {
    flex: 1,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 6,
  },
  actionText: { fontSize: 12, fontWeight: '600' },
  modeList: { gap: 8 },
  modeCard: { gap: 6 },
  modeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  modeTitleWrap: { flex: 1, gap: 1 },
  modeName: { fontSize: 15, fontWeight: '600' },
  modeId: { fontSize: 11 },
  modeBadges: { flexDirection: 'row', gap: 6 },
  modeDesc: { fontSize: 12, lineHeight: 17 },
});
