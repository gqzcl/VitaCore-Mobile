import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { GraveyardEntry, MemoryEpisodeRecord, RecallPacket } from '@/api/types';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { SegmentedTabs } from '@/components/segmented-tabs';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';
import { formatRelativeTime, isUnauthorizedError } from '@/utils/format';

type MemoryTab = 'recall' | 'episodes' | 'graveyard';
const SCOPE_FILTERS = ['all', 'work', 'personal_life', 'general'];

export function MemoryScreen() {
  const colors = useThemeColors();
  const { service, connectionStatus, runtimeMode, refreshTick, markAuthRequired } = useVitaCore();

  const [tab, setTab] = useState<MemoryTab>('recall');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);

  const [recallRes, setRecallRes] = useState<RecallPacket | null>(null);
  const [episodes, setEpisodes] = useState<MemoryEpisodeRecord[]>([]);
  const [scopeFilter, setScopeFilter] = useState('all');
  const [deadEnds, setDeadEnds] = useState<GraveyardEntry[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const activeMode = runtimeMode?.effective_mode || 'default';

  const runRecall = useCallback(async () => {
    if (!service || !query.trim()) return;
    setLoading(true);
    try {
      const res = await service.recall(query.trim(), activeMode);
      setRecallRes(res);
    } catch (err) {
      if (isUnauthorizedError(err)) {
        markAuthRequired(err instanceof Error ? err.message : undefined);
      } else {
        Alert.alert('召回失败', err instanceof Error ? err.message : String(err));
      }
    } finally {
      setLoading(false);
    }
  }, [service, query, activeMode, markAuthRequired]);

  const loadEpisodes = useCallback(
    async (isRefresh = false) => {
      if (!service || connectionStatus !== 'connected') return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const snap = await service.adminMemories({
          scope: scopeFilter === 'all' ? undefined : scopeFilter,
          q: query.trim() || undefined,
          limit: 60,
        });
        setEpisodes(snap.episodes);
      } catch (err) {
        if (isUnauthorizedError(err)) {
          markAuthRequired(err instanceof Error ? err.message : undefined);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [service, connectionStatus, scopeFilter, query, markAuthRequired]
  );

  const loadGraveyard = useCallback(
    async (isRefresh = false) => {
      if (!service || connectionStatus !== 'connected') return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const entries = await service.deadEnds(query.trim());
        setDeadEnds(entries);
      } catch (err) {
        if (isUnauthorizedError(err)) {
          markAuthRequired(err instanceof Error ? err.message : undefined);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [service, connectionStatus, query, markAuthRequired]
  );

  useEffect(() => {
    if (connectionStatus !== 'connected') return;
    if (tab === 'episodes') void loadEpisodes();
    else if (tab === 'graveyard') void loadGraveyard();
  }, [tab, connectionStatus, refreshTick, scopeFilter, loadEpisodes, loadGraveyard]);

  const handleSearchSubmit = () => {
    if (tab === 'recall') void runRecall();
    else if (tab === 'episodes') void loadEpisodes();
    else void loadGraveyard();
  };

  const handleTogglePin = async (ep: MemoryEpisodeRecord) => {
    if (!service) return;
    try {
      await service.adminUpdateEpisode({
        episode_id: ep.episode_id,
        action: 'update',
        is_pinned: !ep.is_pinned,
      });
      await loadEpisodes(true);
    } catch (err) {
      Alert.alert('操作失败', err instanceof Error ? err.message : String(err));
    }
  };

  const handleForgetEpisode = (ep: MemoryEpisodeRecord) => {
    if (!service) return;
    Alert.alert('遗忘该记忆', ep.summary_text, [
      { text: '取消', style: 'cancel' },
      {
        text: '仅删除',
        style: 'destructive',
        onPress: async () => {
          try {
            await service.adminDeleteEpisode(ep.episode_id, false);
            await loadEpisodes(true);
          } catch (err) {
            Alert.alert('删除失败', err instanceof Error ? err.message : String(err));
          }
        },
      },
      {
        text: '删除并立墓碑',
        style: 'destructive',
        onPress: async () => {
          try {
            await service.adminDeleteEpisode(ep.episode_id, true, '移动端人工遗忘');
            await loadEpisodes(true);
          } catch (err) {
            Alert.alert('删除失败', err instanceof Error ? err.message : String(err));
          }
        },
      },
    ]);
  };

  if (connectionStatus === 'unconfigured' || connectionStatus === 'auth_required') {
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <EmptyState
          icon="psychology"
          title={connectionStatus === 'auth_required' ? '需要重新登录' : '尚未连接 VitaCore'}
          description="连接服务器后即可检索回忆、浏览流水和查看墓园避坑记录。"
          actionLabel={connectionStatus === 'auth_required' ? 'Cloudflare 登录' : '前往概览配置'}
          onAction={() =>
            router.push(connectionStatus === 'auth_required' ? '/cf-login' : '/(tabs)')
          }
        />
      </View>
    );
  }

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <View style={styles.topControls}>
        <SegmentedTabs<MemoryTab | 'models'>
          scrollable
          value={tab}
          onChange={key => key === 'models' ? router.push('/models') : setTab(key)}
          items={[
            { key: 'recall', label: '召回搜索' },
            { key: 'episodes', label: '情景流水' },
            { key: 'models', label: '心智模型' },
            { key: 'graveyard', label: '死胡同墓园' },
          ]}
        />
        <View style={styles.searchRow}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={handleSearchSubmit}
            returnKeyType="search"
            placeholder={
              tab === 'recall'
                ? '例如：上周 部署 / 咖啡偏好'
                : tab === 'episodes'
                  ? '筛选情景内容…'
                  : '检索死胡同教训（可留空）'
            }
            placeholderTextColor={colors.textMuted}
            style={[
              styles.searchInput,
              { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text },
            ]}
          />
          <Button compact label="搜索" onPress={handleSearchSubmit} loading={loading} />
        </View>
        {tab === 'episodes' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {SCOPE_FILTERS.map((s) => {
              const active = scopeFilter === s;
              return (
                <Pressable
                  key={s}
                  onPress={() => setScopeFilter(s)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? colors.primaryText : colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
                    {s === 'all' ? '全部域' : s}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      {tab === 'recall' ? (
        <ScrollView contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled">
          {!recallRes ? (
            <EmptyState
              icon="search"
              title="混合 RRF 召回"
              description="支持语义、词法、图谱与相对时间（如「昨天」「上周 部署」）。"
            />
          ) : (
            <View style={styles.resultGap}>
              <View style={styles.metaRow}>
                <Badge label={`${recallRes.latency_ms} ms`} tone={recallRes.degraded ? 'red' : 'green'} />
                <Badge label={`${recallRes.included_tokens} tokens`} tone="neutral" />
                {recallRes.degraded ? <Badge label="已降级" tone="red" /> : null}
                {recallRes.subconscious_hints.length > 0 ? (
                  <Badge label={`潜意识线索 ${recallRes.subconscious_hints.length}`} tone="violet" />
                ) : null}
              </View>

              {recallRes.graveyard_warnings.length > 0 ? (
                <View style={styles.group}>
                  <Text style={[styles.groupTitle, { color: colors.red }]}>墓园警告</Text>
                  {recallRes.graveyard_warnings.map((w) => (
                    <Card key={w.id} style={styles.itemCard}>
                      <Badge label={w.scope_domain} tone="red" />
                      <Text selectable style={[styles.bodyText, { color: colors.text }]}>
                        {w.content}
                      </Text>
                    </Card>
                  ))}
                </View>
              ) : null}

              {recallRes.observations && recallRes.observations.length > 0 ? (
                <View style={styles.group}>
                  <Text style={[styles.groupTitle, { color: colors.indigo }]}>跨会话观察</Text>
                  {recallRes.observations.map((o, idx) => (
                    <Card key={idx} style={styles.itemCard}>
                      <Badge label={o.scope_domain} tone="indigo" />
                      <Text selectable style={[styles.bodyText, { color: colors.text }]}>
                        {o.summary}
                      </Text>
                    </Card>
                  ))}
                </View>
              ) : null}

              <View style={styles.group}>
                <Text style={[styles.groupTitle, { color: colors.textSecondary }]}>
                  显式召回 ({recallRes.explicit_facts.length})
                </Text>
                {recallRes.explicit_facts.length === 0 ? (
                  <Text style={{ color: colors.textMuted, fontSize: 13 }}>未命中显式记忆。</Text>
                ) : (
                  recallRes.explicit_facts.map((f) => (
                    <Card key={f.id} style={styles.itemCard}>
                      <View style={styles.rowBetween}>
                        <View style={styles.rowLeft}>
                          <Badge label={f.kind} tone="primary" />
                          <Badge label={f.scope_domain} tone="neutral" />
                        </View>
                        <Text style={[styles.meta, { color: colors.textMuted }]}>
                          {f.score.toFixed(2)}
                        </Text>
                      </View>
                      <Text selectable style={[styles.bodyText, { color: colors.text }]}>
                        {f.content}
                      </Text>
                    </Card>
                  ))
                )}
              </View>
            </View>
          )}
        </ScrollView>
      ) : null}

      {tab === 'episodes' ? (
        <FlatList
          data={episodes}
          keyExtractor={(item) => item.episode_id}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadEpisodes(true)}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              loading={loading}
              icon="history"
              title="暂无情景记忆"
              description="尝试切换作用域筛选或清空搜索词。"
            />
          }
          renderItem={({ item }) => (
            <Card style={styles.itemCard}>
              <View style={styles.rowBetween}>
                <View style={styles.rowLeft}>
                  <Badge label={item.scope_domain} tone="neutral" />
                  <Badge
                    label={item.trust_state}
                    tone={item.trust_state === 'verified' ? 'green' : 'amber'}
                  />
                  {item.is_pinned ? <Badge label="置顶" tone="primary" /> : null}
                </View>
                <Text style={[styles.meta, { color: colors.textMuted }]}>
                  {formatRelativeTime(item.occurred_at)}
                </Text>
              </View>
              <Text selectable style={[styles.bodyText, { color: colors.text }]}>
                {item.summary_text}
              </Text>
              <View style={styles.epActions}>
                <Pressable onPress={() => void handleTogglePin(item)} style={styles.inlineBtn}>
                  <MaterialIcons
                    name={item.is_pinned ? 'push-pin' : 'outlined-flag'}
                    size={16}
                    color={item.is_pinned ? colors.primary : colors.textSecondary}
                  />
                  <Text style={{ fontSize: 12, color: item.is_pinned ? colors.primaryText : colors.textSecondary }}>
                    {item.is_pinned ? '取消置顶' : '置顶'}
                  </Text>
                </Pressable>
                <Pressable onPress={() => handleForgetEpisode(item)} style={styles.inlineBtn}>
                  <MaterialIcons name="delete-outline" size={16} color={colors.red} />
                  <Text style={{ fontSize: 12, color: colors.red }}>遗忘</Text>
                </Pressable>
              </View>
            </Card>
          )}
        />
      ) : null}

      {tab === 'graveyard' ? (
        <FlatList
          data={deadEnds}
          keyExtractor={(item) => item.rule_id}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadGraveyard(true)}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              loading={loading}
              icon="warning-amber"
              title="墓园暂无匹配记录"
              description="历史死胡同和避坑教训会在这里展示。"
            />
          }
          renderItem={({ item }) => (
            <Card style={styles.itemCard}>
              <View style={styles.rowBetween}>
                <Text style={[styles.deadTitle, { color: colors.text }]} numberOfLines={2}>
                  {item.title}
                </Text>
                <Badge label={`消耗 ${item.effort_burned}`} tone="red" />
              </View>
              <Text selectable style={[styles.deadLine, { color: colors.textSecondary }]}>
                失败方案：{item.abandoned_approach}
              </Text>
              <Text selectable style={[styles.deadLine, { color: colors.red }]}>
                原因：{item.failure_reason}
              </Text>
              <Text selectable style={[styles.deadLine, { color: colors.green }]}>
                替代方案：{item.working_alternative}
              </Text>
            </Card>
          )}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topControls: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, gap: 10 },
  searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  searchInput: {
    flex: 1,
    minHeight: 40,
    borderRadius: 11,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  chipRow: { gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  listContent: { padding: 16, paddingTop: 8, gap: 10, paddingBottom: 32 },
  resultGap: { gap: 14 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  group: { gap: 8 },
  groupTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.3 },
  itemCard: { gap: 8 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowLeft: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, flex: 1 },
  meta: { fontSize: 11, fontVariant: ['tabular-nums'] },
  bodyText: { fontSize: 14, lineHeight: 20 },
  epActions: { flexDirection: 'row', gap: 16, paddingTop: 2 },
  inlineBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  deadTitle: { fontSize: 15, fontWeight: '700', flex: 1 },
  deadLine: { fontSize: 13, lineHeight: 19 },
});
