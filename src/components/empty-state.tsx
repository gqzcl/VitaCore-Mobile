import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '@/theme/colors';
import { Button } from './button';

interface EmptyStateProps {
  icon?: keyof typeof MaterialIcons.glyphMap;
  title: string;
  description?: string;
  loading?: boolean;
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'default' | 'error' | 'warning';
}

export function EmptyState({
  icon = 'inbox',
  title,
  description,
  loading = false,
  actionLabel,
  onAction,
  tone = 'default',
}: EmptyStateProps) {
  const colors = useThemeColors();
  const tint =
    tone === 'error' ? colors.red : tone === 'warning' ? colors.amber : colors.textMuted;

  return (
    <View style={styles.wrap}>
      {loading ? (
        <ActivityIndicator size="large" color={colors.primary} />
      ) : (
        <View style={[styles.iconBox, { backgroundColor: colors.surfaceAlt }]}>
          <MaterialIcons name={icon} size={28} color={tint} />
        </View>
      )}
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      {description ? (
        <Text selectable style={[styles.desc, { color: colors.textSecondary }]}>
          {description}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} style={styles.btn} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 28,
    gap: 10,
  },
  iconBox: {
    width: 56,
    height: 56,
    borderRadius: 18,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  desc: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  btn: {
    marginTop: 8,
    minWidth: 160,
  },
});
