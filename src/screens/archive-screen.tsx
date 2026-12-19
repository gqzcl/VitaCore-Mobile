import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { KBCategory, KBSearchHit } from '@/api/types';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';
import { formatRelativeTime, isUnauthorizedError } from '@/utils/format';

export function ArchiveScreen() {
  const colors = useThemeColors();
  const { service, connectionStatus, runtimeMode, refreshTick, markAuthRequired } = useVitaCore();

  const [categories, setCategories] = useState<KBCategory[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<KBSearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const activeMode = runtimeMode?.effective_mode || 'default';

  const loadArchive = useCallback(
    async (isRefresh = false) => {
      if (!service || connectionStatus !== 'connected') return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const [catRes, searchRes] = await Promise.all([
          service.kbListCategories(),
          service.kbSearch({
            query: query.trim() || undefined,
            category_slug: selectedCategory || undefined,
            mode: activeMode,
            limit: 50,
          }),
        ]);
        setCategories(catRes.categories);
        setHits(searchRes.items);
      } catch (err) {
        if (isUnauthorizedError(err)) {
          markAuthRequired(err instanceof Error ? err.message : undefined);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [service, connectionStatus, query, selectedCategory, activeMode, markAuthRequired]
  );

  useEffect(() => {
    void loadArchive(false);
  }, [loadArchive, refreshTick]);

  if (connectionStatus === 'unconfigured' || connectionStatus === 'auth_required') {
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <EmptyState
          icon="folder-open"
          title={connectionStatus === 'auth_required' ? '需要重新登录' : '尚未连接 VitaCore'}
          description="连接服务器后即可浏览与编辑知识档案库。"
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
        <View style={styles.searchRow}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => void loadArchive(false)}
            returnKeyType="search"
            placeholder="搜索标题、编号或正文…"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.searchInput,
              { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text },
            ]}
          />
          <Button compact label="搜索" onPress={() => void loadArchive(false)} />
          <Button compact variant="secondary" label="新建" onPress={() => router.push('/kb/new')} />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <Pressable
            onPress={() => setSelectedCategory('')}
            style={[
              styles.chip,
              {
                backgroundColor: selectedCategory === '' ? colors.primarySoft : colors.surfaceAlt,
                borderColor: selectedCategory === '' ? colors.primary : colors.border,
              },
            ]}
          >
            <Text
              style={{
                color: selectedCategory === '' ? colors.primaryText : colors.textSecondary,
                fontSize: 12,
                fontWeight: '600',
              }}
            >
              全部分类
            </Text>
          </Pressable>
          {categories.map((cat) => {
            const active = selectedCategory === cat.slug;
            return (
              <Pressable
                key={cat.category_id}
                onPress={() => setSelectedCategory(cat.slug)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? colors.primaryText : colors.textSecondary,
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  {cat.name} ({cat.record_count})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={hits}
        keyExtractor={(item) => item.record.record_id}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadArchive(true)}
            tintColor={colors.primary}
          />
        }
        ListEmptyComponent={
          <EmptyState
            loading={loading}
            icon="folder-open"
            title="暂无匹配档案"
            description="可以新建一条档案，或切换分类筛选条件。"
            actionLabel="新建档案"
            onAction={() => router.push('/kb/new')}
          />
        }
        renderItem={({ item }) => {
          const rec = item.record;
          return (
            <Pressable onPress={() => router.push(`/kb/${encodeURIComponent(rec.record_code)}`)}>
              <Card style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={styles.rowLeft}>
                    <Badge label={rec.record_code} tone="primary" />
                    <Badge
                      label={rec.status}
                      tone={rec.status === 'active' ? 'green' : 'neutral'}
                    />
                  </View>
                  <Text style={[styles.meta, { color: colors.textMuted }]}>
                    {formatRelativeTime(rec.updated_at)}
                  </Text>
                </View>
                <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
                  {rec.title}
                </Text>
                {rec.summary || item.snippet ? (
                  <Text style={[styles.snippet, { color: colors.textSecondary }]} numberOfLines={2}>
                    {rec.summary || item.snippet}
                  </Text>
                ) : null}
                {rec.tags?.length ? (
                  <View style={styles.tagRow}>
                    {rec.tags.slice(0, 4).map((t) => (
                      <Badge key={t} label={`#${t}`} tone="neutral" />
                    ))}
                  </View>
                ) : null}
              </Card>
            </Pressable>
          );
        }}
      />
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
  card: { gap: 7 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowLeft: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', flex: 1 },
  meta: { fontSize: 11, fontVariant: ['tabular-nums'] },
  title: { fontSize: 15, fontWeight: '700' },
  snippet: { fontSize: 13, lineHeight: 18 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
});
