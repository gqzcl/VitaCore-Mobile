import { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import type { MasksConfig } from '@/api/types';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';

export function MasksScreen() {
  const colors = useThemeColors();
  const { service } = useVitaCore();
  const [config, setConfig] = useState<MasksConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!service) {
      setLoading(false);
      setError('尚未连接 VitaCore');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setConfig(await service.getMasks());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [service]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleField = (maskId: string, field: 'enabled' | 'capture' | 'dream', value: boolean) => {
    setConfig((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        masks: prev.masks.map((m) => (m.id === maskId ? { ...m, [field]: value } : m)),
      };
    });
  };

  const handleSave = () => {
    if (!service || !config) return;
    Alert.alert('保存假面配置', '确认将当前开关状态写回服务端？', [
      { text: '取消', style: 'cancel' },
      {
        text: '保存',
        onPress: async () => {
          setSaving(true);
          try {
            const saved = await service.saveMasks(config);
            setConfig(saved);
            Alert.alert('已保存', '假面配置已更新');
          } catch (err) {
            Alert.alert('保存失败', err instanceof Error ? err.message : String(err));
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <EmptyState loading title="加载假面配置…" />
      </View>
    );
  }

  if (error || !config) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <EmptyState tone="error" icon="error-outline" title="加载失败" description={error || '无数据'} actionLabel="重试" onAction={() => void load()} />
      </View>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      {config.masks.length === 0 ? (
        <EmptyState icon="theater-comedy" title="暂无假面" description="当前未配置任何假面条目。" />
      ) : (
        config.masks.map((m) => (
          <Card key={m.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={[styles.name, { color: colors.text }]}>{m.name}</Text>
              <Badge label={m.id} tone="violet" />
            </View>
            {m.style ? (
              <Text style={[styles.styleText, { color: colors.textSecondary }]}>{m.style}</Text>
            ) : null}
            <View style={styles.switchRow}>
              <Text style={[styles.switchLabel, { color: colors.text }]}>启用假面</Text>
              <Switch value={m.enabled} onValueChange={(v) => toggleField(m.id, 'enabled', v)} />
            </View>
            <View style={styles.switchRow}>
              <Text style={[styles.switchLabel, { color: colors.text }]}>对话采集 (capture)</Text>
              <Switch value={m.capture} onValueChange={(v) => toggleField(m.id, 'capture', v)} />
            </View>
            <View style={styles.switchRow}>
              <Text style={[styles.switchLabel, { color: colors.text }]}>纳入做梦 (dream)</Text>
              <Switch value={m.dream} onValueChange={(v) => toggleField(m.id, 'dream', v)} />
            </View>
          </Card>
        ))
      )}

      <Button label="保存配置" loading={saving} onPress={handleSave} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  card: { gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { fontSize: 16, fontWeight: '700' },
  styleText: { fontSize: 12, lineHeight: 17 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchLabel: { fontSize: 14 },
});
