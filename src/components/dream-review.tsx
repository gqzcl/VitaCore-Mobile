import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DreamInspectResult, DreamProposalView } from '@/api/types';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { useThemeColors } from '@/theme/colors';
import { modelLines, planDecision, previewProposal } from '@/utils/dream-review';
import { formatRelativeTime } from '@/utils/format';

function ReviewLinks({ items }: { items: { label: string; content: () => string }[] }) {
  const colors = useThemeColors();
  const [open, setOpen] = useState('');
  const active = items.find(item => item.label === open);
  return (
    <View>
      <View style={styles.links}>
        {items.map(({ label }) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityState={{ expanded: label === open }}
            style={styles.touch}
            onPress={() => setOpen(label === open ? '' : label)}
          >
            <Text style={[styles.link, { color: label === open ? colors.primaryText : colors.textSecondary }]}>
              {label === open ? '收起' : ''}{label} {label === open ? '⌃' : '⌄'}
            </Text>
          </Pressable>
        ))}
      </View>
      {active && (
        <Text selectable style={[styles.detail, { color: colors.text, backgroundColor: colors.codeBg }]}>
          {active.content()}
        </Text>
      )}
    </View>
  );
}

function Proposal({ proposal, checked, disabled, toggle }: {
  proposal: DreamProposalView; checked: boolean; disabled: boolean; toggle: () => void;
}) {
  const colors = useThemeColors();
  const item = previewProposal(proposal);
  const links = [];
  if (item.previous) {
    links.push({ label: '原版本', content: () => item.previous });
  }
  if (item.quotes.length) {
    links.push({ label: `依据 ${item.quotes.length} 条`, content: () => item.quoteDetails.join('\n\n') });
  }
  links.push({ label: '技术详情', content: () => JSON.stringify(proposal, null, 2) });
  const important = ['high_review', 'high'].includes(proposal.risk_level);
  return (
    <Card style={styles.card}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={`采纳${item.action} ${item.title || item.body.slice(0, 32)}`}
        accessibilityState={{ checked, disabled }}
        disabled={disabled}
        onPress={toggle}
        style={[styles.header, { backgroundColor: checked ? colors.primarySoft : colors.surfaceAlt }]}
      >
        <View style={[styles.box, { borderColor: checked ? colors.primary : colors.textSecondary,
          backgroundColor: checked ? colors.primary : 'transparent' }]}>
          {checked && <Text style={{ color: colors.onPrimary, fontWeight: '700' }}>✓</Text>}
        </View>
        <Text style={[styles.action, { color: checked ? colors.primaryText : colors.textSecondary }]}>
          {item.action}{item.scope && ' · ' + item.scope}
        </Text>
        {(!checked || important) && (
          <Text style={[styles.meta, { color: checked ? colors.amber : colors.red }]}>
            {checked ? '重点核对' : '将驳回'}
          </Text>
        )}
      </Pressable>
      <View style={styles.copy}>
        {item.sources.length > 0 && (
          <Text style={[styles.meta, { color: item.sources.length > 1 ? colors.amber : colors.textSecondary }]}>
            来自 {item.sources.join('、')}{item.sources.length > 1 && ' · 涉及不同对话，请分开核对'}
          </Text>
        )}
        <Text style={[styles.meta, { color: colors.primaryText }]}>
          {item.isModel ? '采纳后写入' : '采纳后'}{item.effect && ' · ' + item.effect}
        </Text>
        {!!item.title && <Text selectable style={[styles.title, { color: colors.text }]}>{item.title}</Text>}
        {item.body && item.isModel ? modelLines(item.body, item.title).map(({ heading, content }, index) => (
          <Text key={index} selectable style={heading
            ? [styles.meta, { color: colors.textSecondary }]
            : [styles.body, { color: colors.text }]}>{content}</Text>
        )) : (
          <Text selectable style={[styles.body, { color: colors.text }]}>
            {item.body || '缺少可预览的正文，请先核对技术详情。'}
          </Text>
        )}
      </View>
      <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border }}>
        <ReviewLinks items={links} />
      </View>
    </Card>
  );
}

type Plan = ReturnType<typeof planDecision>;

export function DreamReview({ dream, pending, disabled, saving, onSubmit }: {
  dream: DreamInspectResult;
  pending: DreamProposalView[];
  disabled: boolean;
  saving: boolean;
  onSubmit: (plan: Plan) => void;
}) {
  const colors = useThemeColors();
  const [excluded, setExcluded] = useState(new Set<string>());
  const plan = planDecision(pending, excluded);
  const links = [];
  if (dream.narrative_diary) links.push({ label: '梦境日记', content: () => dream.narrative_diary! });
  if (dream.unified_diff_md) links.push({ label: '原始差异', content: () => dream.unified_diff_md });
  links.push({ label: '运行编号', content: () => dream.run.dream_run_id });
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.between}>
        <Text style={[styles.title, { color: colors.text }]}>梦境提案 · {pending.length} 条</Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>{formatRelativeTime(dream.run.started_at)}</Text>
      </View>
      <Text style={[styles.hint, { color: colors.textSecondary }]}>
        核对整理出的内容是否准确。提交时只采纳勾选项，未勾选的会被驳回。
      </Text>
      {pending.map(proposal => (
        <Proposal
          key={proposal.proposal_id}
          proposal={proposal}
          checked={!excluded.has(proposal.proposal_id)}
          disabled={disabled}
          toggle={() => setExcluded(prev => {
            const next = new Set(prev);
            if (!next.delete(proposal.proposal_id)) next.add(proposal.proposal_id);
            return next;
          })}
        />
      ))}
      <View style={styles.between}>
        <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: colors.text }]}>
          采纳 {plan.count} 条 · 驳回 {plan.ids.length} 条
        </Text>
        <Pressable
          accessibilityRole="button"
          style={styles.touch}
          disabled={disabled}
          onPress={() => setExcluded(new Set(plan.ids.length ? [] : pending.map(p => p.proposal_id)))}
        >
          <Text style={[styles.link, { color: colors.primaryText }]}>{plan.ids.length ? '全选' : '取消全选'}</Text>
        </Pressable>
      </View>
      <Button
        variant={plan.count ? 'primary' : 'danger'}
        label={plan.label}
        disabled={disabled}
        loading={saving}
        onPress={() => onSubmit(plan)}
      />
      <ReviewLinks items={links} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, paddingTop: 4, paddingBottom: 4, gap: 10 },
  header: {
    marginHorizontal: -10, paddingHorizontal: 10, paddingVertical: 9, minHeight: 44,
    borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 8,
  },
  box: { width: 19, height: 19, borderRadius: 4, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  action: { flex: 1, fontSize: 14, fontWeight: '600' },
  copy: { gap: 6 },
  title: { fontSize: 17, fontWeight: '700', lineHeight: 24 },
  body: { fontSize: 15, lineHeight: 24 },
  meta: { fontSize: 12, fontWeight: '600', lineHeight: 18 },
  hint: { fontSize: 14, lineHeight: 21 },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18 },
  between: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  touch: { minHeight: 44, justifyContent: 'center' },
  link: { fontSize: 13, fontWeight: '600' },
  detail: { fontSize: 13, lineHeight: 21, padding: 10, borderRadius: 10, marginBottom: 8 },
});
