import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { normalizeOrigin } from '@/api/client';
import type { AuthMode, ServerProfile } from '@/api/types';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';
import { Button } from './button';
import { Card } from './card';
import { SegmentedTabs } from './segmented-tabs';

interface ConnectionSetupCardProps {
  initialProfile?: ServerProfile | null;
  onSaved?: (profile: ServerProfile) => void;
  title?: string;
}

export function ConnectionSetupCard({
  initialProfile,
  onSaved,
  title = '连接你的 VitaCore',
}: ConnectionSetupCardProps) {
  const colors = useThemeColors();
  const { saveProfile } = useVitaCore();
  const [name, setName] = useState(initialProfile?.name ?? '小主机');
  const [url, setUrl] = useState(initialProfile?.url ?? '');
  const [authMode, setAuthMode] = useState<AuthMode>(
    initialProfile?.authMode ?? 'cloudflare_access'
  );
  const [apiKey, setApiKey] = useState('');
  const [tenantId, setTenantId] = useState(initialProfile?.tenantId ?? '');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    let origin: string;
    try {
      origin = normalizeOrigin(url);
    } catch (err) {
      Alert.alert('地址无效', err instanceof Error ? err.message : '请检查服务器地址');
      return;
    }
    if (authMode === 'api_key' && !initialProfile && !apiKey.trim()) {
      Alert.alert('缺少密钥', '直连模式请输入 PAVO_ADMIN_API_KEY（若本机免密可先填任意占位）');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveProfile({
        id: initialProfile?.id,
        name,
        url: origin,
        authMode,
        apiKey: authMode === 'api_key' ? (apiKey.trim() || undefined) : undefined,
        tenantId: tenantId.trim() || undefined,
      });
      onSaved?.(saved);
      if (authMode === 'cloudflare_access') {
        router.push('/cf-login');
      }
    } catch (err) {
      Alert.alert('保存失败', err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={styles.card}>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.desc, { color: colors.textSecondary }]}>
        支持 Cloudflare Access（复用你现有的 GitHub 登录，小主机无需改动）或局域网 / Tailscale API Key 直连。
      </Text>

      <SegmentedTabs<AuthMode>
        items={[
          { key: 'cloudflare_access', label: 'Cloudflare Access' },
          { key: 'api_key', label: '直连 API Key' },
        ]}
        value={authMode}
        onChange={setAuthMode}
      />

      <View style={styles.field}>
        <Text style={[styles.label, { color: colors.textSecondary }]}>名称</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="例如：小主机 / 公司节点"
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
          ]}
        />
      </View>

      <View style={styles.field}>
        <Text style={[styles.label, { color: colors.textSecondary }]}>服务器地址</Text>
        <TextInput
          value={url}
          onChangeText={setUrl}
          placeholder={
            authMode === 'cloudflare_access'
              ? 'https://vitacore.example.org'
              : 'http://192.168.1.100:8080'
          }
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={[
            styles.input,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
          ]}
        />
      </View>

      {authMode === 'api_key' ? (
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>
            管理员密钥（PAVO_ADMIN_API_KEY）
          </Text>
          <TextInput
            value={apiKey}
            onChangeText={setApiKey}
            placeholder={initialProfile?.authMode === 'api_key' ? '留空表示保持原有密钥' : '粘贴密钥'}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            style={[
              styles.input,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
            ]}
          />
        </View>
      ) : null}

      <View style={styles.field}>
        <Text style={[styles.label, { color: colors.textSecondary }]}>租户 ID（可选）</Text>
        <TextInput
          value={tenantId}
          onChangeText={setTenantId}
          placeholder="留空使用 default"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          style={[
            styles.input,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
          ]}
        />
      </View>

      <Button
        label={authMode === 'cloudflare_access' ? '保存并前往 Cloudflare 登录' : '保存并连接'}
        onPress={() => void handleSave()}
        loading={saving}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 14,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
  },
  desc: {
    fontSize: 13,
    lineHeight: 19,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    minHeight: 44,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 14,
  },
});
