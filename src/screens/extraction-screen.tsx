import { useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ExtractionConfig } from '@/api/types';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';

export function ExtractionScreen() {
  const colors = useThemeColors();
  const { service } = useVitaCore();
  const [config, setConfig] = useState<ExtractionConfig | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!service) {
      setLoading(false);
      setError('尚未连接 VitaCore');
      return;
    }
    service
      .getExtraction()
      .then((res) => {
        setConfig(res);
        setEnabled(res.enabled);
        setBaseUrl(res.base_url);
        setModel(res.model);
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setLoading(false));
  }, [service]);

  const handleTest = async () => {
    if (!service) return;
    setTesting(true);
    try {
      const res = await service.testExtraction({
        enabled,
        base_url: baseUrl.trim(),
        model: model.trim(),
        api_key: apiKey.trim() || undefined,
      });
      Alert.alert('测试成功', `结构化响应正常，耗时 ${res.latency_ms} ms`);
    } catch (err) {
      Alert.alert('测试失败', err instanceof Error ? err.message : String(err));
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    if (!service) return;
    Alert.alert('保存抽取设置', '确认保存并让 Worker 从下次任务起生效？', [
      { text: '取消', style: 'cancel' },
      {
        text: '保存',
        onPress: async () => {
          setSaving(true);
          try {
            const res = await service.saveExtraction({
              enabled,
              base_url: baseUrl.trim(),
              model: model.trim(),
              api_key: apiKey.trim() || undefined,
            });
            setConfig(res);
            setApiKey('');
            Alert.alert('已保存', '记忆抽取配置已更新');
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
        <EmptyState loading title="加载抽取配置…" />
      </View>
    );
  }

  if (error || !config) {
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
      keyboardShouldPersistTaps="handled"
    >
      <Card style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={[styles.title, { color: colors.text }]}>LLM 记忆抽取</Text>
          <Badge label={`来源: ${config.source}`} tone="neutral" />
        </View>

        <View style={styles.rowBetween}>
          <Text style={[styles.label, { color: colors.text }]}>启用 LLM 抽取</Text>
          <Switch value={enabled} onValueChange={setEnabled} />
        </View>

        <View style={styles.field}>
          <Text style={[styles.labelSmall, { color: colors.textSecondary }]}>接口地址 (OpenAI 兼容)</Text>
          <TextInput
            value={baseUrl}
            onChangeText={setBaseUrl}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="https://api.example.com/v1"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
          />
        </View>

        <View style={styles.field}>
          <Text style={[styles.labelSmall, { color: colors.textSecondary }]}>模型名称</Text>
          <TextInput
            value={model}
            onChangeText={setModel}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="deepseek-chat"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
          />
        </View>

        <View style={styles.field}>
          <Text style={[styles.labelSmall, { color: colors.textSecondary }]}>
            API Key（{config.has_key ? '已配置，留空保持不变' : '未配置'}）
          </Text>
          <TextInput
            value={apiKey}
            onChangeText={setApiKey}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            placeholder={config.has_key ? '留空保留原密钥' : '粘贴模型 API Key'}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
          />
        </View>

        <View style={styles.btnRow}>
          <Button variant="secondary" label="测试抽取" loading={testing} onPress={() => void handleTest()} style={{ flex: 1 }} />
          <Button label="保存并启用" loading={saving} onPress={handleSave} style={{ flex: 1 }} />
        </View>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  card: { gap: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 17, fontWeight: '700' },
  label: { fontSize: 14, fontWeight: '500' },
  labelSmall: { fontSize: 12, fontWeight: '600' },
  field: { gap: 6 },
  input: {
    minHeight: 42,
    borderRadius: 11,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
