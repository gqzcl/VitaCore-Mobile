import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import type { ServerProfile } from '@/api/types';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ConnectionSetupCard } from '@/components/connection-setup-card';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';

export function SettingsScreen() {
  const colors = useThemeColors();
  const {
    profiles,
    activeProfile,
    service,
    connectionStatus,
    biometricEnabled,
    selectProfile,
    deleteProfile,
    toggleBiometric,
  } = useVitaCore();

  const [editingProfile, setEditingProfile] = useState<ServerProfile | null | 'new'>(null);
  const [diagnosing, setDiagnosing] = useState(false);

  const handleDiagnose = async () => {
    if (!service) {
      Alert.alert('未连接', '请先选择或添加服务器');
      return;
    }
    setDiagnosing(true);
    try {
      const res = await service.diagnose();
      if (res.error && !res.toolCount) {
        Alert.alert(
          '诊断结果',
          `健康检查：${res.health.ok ? `正常 (${res.health.latencyMs} ms)` : res.health.statusText}\nMCP：失败\n详情：${res.error}`
        );
      } else {
        Alert.alert(
          '诊断正常',
          `健康检查：${res.health.latencyMs} ms\nMCP 服务：${res.mcpServerName ?? 'ok'} ${res.mcpVersion ?? ''}\n可用工具：${res.toolCount ?? 0} 个`
        );
      }
    } finally {
      setDiagnosing(false);
    }
  };

  const handleDelete = (p: ServerProfile) => {
    Alert.alert('删除服务器配置', `确认删除「${p.name}」(${p.url})？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => void deleteProfile(p.id),
      },
    ]);
  };

  const handleToggleBio = async (val: boolean) => {
    const ok = await toggleBiometric(val);
    if (!ok && val) {
      Alert.alert('无法开启', '当前设备未启用指纹或面容解锁，或验证未通过。');
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>服务器配置</Text>
          <Pressable onPress={() => setEditingProfile(editingProfile === 'new' ? null : 'new')}>
            <Text style={{ color: colors.primaryText, fontSize: 13, fontWeight: '600' }}>
              {editingProfile === 'new' ? '取消新增' : '+ 新增'}
            </Text>
          </Pressable>
        </View>

        {editingProfile ? (
          <ConnectionSetupCard
            title={editingProfile === 'new' ? '新增 VitaCore 服务器' : `编辑 ${editingProfile.name}`}
            initialProfile={editingProfile === 'new' ? null : editingProfile}
            onSaved={() => setEditingProfile(null)}
          />
        ) : null}

        {profiles.map((p) => {
          const active = p.id === activeProfile?.id;
          return (
            <Card
              key={p.id}
              style={{
                ...styles.profileCard,
                borderColor: active ? colors.primary : colors.border,
                borderWidth: active ? 1.5 : StyleSheet.hairlineWidth,
              }}
            >
              <View style={styles.rowBetween}>
                <View style={styles.profileInfo}>
                  <Text style={[styles.profileName, { color: colors.text }]}>{p.name}</Text>
                  <Text selectable style={[styles.profileUrl, { color: colors.textMuted }]}>
                    {p.url}
                  </Text>
                </View>
                <Badge
                  label={p.authMode === 'cloudflare_access' ? 'CF Access' : 'API Key'}
                  tone={active ? 'primary' : 'neutral'}
                />
              </View>
              <View style={styles.actionRow}>
                {!active ? (
                  <Button compact label="切换使用" onPress={() => void selectProfile(p.id)} />
                ) : null}
                {active && p.authMode === 'cloudflare_access' ? (
                  <Button compact variant="secondary" label="重新登录" onPress={() => router.push('/cf-login')} />
                ) : null}
                <Button compact variant="secondary" label="编辑" onPress={() => setEditingProfile(p)} />
                <Button compact variant="danger" label="删除" onPress={() => handleDelete(p)} />
              </View>
            </Card>
          );
        })}

        {profiles.length === 0 && !editingProfile ? (
          <ConnectionSetupCard />
        ) : null}

        {activeProfile ? (
          <Button
            variant="secondary"
            label={`连接诊断（当前：${connectionStatus}）`}
            loading={diagnosing}
            onPress={() => void handleDiagnose()}
          />
        ) : null}
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>安全</Text>
        <Card>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.rowTitle, { color: colors.text }]}>生物识别锁</Text>
              <Text style={[styles.rowDesc, { color: colors.textMuted }]}>
                打开 App 或切到后台超过 1 分钟后需要指纹/面容解锁
              </Text>
            </View>
            <Switch value={biometricEnabled} onValueChange={(v) => void handleToggleBio(v)} />
          </View>
        </Card>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>系统治理</Text>
        <Card padded={false}>
          {[
            { icon: 'gavel' as const, title: 'L0 人格与宪法', sub: '只读查看规则、情境矩阵与版本指纹', href: '/persona' as const },
            { icon: 'theater-comedy' as const, title: '假面配置', sub: '启停假面、对话采集与做梦开关', href: '/masks' as const },
            { icon: 'auto-fix-high' as const, title: '记忆抽取设置', sub: '本地规则 / LLM 模型测试与配置', href: '/extraction' as const },
          ].map((item, idx) => (
            <Pressable
              key={item.href}
              onPress={() => router.push(item.href)}
              style={[
                styles.navRow,
                idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
              ]}
            >
              <MaterialIcons name={item.icon} size={22} color={colors.primary} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.rowTitle, { color: colors.text }]}>{item.title}</Text>
                <Text style={[styles.rowDesc, { color: colors.textMuted }]}>{item.sub}</Text>
              </View>
              <MaterialIcons name="chevron-right" size={20} color={colors.textMuted} />
            </Pressable>
          ))}
        </Card>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 18, paddingBottom: 40 },
  section: { gap: 10 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sectionTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.4, paddingHorizontal: 2 },
  profileCard: { gap: 10 },
  profileInfo: { flex: 1, gap: 2 },
  profileName: { fontSize: 16, fontWeight: '700' },
  profileUrl: { fontSize: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  rowDesc: { fontSize: 12, lineHeight: 17 },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
});
