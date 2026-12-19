import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { PersonaOverview } from '@/api/types';
import { Badge } from '@/components/badge';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';
import { isolationLabel, isolationTone } from '@/utils/format';

export function PersonaScreen() {
  const colors = useThemeColors();
  const { service } = useVitaCore();
  const [overview, setOverview] = useState<PersonaOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!service) {
      setLoading(false);
      setError('尚未连接 VitaCore');
      return;
    }
    service
      .getPersonaOverview()
      .then((res) => setOverview(res))
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setLoading(false));
  }, [service]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <EmptyState loading title="加载 L0 人格概览…" />
      </View>
    );
  }

  if (error || !overview) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <EmptyState tone="error" icon="error-outline" title="加载失败" description={error || '无数据'} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
    >
      <Card style={styles.card}>
        <Text style={[styles.name, { color: colors.text }]}>{overview.display_name}</Text>
        {overview.description ? (
          <Text style={[styles.desc, { color: colors.textSecondary }]}>{overview.description}</Text>
        ) : null}
        <View style={styles.badgeRow}>
          <Badge label={`当前默认: ${overview.active_default_mode}`} tone="primary" />
          <Badge label={`SHA: ${overview.git_commit_sha?.slice(0, 8) || 'local'}`} tone="neutral" />
        </View>
        <Text selectable style={[styles.mono, { color: colors.textMuted }]}>
          Hash: {overview.canonical_hash}
        </Text>
      </Card>

      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
        不可变铁律 ({overview.rules.length})
      </Text>
      {overview.rules.map((r) => (
        <Card key={r.id} style={styles.card}>
          <View style={styles.badgeRow}>
            <Badge label={r.id} tone="amber" />
            <Text style={[styles.ruleTitle, { color: colors.text }]}>{r.title}</Text>
          </View>
          <Text selectable style={[styles.body, { color: colors.textSecondary }]}>
            {r.statement}
          </Text>
        </Card>
      ))}

      {overview.sections.map((sec) => (
        <View key={sec.key} style={{ gap: 8 }}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{sec.title}</Text>
          <Card style={styles.card}>
            {sec.items.map((item) => (
              <View key={item.key} style={{ gap: 2 }}>
                <Text style={[styles.itemLabel, { color: colors.text }]}>{item.label}</Text>
                <Text style={[styles.body, { color: colors.textSecondary }]}>{item.text}</Text>
              </View>
            ))}
          </Card>
        </View>
      ))}

      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
        情境矩阵 ({overview.modes.length})
      </Text>
      {overview.modes.map((m) => (
        <Card key={m.id} style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={[styles.ruleTitle, { color: colors.text }]}>{m.label}</Text>
            <Badge label={isolationLabel(m.isolation_policy)} tone={isolationTone(m.isolation_policy)} />
          </View>
          <Text style={[styles.mono, { color: colors.textMuted }]}>{m.id}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            允许域：{(m.allowed_domains ?? []).join(', ') || '—'}
          </Text>
          {(m.blocked_domains ?? []).length > 0 ? (
            <Text style={[styles.body, { color: colors.red }]}>
              屏蔽域：{m.blocked_domains.join(', ')}
            </Text>
          ) : null}
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  card: { gap: 8 },
  name: { fontSize: 22, fontWeight: '700' },
  desc: { fontSize: 13, lineHeight: 19 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  mono: { fontSize: 11, fontFamily: 'monospace' },
  sectionTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.4, marginTop: 4 },
  ruleTitle: { fontSize: 15, fontWeight: '700' },
  itemLabel: { fontSize: 13, fontWeight: '600' },
  body: { fontSize: 13, lineHeight: 19 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
});
