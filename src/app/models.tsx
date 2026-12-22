import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ManagedModel, ModelEdit, ModelRevision } from '@/api/types';
import type { VitaCoreService } from '@/api/vitacore';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';
import { maskLabel, modelLines, modelScope, previewProposal } from '@/utils/dream-review';
import { formatShortDateTime, isUnauthorizedError } from '@/utils/format';

export default function ModelsRoute() {
  const { run } = useLocalSearchParams<{ run?: string }>();
  const { activeProfile, service, runtimeMode, connectionStatus } = useVitaCore();
  const mode = runtimeMode?.effective_mode || '';
  if (!service || connectionStatus !== 'connected') return <EmptyState title="请先连接 VitaCore" />;
  return <Models key={JSON.stringify([activeProfile?.id, mode, run])} service={service} mode={mode} run={run} />;
}

function Models({ service, mode, run }: { service: VitaCoreService; mode: string; run?: string }) {
  const colors = useThemeColors();
  const { markAuthRequired } = useVitaCore();
  const [filter, setFilter] = useState(run);
  const [query, setQuery] = useState('');
  const [state, setState] = useState<{ items?: ManagedModel[]; error?: string }>({});
  const [tick, setTick] = useState(0);
  const refresh = () => { setState({}); setTick(t => t + 1); };
  useEffect(() => {
    let active = true;
    service.client.getModels(mode, service.tenantId === 'default' ? undefined : service.tenantId, filter).then(
      result => { if (active) setState(result); },
      err => {
        if (!active) return;
        if (isUnauthorizedError(err)) markAuthRequired();
        setState({ error: err.message });
      }
    );
    return () => { active = false; };
  }, [service, mode, tick, filter, markAuthRequired]);

  const items = (state.items ?? []).filter(m => [m.title, m.markdown_content, modelScope(m.scope_domain), ...m.masks.map(maskLabel)]
    .some(value => value.toLowerCase().includes(query.trim().toLowerCase())));
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingHorizontal: 16 }}>
      {filter && <Button variant="ghost" label="正在查看本轮写入 · 查看全部" onPress={() => {
        setFilter(undefined); setQuery(''); refresh();
      }} />}
      <TextInput value={query} onChangeText={setQuery} placeholder="搜标题、正文或假面"
        placeholderTextColor={colors.textMuted} style={[styles.input, { backgroundColor: colors.surface, color: colors.text, marginVertical: 10 }]} />
      <Text style={[styles.meta, { color: colors.textSecondary }]}>
        {items.length} 页 · 置顶后会加入记忆简报，其他页面按话题召回。
      </Text>
      <FlatList
        data={items}
        keyExtractor={item => item.model_page_id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 12, paddingVertical: 14 }}
        onRefresh={refresh}
        refreshing={!state.items && !state.error}
        ListEmptyComponent={<EmptyState title={state.error || (state.items ? '没有匹配的可见页面' : '正在读取…')}
          actionLabel={state.error ? '重试' : undefined} onAction={refresh} />}
        renderItem={({ item }) => <ModelCard key={item.version_no} item={item} service={service} mode={mode}
          refresh={refresh} initialOpen={!!filter} />}
      />
    </View>
  );
}

function ModelCard({ item, service, mode, refresh, initialOpen }: {
  item: ManagedModel; service: VitaCoreService; mode: string; refresh: () => void; initialOpen: boolean;
}) {
  const c = useThemeColors();
  const [open, setOpen] = useState(initialOpen);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [body, setBody] = useState(item.markdown_content);
  const [history, setHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState('');
  const run = [item, ...item.history].find(v => v.dream_run_id)?.dream_run_id;
  const meta = [styles.meta, { color: c.textSecondary }];
  const input = [styles.input, { color: c.text, backgroundColor: c.surfaceAlt }];

  const save = async (changes: Partial<ModelEdit>) => {
    setBusy(true);
    try {
      await service.client.editModel({ model_page_id: item.model_page_id, expected_version: item.version_no, ...changes }, mode, service.tenantId === 'default' ? undefined : service.tenantId);
      refresh();
    } catch (err) {
      Alert.alert('保存失败', err instanceof Error ? err.message : String(err));
    } finally { setBusy(false); }
  };
  const showSource = async () => {
    if (source) { setSource(''); return; }
    if (!run) return;
    setBusy(true);
    try {
      const dream = await service.dream(run);
      const proposal = dream?.proposals?.find(p => {
        const after = p.after_state as { topic_slug?: string; evidence?: { scope_domain?: string } } | null;
        return p.decision === 'accepted' && p.action_type === 'upsert_mental_model' &&
          after?.topic_slug === item.topic_slug && after.evidence?.scope_domain === item.scope_domain;
      });
      if (!dream || !proposal) { Alert.alert('来源梦境暂不可用'); return; }
      const review = previewProposal(proposal);
      setSource([`梦境 · ${formatShortDateTime(dream.run.started_at)}`, ...review.quoteDetails, run].join('\n\n'));
    } finally { setBusy(false); }
  };
  const revisionLabel = (v: ModelRevision) =>
    `v${v.version_no} · ${formatShortDateTime(v.updated_at)} · ${v.origin === 'admin' ? '手动修改' : v.origin === 'dream' ? '梦境整理' : '已有记录'}`;
  return (
    <Card style={{ gap: 9 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} disabled={editing || busy} onPress={() => setOpen(!open)}>
        <Text style={[styles.meta, { color: c.primaryText }]}>
          {modelScope(item.scope_domain)}{item.is_pinned_briefing && ' · 已置顶'}　{open ? '收起' : '展开'}
        </Text>
        <Text style={[styles.title, { color: c.text }]}>{item.title}</Text>
        <Text style={meta}>{revisionLabel(item)}</Text>
      </Pressable>
      {item.masks.length > 0 && <Text style={[styles.meta, { color: item.masks.length > 1 ? c.amber : c.textSecondary }]}>
        来自 {item.masks.map(maskLabel).join('、')}{item.masks.length > 1 && ' · 涉及不同对话，请分开核对'}
      </Text>}
      {open && (editing ? <>
        <TextInput accessibilityLabel="标题" value={title} onChangeText={setTitle} style={input} editable={!busy} />
        <TextInput accessibilityLabel="正文" multiline value={body} onChangeText={setBody}
          style={[...input, { minHeight: 180, textAlignVertical: 'top' }]} editable={!busy} />
        <Text style={meta}>保存为新版本，保留原文和来源。修改后无法整轮回滚这次梦境。</Text>
        <View style={styles.row}>
          <Button variant="secondary" label="取消" disabled={busy} onPress={() => { setTitle(item.title); setBody(item.markdown_content); setEditing(false); }} />
          <Button label="保存修正" disabled={!title.trim() || !body.trim()} loading={busy} onPress={() => void save({ title, markdown_content: body })} />
        </View>
      </> : <>
        {modelLines(item.markdown_content, item.title).map(({ heading, content }, i) =>
          <Text key={i} selectable style={heading ? meta : [styles.body, { color: c.text }]}>{content}</Text>)}
        <View style={styles.row}>
          <Button compact variant="secondary" label={item.is_pinned_briefing ? '取消置顶' : '置顶简报'} disabled={busy} onPress={() =>
            Alert.alert(item.is_pinned_briefing ? '取消置顶？' : '加入记忆简报？', '这会生成新版本，原梦境将无法整轮回滚。', [
              { text: '取消', style: 'cancel' }, { text: '确认', onPress: () => void save({ is_pinned_briefing: !item.is_pinned_briefing }) },
            ])} />
          <Button compact variant="secondary" label="修正" disabled={busy} onPress={() => setEditing(true)} />
          {!!run && <Button compact variant="ghost" label={source ? '收起来源' : '来源梦境'} disabled={busy} onPress={() => void showSource()} />}
          {!!item.history.length && <Button compact variant="ghost" label={history ? '收起历史' : '历史版本'} onPress={() => setHistory(!history)} />}
        </View>
        {!!source && <Text selectable style={meta}>{source}</Text>}
        {history && item.history.map(v => <View key={v.version_no} style={{ padding: 10, borderRadius: 10, backgroundColor: c.codeBg }}>
          <Text style={meta}>{revisionLabel(v)}{v.is_pinned_briefing && ' · 已置顶'}</Text>
          <Text selectable style={[styles.body, { color: c.text }]}>{v.title}{'\n'}{v.markdown_content}</Text>
          {!!v.dream_run_id && <Text selectable style={meta}>{v.dream_run_id}</Text>}
        </View>)}
      </>)}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { borderRadius: 10, padding: 12, fontSize: 15, lineHeight: 22 },
  meta: { fontSize: 13, lineHeight: 20 },
  title: { fontSize: 17, fontWeight: '700', lineHeight: 25, marginVertical: 5 },
  body: { fontSize: 15, lineHeight: 24 },
});
