import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { KBCategory } from '@/api/types';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';
import { isUnauthorizedError } from '@/utils/format';

export function KbNewScreen() {
  const colors = useThemeColors();
  const { service, refreshPendingCount, markAuthRequired } = useVitaCore();
  const [categories, setCategories] = useState<KBCategory[]>([]);
  const [categorySlug, setCategorySlug] = useState('');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [scope, setScope] = useState('general');
  const [tagsRaw, setTagsRaw] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!service) return;
    service
      .kbListCategories()
      .then((res) => {
        setCategories(res.categories);
        if (res.categories[0]) {
          setCategorySlug((prev) => prev || res.categories[0].slug);
        }
      })
      .catch(() => {});
  }, [service]);

  const handleCreate = async () => {
    if (!service) return;
    if (!title.trim() || !body.trim()) {
      Alert.alert('缺少内容', '请填写标题和正文');
      return;
    }
    const tags = tagsRaw
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    setSaving(true);
    try {
      const res = await service.kbCreateRecord({
        category_slug: categorySlug || undefined,
        title: title.trim(),
        summary: summary.trim() || undefined,
        body_markdown: body.trim(),
        scope_domain: scope.trim() || 'general',
        tags,
      });
      void refreshPendingCount();
      if (res.pending_review) {
        Alert.alert('已提交待审', '该分类启用了审核策略，创建提案已进入「待审」箱。', [
          { text: '确定', onPress: () => router.back() },
        ]);
      } else {
        router.replace(`/kb/${encodeURIComponent(res.record.record_code)}`);
      }
    } catch (err) {
      if (isUnauthorizedError(err)) {
        markAuthRequired(err instanceof Error ? err.message : undefined);
      }
      Alert.alert('创建失败', err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Card style={styles.card}>
        <Text style={[styles.label, { color: colors.textSecondary }]}>分类</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {categories.map((cat) => {
            const active = categorySlug === cat.slug;
            return (
              <Pressable
                key={cat.category_id}
                onPress={() => setCategorySlug(cat.slug)}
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
                  {cat.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Text style={[styles.label, { color: colors.textSecondary }]}>标题</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="档案标题"
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>摘要（可选）</Text>
        <TextInput
          value={summary}
          onChangeText={setSummary}
          placeholder="一句话摘要"
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>作用域 / 标签（空格或逗号分隔）</Text>
        <View style={styles.row}>
          <TextInput
            value={scope}
            onChangeText={setScope}
            autoCapitalize="none"
            placeholder="general / work"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { flex: 1, backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
          />
          <TextInput
            value={tagsRaw}
            onChangeText={setTagsRaw}
            placeholder="标签1, 标签2"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { flex: 1.4, backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
          />
        </View>

        <Text style={[styles.label, { color: colors.textSecondary }]}>正文（Markdown，支持 [[CODE]] 双链）</Text>
        <TextInput
          value={body}
          onChangeText={setBody}
          multiline
          placeholder="编写内容…"
          placeholderTextColor={colors.textMuted}
          textAlignVertical="top"
          style={[styles.textarea, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text }]}
        />

        <Button label="创建档案" loading={saving} onPress={() => void handleCreate()} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  card: { gap: 11 },
  label: { fontSize: 12, fontWeight: '600' },
  chipRow: { gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: { flexDirection: 'row', gap: 8 },
  input: {
    minHeight: 42,
    borderRadius: 11,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  textarea: {
    minHeight: 160,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    fontSize: 14,
  },
});
