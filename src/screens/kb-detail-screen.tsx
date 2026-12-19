import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { KBEntryKind, KBRecordDetail } from '@/api/types';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { SegmentedTabs } from '@/components/segmented-tabs';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';
import { formatShortDateTime, isUnauthorizedError } from '@/utils/format';

function renderLinkedBody(text: string, textColor: string, linkColor: string) {
  const parts = text.split(/(\[\[[A-Z]+-\d+\]\])/g);
  return (
    <Text selectable style={{ fontSize: 14, lineHeight: 21, color: textColor }}>
      {parts.map((part, i) => {
        const match = part.match(/^\[\[([A-Z]+-\d+)\]\]$/);
        if (!match) return part;
        const targetCode = match[1];
        return (
          <Text
            key={i}
            onPress={() => router.push(`/kb/${encodeURIComponent(targetCode)}`)}
            style={{ color: linkColor, fontWeight: '700', textDecorationLine: 'underline' }}
          >
            {part}
          </Text>
        );
      })}
    </Text>
  );
}

export function KbDetailScreen() {
  const colors = useThemeColors();
  const { code } = useLocalSearchParams<{ code: string }>();
  const { service, runtimeMode, markAuthRequired } = useVitaCore();
  const [detail, setDetail] = useState<KBRecordDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [entryKind, setEntryKind] = useState<KBEntryKind>('log');
  const [entryText, setEntryText] = useState('');
  const [appending, setAppending] = useState(false);

  const activeMode = runtimeMode?.effective_mode || 'default';

  const load = useCallback(async () => {
    if (!service || !code) return;
    setLoading(true);
    setError(null);
    try {
      const res = await service.kbGetRecord(String(code), activeMode);
      setDetail(res);
    } catch (err) {
      if (isUnauthorizedError(err)) {
        markAuthRequired(err instanceof Error ? err.message : undefined);
      }
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [service, code, activeMode, markAuthRequired]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAppend = async () => {
    if (!service || !detail) return;
    const text = entryText.trim();
    if (!text) return;
    setAppending(true);
    try {
      const res = await service.kbAppendEntry({
        record_code: detail.record.record_code,
        entry_kind: entryKind,
        entry_text: text,
      });
      setEntryText('');
      if (res.pending_review) {
        Alert.alert('已提交待审', '该分类开启了审批策略，追加记录已进入「待审」箱。');
      } else {
        await load();
      }
    } catch (err) {
      Alert.alert('追加失败', err instanceof Error ? err.message : String(err));
    } finally {
      setAppending(false);
    }
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <Stack.Screen options={{ title: String(code || '档案详情') }} />
        <EmptyState loading title="加载档案中…" />
      </View>
    );
  }

  if (error || !detail) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <Stack.Screen options={{ title: String(code || '档案详情') }} />
        <EmptyState
          tone="error"
          icon="error-outline"
          title="读取失败"
          description={error || '档案不存在'}
          actionLabel="重试"
          onAction={() => void load()}
        />
      </View>
    );
  }

  const rec = detail.record;
  const metaEntries = Object.entries(rec.metadata ?? {}).filter(
    ([, v]) => v !== undefined && v !== null && String(v) !== ''
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: rec.record_code }} />

      <Card style={styles.card}>
        <View style={styles.badgeRow}>
          <Badge label={rec.record_code} tone="primary" />
          <Badge label={rec.category_slug} tone="neutral" />
          <Badge label={`v${rec.current_version}`} tone="neutral" />
          <Badge label={rec.status} tone={rec.status === 'active' ? 'green' : 'amber'} />
          <Badge label={rec.scope_domain} tone="indigo" />
        </View>
        <Text selectable style={[styles.title, { color: colors.text }]}>
          {rec.title}
        </Text>
        {rec.summary ? (
          <Text selectable style={[styles.summary, { color: colors.textSecondary }]}>
            {rec.summary}
          </Text>
        ) : null}
        {rec.tags?.length ? (
          <View style={styles.badgeRow}>
            {rec.tags.map((t) => (
              <Badge key={t} label={`#${t}`} tone="neutral" />
            ))}
          </View>
        ) : null}
      </Card>

      {metaEntries.length > 0 ? (
        <Card style={styles.card}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>结构化字段</Text>
          {metaEntries.map(([k, v]) => (
            <View key={k} style={styles.metaRow}>
              <Text style={[styles.metaKey, { color: colors.textMuted }]}>{k}</Text>
              <Text selectable style={[styles.metaVal, { color: colors.text }]}>
                {typeof v === 'object' ? JSON.stringify(v) : String(v)}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}

      <Card style={styles.card}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>正文</Text>
        {rec.body_markdown
          ? renderLinkedBody(rec.body_markdown, colors.text, colors.primaryText)
          : <Text style={{ color: colors.textMuted, fontSize: 13 }}>（空正文）</Text>}
      </Card>

      {detail.outgoing_links.length > 0 || detail.incoming_links.length > 0 ? (
        <Card style={styles.card}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>关联档案</Text>
          {[...detail.outgoing_links, ...detail.incoming_links].map((link) => (
            <Pressable
              key={link.link_id}
              onPress={() => router.push(`/kb/${encodeURIComponent(link.peer_record_code)}`)}
              style={[styles.linkRow, { borderColor: colors.border }]}
            >
              <Badge label={link.peer_record_code} tone="primary" />
              <Text style={[styles.linkTitle, { color: colors.text }]} numberOfLines={1}>
                {link.peer_title}
              </Text>
              <Badge label={link.relation_type} tone="neutral" />
            </Pressable>
          ))}
        </Card>
      ) : null}

      <Card style={styles.card}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>追加时间线日志</Text>
        <SegmentedTabs<KBEntryKind>
          value={entryKind}
          onChange={setEntryKind}
          items={[
            { key: 'log', label: '日志' },
            { key: 'note', label: '备注' },
            { key: 'milestone', label: '里程碑' },
            { key: 'incident', label: '故障' },
          ]}
        />
        <TextInput
          value={entryText}
          onChangeText={setEntryText}
          multiline
          placeholder="记录进展、结论或变更原因…"
          placeholderTextColor={colors.textMuted}
          style={[
            styles.entryInput,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
          ]}
        />
        <Button label="追加记录" compact loading={appending} disabled={!entryText.trim()} onPress={() => void handleAppend()} />
      </Card>

      <Card style={styles.card}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
          时间线 ({detail.entries?.length ?? 0})
        </Text>
        {!detail.entries?.length ? (
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>暂无追加记录。</Text>
        ) : (
          detail.entries.map((e) => (
            <View key={e.entry_id} style={[styles.timelineItem, { borderLeftColor: colors.primary }]}>
              <View style={styles.badgeRow}>
                <Badge label={e.entry_kind} tone="neutral" />
                <Text style={[styles.metaKey, { color: colors.textMuted }]}>
                  {formatShortDateTime(e.created_at)}
                </Text>
              </View>
              <Text selectable style={{ fontSize: 13, lineHeight: 19, color: colors.text }}>
                {e.entry_text}
              </Text>
            </View>
          ))
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  card: { gap: 10 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  title: { fontSize: 20, fontWeight: '700', lineHeight: 26 },
  summary: { fontSize: 14, lineHeight: 20 },
  sectionTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.4 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  metaKey: { fontSize: 12 },
  metaVal: { fontSize: 12, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  linkTitle: { flex: 1, fontSize: 13, fontWeight: '500' },
  entryInput: {
    minHeight: 74,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 10,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  timelineItem: {
    borderLeftWidth: 2,
    paddingLeft: 10,
    gap: 4,
    paddingVertical: 2,
  },
});
