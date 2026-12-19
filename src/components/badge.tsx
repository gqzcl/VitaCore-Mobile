import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useThemeColors } from '@/theme/colors';

export type BadgeTone = 'neutral' | 'primary' | 'amber' | 'green' | 'red' | 'indigo' | 'violet';

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  style?: ViewStyle;
}

export function Badge({ label, tone = 'neutral', style }: BadgeProps) {
  const colors = useThemeColors();
  const palette: Record<BadgeTone, { bg: string; fg: string }> = {
    neutral: { bg: colors.surfaceAlt, fg: colors.textSecondary },
    primary: { bg: colors.primarySoft, fg: colors.primaryText },
    amber: { bg: colors.amberSoft, fg: colors.amber },
    green: { bg: colors.greenSoft, fg: colors.green },
    red: { bg: colors.redSoft, fg: colors.red },
    indigo: { bg: colors.indigoSoft, fg: colors.indigo },
    violet: { bg: colors.violetSoft, fg: colors.violet },
  };
  const { bg, fg } = palette[tone];
  return (
    <View style={[styles.pill, { backgroundColor: bg }, style]}>
      <Text style={[styles.text, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
});
