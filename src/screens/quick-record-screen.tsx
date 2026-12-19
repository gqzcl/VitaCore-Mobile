import { router } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { SegmentedTabs } from '@/components/segmented-tabs';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';
import { isUnauthorizedError } from '@/utils/format';

const SCOPES = ['general', 'work', 'personal_life'];
const IMPORTANCE_PRESETS = [
  { label: '普通 (0.4)', value: 0.4 },
  { label: '重要 (0.7)', value: 0.7 },
  { label: '关键 (0.9)', value: 0.9 },
];

export function QuickRecordScreen() {
  const colors = useThemeColors();
  const { service, refreshPendingCount, markAuthRequired } = useVitaCore();
  const [summary, setSummary] = useState('');
  const [scope, setScope] = useState('general');
  const [customScope, setCustomScope] = useState('');
  const [channel, setChannel] = useState<'explicit' | 'subconscious'>('explicit');
  const [importance, setImportance] = useState(0.7);
  const [withTriple, setWithTriple] = useState(false);
  const [subject, setSubject] = useState('');
  const [predicate, setPredicate] = useState('');
  const [objectValue, setObjectValue] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = () => {
    if (!service) {
      Alert.alert('未连接', '请先连接 VitaCore 服务器');
      return;
    }
    const cleanSummary = summary.trim();
    if (!cleanSummary) {
      Alert.alert('缺少内容', '请先输入要记住的事实或经历');
      return;
    }
    const finalScope = customScope.trim() || scope;
    Alert.alert('确认写入记忆', `作用域：${finalScope}\n通道：${channel === 'explicit' ? '显式' : '潜意识'}`, [
      { text: '取消', style: 'cancel' },
      {
        text: '确认写入',
        onPress: async () => {
          setSubmitting(true);
          try {
            const res = await service.rememberFull({
              summary: cleanSummary,
              scope_domain: finalScope,
              disclosure_channel: channel,
              importance_score: importance,
              subject_entity: withTriple && subject.trim() ? subject.trim() : undefined,
              predicate: withTriple && predicate.trim() ? predicate.trim() : undefined,
              object_value: withTriple && objectValue.trim() ? objectValue.trim() : undefined,
            });
            void refreshPendingCount();
            if (res.blocked_by_tombstone) {
              Alert.alert('已被墓碑拦截', res.tombstone_reason || '该内容与已遗忘墓碑冲突，未写入。');
              return;
            }
            Alert.alert('已写入', `状态：${res.trust_state}${res.conflict_flag ? '（检测到冲突）' : ''}`, [
              { text: '完成', onPress: () => router.back() },
            ]);
          } catch (err) {
            if (isUnauthorizedError(err)) {
              markAuthRequired(err instanceof Error ? err.message : undefined);
            }
            Alert.alert('写入失败', err instanceof Error ? err.message : String(err));
          } finally {
            setSubmitting(false);
          }
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Card style={styles.card}>
        <Text style={[styles.label, { color: colors.textSecondary }]}>记忆内容</Text>
        <TextInput
          value={summary}
          onChangeText={setSummary}
          multiline
          placeholder="记录一条重要决定、偏好或经历…"
          placeholderTextColor={colors.textMuted}
          textAlignVertical="top"
          style={[
            styles.textarea,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
          ]}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>披露通道</Text>
        <SegmentedTabs<'explicit' | 'subconscious'>
          items={[
            { key: 'explicit', label: '显式 (explicit)' },
            { key: 'subconscious', label: '潜意识 (subconscious)' },
          ]}
          value={channel}
          onChange={setChannel}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>作用域 (scope_domain)</Text>
        <View style={styles.chipRow}>
          {SCOPES.map((s) => {
            const active = !customScope.trim() && scope === s;
            return (
              <Pressable
                key={s}
                onPress={() => {
                  setScope(s);
                  setCustomScope('');
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={{ color: active ? colors.primaryText : colors.textSecondary, fontSize: 13, fontWeight: '600' }}>
                  {s}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          value={customScope}
          onChangeText={setCustomScope}
          placeholder="或输入自定义作用域"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          style={[
            styles.input,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
          ]}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>重要度</Text>
        <View style={styles.chipRow}>
          {IMPORTANCE_PRESETS.map((p) => {
            const active = importance === p.value;
            return (
              <Pressable
                key={p.value}
                onPress={() => setImportance(p.value)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={{ color: active ? colors.primaryText : colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
                  {p.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.switchRow}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>附带图谱事实三元组</Text>
          <Switch value={withTriple} onValueChange={setWithTriple} />
        </View>

        {withTriple ? (
          <View style={styles.tripleBox}>
            <TextInput
              value={subject}
              onChangeText={setSubject}
              placeholder="主语实体 (subject_entity)"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
              ]}
            />
            <TextInput
              value={predicate}
              onChangeText={setPredicate}
              placeholder="关系谓词 (predicate)"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
              ]}
            />
            <TextInput
              value={objectValue}
              onChangeText={setObjectValue}
              placeholder="宾语或值 (object_value)"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
              ]}
            />
          </View>
        ) : null}

        <Button label="写入记忆" onPress={handleSubmit} loading={submitting} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  card: { gap: 12 },
  label: { fontSize: 12, fontWeight: '600' },
  textarea: {
    minHeight: 110,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    fontSize: 14,
  },
  input: {
    minHeight: 42,
    borderRadius: 11,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  tripleBox: { gap: 8 },
});
