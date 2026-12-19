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
  TextInput,
  View,
} from 'react-native';
import type {
  CandidateFact,
  DreamInspectResult,
  KBWriteProposal,
  MaskLessonItem,
  MemoryEditProposalRecord,
  MemoryEpisodeRecord,
} from '@/api/types';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { SegmentedTabs } from '@/components/segmented-tabs';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';
import { formatRelativeTime, isUnauthorizedError, safePrettyJson } from '@/utils/format';

type InboxFilter = 'all' | 'dream' | 'memory' | 'kb' | 'mask';

export function InboxScreen() {
  const colors = useThemeColors();
  const {
    service,
    connectionStatus,
    refreshTick,
    refreshPendingCount,
    markAuthRequired,
  } = useVitaCore();

  const [filter, setFilter] = useState<InboxFilter>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [dream, setDream] = useState<DreamInspectResult | null>(null);
  const [excludedDreamIds, setExcludedDreamIds] = useState<Record<string, boolean>>({});
  const [showDiary, setShowDiary] = useState(false);
  const [showDiff, setShowDiff] = useState(false);

  const [candidateFacts, setCandidateFacts] = useState<CandidateFact[]>([]);
  const [candidateEpisodes, setCandidateEpisodes] = useState<MemoryEpisodeRecord[]>([]);
  const [editProposals, setEditProposals] = useState<MemoryEditProposalRecord[]>([]);
  const [kbProposals, setKbProposals] = useState<KBWriteProposal[]>([]);
  const [maskLessons, setMaskLessons] = useState<MaskLessonItem[]>([]);
  const [lessonDrafts, setLessonDrafts] = useState<Record<string, string>>({});

  const loadAll = useCallback(
    async (isRefresh = false) => {
      if (!service || connectionStatus !== 'connected') {
        setLoading(false);
        return;
      }
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const [dreamRes, memRes, kbRes, maskRes] = await Promise.allSettled([
          service.dream(),
          service.adminMemories({ limit: 50 }),
          service.kbListProposals('pending'),
          service.getMaskLessons(),
        ]);

        const unauthorizedHit = [dreamRes, memRes, kbRes, maskRes].find(
          (r) => r.status === 'rejected' && isUnauthorizedError(r.reason)
        );
        if (unauthorizedHit && unauthorizedHit.status === 'rejected') {
          markAuthRequired(unauthorizedHit.reason instanceof Error ? unauthorizedHit.reason.message : undefined);
          return;
        }

        if (dreamRes.status === 'fulfilled') {
          setDream(dreamRes.value);
          setExcludedDreamIds({});
        }
        if (memRes.status === 'fulfilled') {
          setCandidateFacts(memRes.value.candidate_facts);
          setCandidateEpisodes(memRes.value.candidate_episodes);
          setEditProposals(memRes.value.edit_proposals.filter((p) => p.status === 'pending' || !p.status));
        }
        if (kbRes.status === 'fulfilled') {
          setKbProposals(kbRes.value.proposals ?? []);
        }
        if (maskRes.status === 'fulfilled') {
          const pending = maskRes.value.items.filter((m) => m.status === 'pending');
          setMaskLessons(pending);
          setLessonDrafts(
            Object.fromEntries(pending.map((m) => [m.id, m.lesson]))
          );
        }
        void refreshPendingCount(service);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [service, connectionStatus, refreshPendingCount, markAuthRequired]
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll, refreshTick]);

  const dreamPendingProposals = (dream?.proposals ?? []).filter(
    (p) => !p.decision || p.decision === 'pending'
  );
  const excludedList = dreamPendingProposals
    .filter((p) => excludedDreamIds[p.proposal_id])
    .map((p) => p.proposal_id);

  const dreamCount = dreamPendingProposals.length;
  const memCount = candidateFacts.length + candidateEpisodes.length + editProposals.length;
  const kbCount = kbProposals.length;
  const maskCount = maskLessons.length;
  const totalCount = dreamCount + memCount + kbCount + maskCount;

  const handleDreamDecision = (action: 'accept' | 'partial_accept' | 'reject') => {
    if (!service || !dream?.run) return;
    const labelMap = {
      accept: '整批采纳全部梦境提案',
      partial_accept: `部分采纳（排除 ${excludedList.length} 项）`,
      reject: '驳回整批梦境提案',
    };
    Alert.alert('确认梦境审批', `${labelMap[action]}？\nRun: ${dream.run.dream_run_id}`, [
      { text: '取消', style: 'cancel' },
      {
        text: '确认',
        style: action === 'reject' ? 'destructive' : 'default',
        onPress: async () => {
          setBusyKey('dream');
          try {
            await service.decideDream(dream.run.dream_run_id, action, excludedList);
            await loadAll(true);
          } catch (err) {
            Alert.alert('审批失败', err instanceof Error ? err.message : String(err));
          } finally {
            setBusyKey(null);
          }
        },
      },
    ]);
  };

  const handleEdge = (edge: CandidateFact, action: 'approve' | 'reject') => {
    if (!service) return;
    Alert.alert(action === 'approve' ? '批准候选事实' : '驳回候选事实', edge.fact_sentence, [
      { text: '取消', style: 'cancel' },
      {
        text: action === 'approve' ? '批准' : '驳回',
        style: action === 'reject' ? 'destructive' : 'default',
        onPress: async () => {
          setBusyKey(`edge:${edge.edge_id}`);
          try {
            await service.adminUpdateEdge({ edge_id: edge.edge_id, action });
            await loadAll(true);
          } catch (err) {
            Alert.alert('操作失败', err instanceof Error ? err.message : String(err));
          } finally {
            setBusyKey(null);
          }
        },
      },
    ]);
  };

  const handleEpisode = (ep: MemoryEpisodeRecord, action: 'approve' | 'reject') => {
    if (!service) return;
    Alert.alert(action === 'approve' ? '批准候选情景' : '驳回候选情景', ep.summary_text, [
      { text: '取消', style: 'cancel' },
      {
        text: action === 'approve' ? '批准' : '驳回',
        style: action === 'reject' ? 'destructive' : 'default',
        onPress: async () => {
          setBusyKey(`ep:${ep.episode_id}`);
          try {
            await service.adminUpdateEpisode({ episode_id: ep.episode_id, action });
            await loadAll(true);
          } catch (err) {
            Alert.alert('操作失败', err instanceof Error ? err.message : String(err));
          } finally {
            setBusyKey(null);
          }
        },
      },
    ]);
  };

  const handleEditProposal = (p: MemoryEditProposalRecord, action: 'approve' | 'reject') => {
    if (!service) return;
    Alert.alert(action === 'approve' ? '采纳记忆修改' : '驳回记忆修改', p.reason || p.target_table, [
      { text: '取消', style: 'cancel' },
      {
        text: action === 'approve' ? '采纳' : '驳回',
        style: action === 'reject' ? 'destructive' : 'default',
        onPress: async () => {
          setBusyKey(`prop:${p.proposal_id}`);
          try {
            await service.adminReviewProposal(p.proposal_id, action);
            await loadAll(true);
          } catch (err) {
            Alert.alert('操作失败', err instanceof Error ? err.message : String(err));
          } finally {
            setBusyKey(null);
          }
        },
      },
    ]);
  };

  const handleKbProposal = (p: KBWriteProposal, action: 'approve' | 'reject') => {
    if (!service) return;
    Alert.alert(
      action === 'approve' ? '批准档案提案' : '驳回档案提案',
      `${p.action_type} · ${p.target_record_code || p.category_slug}\n${p.change_note || ''}`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: action === 'approve' ? '批准' : '驳回',
          style: action === 'reject' ? 'destructive' : 'default',
          onPress: async () => {
            setBusyKey(`kb:${p.proposal_id}`);
            try {
              await service.kbReviewProposal(p.proposal_id, action);
              await loadAll(true);
            } catch (err) {
              Alert.alert('操作失败', err instanceof Error ? err.message : String(err));
            } finally {
              setBusyKey(null);
            }
          },
        },
      ]
    );
  };

  const handleMaskLesson = (item: MaskLessonItem, status: 'approved' | 'rejected') => {
    if (!service) return;
    const lesson = (lessonDrafts[item.id] ?? item.lesson).trim();
    Alert.alert(status === 'approved' ? '采纳假面课业' : '驳回假面课业', lesson || item.summary, [
      { text: '取消', style: 'cancel' },
      {
        text: status === 'approved' ? '采纳' : '驳回',
        style: status === 'rejected' ? 'destructive' : 'default',
        onPress: async () => {
          setBusyKey(`mask:${item.id}`);
          try {
            await service.reviewMaskLesson({ id: item.id, status, lesson });
            await loadAll(true);
          } catch (err) {
            Alert.alert('操作失败', err instanceof Error ? err.message : String(err));
          } finally {
            setBusyKey(null);
          }
        },
      },
    ]);
  };

  if (connectionStatus === 'unconfigured' || connectionStatus === 'auth_required') {
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <EmptyState
          icon="lock-outline"
          title={connectionStatus === 'auth_required' ? '需要重新登录' : '尚未连接 VitaCore'}
          description="请先完成连接与鉴权后再查看统一待审箱。"
          actionLabel={connectionStatus === 'auth_required' ? 'Cloudflare 登录' : '前往概览配置'}
          onAction={() =>
            router.push(connectionStatus === 'auth_required' ? '/cf-login' : '/(tabs)')
          }
        />
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.flex, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void loadAll(true)} tintColor={colors.primary} />
      }
    >
      <SegmentedTabs<InboxFilter>
        scrollable
        value={filter}
        onChange={setFilter}
        items={[
          { key: 'all', label: '全部', badge: totalCount },
          { key: 'dream', label: '梦境', badge: dreamCount },
          { key: 'memory', label: '记忆', badge: memCount },
          { key: 'kb', label: '档案', badge: kbCount },
          { key: 'mask', label: '假面', badge: maskCount },
        ]}
      />

      {loading ? (
        <EmptyState loading title="正在拉取待审项…" />
      ) : null}

      {!loading && totalCount === 0 ? (
        <EmptyState
          icon="done-all"
          title="没有待审事项"
          description="梦境提案、候选记忆、档案变更与假面课业都已处理完毕。"
          actionLabel="刷新"
          onAction={() => void loadAll(true)}
        />
      ) : null}

      {!loading && (filter === 'all' || filter === 'dream') && dreamPendingProposals.length > 0 && dream ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            梦境提案 ({dreamPendingProposals.length})
          </Text>
          <Card style={styles.block}>
            <View style={styles.rowBetween}>
              <Badge label={dream.run.status} tone="violet" />
              <Text selectable style={[styles.meta, { color: colors.textMuted }]}>
                {formatRelativeTime(dream.run.started_at)}
              </Text>
            </View>
            <Text selectable style={[styles.monoSmall, { color: colors.textMuted }]}>
              Run: {dream.run.dream_run_id}
            </Text>

            <View style={styles.toggleLinks}>
              {dream.narrative_diary ? (
                <Pressable onPress={() => setShowDiary((v) => !v)}>
                  <Text style={{ color: colors.primaryText, fontSize: 13, fontWeight: '600' }}>
                    {showDiary ? '收起 DREAMS.md' : '展开 DREAMS.md 日记'}
                  </Text>
                </Pressable>
              ) : null}
              {dream.unified_diff_md ? (
                <Pressable onPress={() => setShowDiff((v) => !v)}>
                  <Text style={{ color: colors.primaryText, fontSize: 13, fontWeight: '600' }}>
                    {showDiff ? '收起 Unified Diff' : '展开 Unified Diff'}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {showDiary && dream.narrative_diary ? (
              <Text selectable style={[styles.codeBox, { backgroundColor: colors.codeBg, color: colors.text }]}>
                {dream.narrative_diary}
              </Text>
            ) : null}
            {showDiff && dream.unified_diff_md ? (
              <Text selectable style={[styles.codeBox, { backgroundColor: colors.codeBg, color: colors.text }]}>
                {dream.unified_diff_md}
              </Text>
            ) : null}

            <View style={styles.listGap}>
              {dreamPendingProposals.map((p) => {
                const excluded = Boolean(excludedDreamIds[p.proposal_id]);
                return (
                  <Pressable
                    key={p.proposal_id}
                    onPress={() =>
                      setExcludedDreamIds((prev) => ({
                        ...prev,
                        [p.proposal_id]: !prev[p.proposal_id],
                      }))
                    }
                    style={[
                      styles.subCard,
                      {
                        borderColor: excluded ? colors.border : colors.primary + '55',
                        backgroundColor: excluded ? colors.surfaceAlt : colors.primarySoft,
                      },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <View style={styles.rowLeft}>
                        <MaterialIcons
                          name={excluded ? 'check-box-outline-blank' : 'check-box'}
                          size={18}
                          color={excluded ? colors.textMuted : colors.primary}
                        />
                        <Badge label={`${p.phase} · ${p.action_type}`} tone="neutral" />
                        <Badge
                          label={p.risk_level}
                          tone={p.risk_level === 'high' ? 'red' : 'amber'}
                        />
                      </View>
                    </View>
                    <Text selectable style={[styles.bodySmall, { color: colors.text }]}>
                      {safePrettyJson(p.after_state, 420)}
                    </Text>
                    {p.evidence_quotes?.length ? (
                      <Text selectable style={[styles.quote, { color: colors.textSecondary }]}>
                        证据：{p.evidence_quotes[0]}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.actionRow}>
              <Button
                compact
                variant="success"
                label="整批采纳"
                loading={busyKey === 'dream'}
                onPress={() => handleDreamDecision('accept')}
                style={styles.flex}
              />
              {excludedList.length > 0 ? (
                <Button
                  compact
                  variant="primary"
                  label={`部分采纳 (${dreamPendingProposals.length - excludedList.length})`}
                  loading={busyKey === 'dream'}
                  onPress={() => handleDreamDecision('partial_accept')}
                  style={styles.flex}
                />
              ) : null}
              <Button
                compact
                variant="danger"
                label="驳回"
                loading={busyKey === 'dream'}
                onPress={() => handleDreamDecision('reject')}
              />
            </View>
          </Card>
        </View>
      ) : null}

      {!loading && (filter === 'all' || filter === 'memory') && memCount > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            记忆待审 ({memCount})
          </Text>
          {candidateFacts.map((edge) => (
            <Card key={edge.edge_id} style={styles.itemCard}>
              <View style={styles.rowBetween}>
                <View style={styles.rowLeft}>
                  <Badge label="候选事实" tone="indigo" />
                  <Badge label={edge.scope_domain} tone="neutral" />
                </View>
                <Text style={[styles.meta, { color: colors.textMuted }]}>
                  {(edge.confidence * 100).toFixed(0)}%
                </Text>
              </View>
              <Text selectable style={[styles.itemBody, { color: colors.text }]}>
                {edge.fact_sentence}
              </Text>
              {edge.source_quotes?.length ? (
                <Text selectable style={[styles.quote, { color: colors.textSecondary }]}>
                  引证：{edge.source_quotes[0]}
                </Text>
              ) : null}
              <View style={styles.actionRow}>
                <Button
                  compact
                  variant="success"
                  label="批准"
                  loading={busyKey === `edge:${edge.edge_id}`}
                  onPress={() => handleEdge(edge, 'approve')}
                  style={styles.flex}
                />
                <Button
                  compact
                  variant="danger"
                  label="驳回"
                  loading={busyKey === `edge:${edge.edge_id}`}
                  onPress={() => handleEdge(edge, 'reject')}
                  style={styles.flex}
                />
              </View>
            </Card>
          ))}

          {candidateEpisodes.map((ep) => (
            <Card key={ep.episode_id} style={styles.itemCard}>
              <View style={styles.rowBetween}>
                <View style={styles.rowLeft}>
                  <Badge label="候选情景" tone="amber" />
                  <Badge label={ep.scope_domain} tone="neutral" />
                </View>
                <Text style={[styles.meta, { color: colors.textMuted }]}>
                  {formatRelativeTime(ep.occurred_at)}
                </Text>
              </View>
              <Text selectable style={[styles.itemBody, { color: colors.text }]}>
                {ep.summary_text}
              </Text>
              <View style={styles.actionRow}>
                <Button
                  compact
                  variant="success"
                  label="批准"
                  loading={busyKey === `ep:${ep.episode_id}`}
                  onPress={() => handleEpisode(ep, 'approve')}
                  style={styles.flex}
                />
                <Button
                  compact
                  variant="danger"
                  label="驳回"
                  loading={busyKey === `ep:${ep.episode_id}`}
                  onPress={() => handleEpisode(ep, 'reject')}
                  style={styles.flex}
                />
              </View>
            </Card>
          ))}

          {editProposals.map((p) => (
            <Card key={p.proposal_id} style={styles.itemCard}>
              <View style={styles.rowBetween}>
                <View style={styles.rowLeft}>
                  <Badge label={`修改 · ${p.target_table}`} tone="violet" />
                  <Badge label={p.scope_domain} tone="neutral" />
                </View>
                <Text style={[styles.meta, { color: colors.textMuted }]}>
                  {formatRelativeTime(p.created_at)}
                </Text>
              </View>
              {p.reason ? (
                <Text style={[styles.itemBody, { color: colors.text }]}>{p.reason}</Text>
              ) : null}
              <Text selectable style={[styles.codeBox, { backgroundColor: colors.codeBg, color: colors.text }]}>
                {safePrettyJson(p.proposed_change, 600)}
              </Text>
              <View style={styles.actionRow}>
                <Button
                  compact
                  variant="success"
                  label="采纳"
                  loading={busyKey === `prop:${p.proposal_id}`}
                  onPress={() => handleEditProposal(p, 'approve')}
                  style={styles.flex}
                />
                <Button
                  compact
                  variant="danger"
                  label="驳回"
                  loading={busyKey === `prop:${p.proposal_id}`}
                  onPress={() => handleEditProposal(p, 'reject')}
                  style={styles.flex}
                />
              </View>
            </Card>
          ))}
        </View>
      ) : null}

      {!loading && (filter === 'all' || filter === 'kb') && kbCount > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            档案待审 ({kbCount})
          </Text>
          {kbProposals.map((p) => (
            <Card key={p.proposal_id} style={styles.itemCard}>
              <View style={styles.rowBetween}>
                <View style={styles.rowLeft}>
                  <Badge label={p.action_type} tone="primary" />
                  <Badge label={p.target_record_code || p.category_slug} tone="neutral" />
                </View>
                <Text style={[styles.meta, { color: colors.textMuted }]}>
                  {formatRelativeTime(p.created_at)}
                </Text>
              </View>
              {p.change_note ? (
                <Text style={[styles.itemBody, { color: colors.text }]}>{p.change_note}</Text>
              ) : null}
              <Text style={[styles.meta, { color: colors.textMuted }]}>
                提交者：{p.proposer_actor}
              </Text>
              <Text selectable style={[styles.codeBox, { backgroundColor: colors.codeBg, color: colors.text }]}>
                {safePrettyJson(p.proposed_payload, 500)}
              </Text>
              <View style={styles.actionRow}>
                <Button
                  compact
                  variant="success"
                  label="批准"
                  loading={busyKey === `kb:${p.proposal_id}`}
                  onPress={() => handleKbProposal(p, 'approve')}
                  style={styles.flex}
                />
                <Button
                  compact
                  variant="danger"
                  label="驳回"
                  loading={busyKey === `kb:${p.proposal_id}`}
                  onPress={() => handleKbProposal(p, 'reject')}
                  style={styles.flex}
                />
              </View>
            </Card>
          ))}
        </View>
      ) : null}

      {!loading && (filter === 'all' || filter === 'mask') && maskCount > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            假面课业 ({maskCount})
          </Text>
          {maskLessons.map((item) => (
            <Card key={item.id} style={styles.itemCard}>
              <View style={styles.rowLeft}>
                <Badge label={item.mask_id} tone="violet" />
                <Badge label={item.kind} tone="neutral" />
              </View>
              <Text style={[styles.quote, { color: colors.textSecondary }]}>{item.summary}</Text>
              <TextInput
                value={lessonDrafts[item.id] ?? item.lesson}
                onChangeText={(txt) =>
                  setLessonDrafts((prev) => ({ ...prev, [item.id]: txt }))
                }
                multiline
                style={[
                  styles.lessonInput,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                ]}
              />
              <View style={styles.actionRow}>
                <Button
                  compact
                  variant="success"
                  label="采纳"
                  loading={busyKey === `mask:${item.id}`}
                  onPress={() => handleMaskLesson(item, 'approved')}
                  style={styles.flex}
                />
                <Button
                  compact
                  variant="danger"
                  label="驳回"
                  loading={busyKey === `mask:${item.id}`}
                  onPress={() => handleMaskLesson(item, 'rejected')}
                  style={styles.flex}
                />
              </View>
            </Card>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  section: { gap: 10 },
  sectionTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.4, paddingHorizontal: 2 },
  block: { gap: 10 },
  itemCard: { gap: 9 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, flex: 1 },
  meta: { fontSize: 11, fontVariant: ['tabular-nums'] },
  monoSmall: { fontSize: 11, fontFamily: 'monospace' },
  toggleLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  codeBox: {
    fontSize: 11,
    fontFamily: 'monospace',
    padding: 10,
    borderRadius: 10,
    borderCurve: 'continuous',
    lineHeight: 16,
  },
  listGap: { gap: 8 },
  subCard: {
    padding: 10,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  bodySmall: { fontSize: 12, lineHeight: 17 },
  itemBody: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  quote: { fontSize: 12, lineHeight: 17 },
  lessonInput: {
    minHeight: 68,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 10,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
});
