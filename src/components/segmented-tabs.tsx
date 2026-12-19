import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '@/theme/colors';

export interface SegmentItem<T extends string> {
  key: T;
  label: string;
  badge?: number;
}

interface SegmentedTabsProps<T extends string> {
  items: SegmentItem<T>[];
  value: T;
  onChange: (key: T) => void;
  scrollable?: boolean;
}

export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  scrollable = false,
}: SegmentedTabsProps<T>) {
  const colors = useThemeColors();

  const content = items.map((item) => {
    const active = item.key === value;
    return (
      <Pressable
        key={item.key}
        onPress={() => onChange(item.key)}
        style={[
          styles.tab,
          !scrollable && styles.tabFlex,
          {
            backgroundColor: active ? colors.surface : 'transparent',
            boxShadow: active ? colors.shadow : undefined,
          },
        ]}
      >
        <Text
          style={[
            styles.label,
            { color: active ? colors.text : colors.textSecondary, fontWeight: active ? '600' : '500' },
          ]}
          numberOfLines={1}
        >
          {item.label}
        </Text>
        {typeof item.badge === 'number' && item.badge > 0 ? (
          <View style={[styles.badge, { backgroundColor: active ? colors.primarySoft : colors.border }]}>
            <Text
              style={[
                styles.badgeText,
                { color: active ? colors.primaryText : colors.textSecondary },
              ]}
            >
              {item.badge > 99 ? '99+' : item.badge}
            </Text>
          </View>
        ) : null}
      </Pressable>
    );
  });

  if (scrollable) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.trackScroll, { backgroundColor: colors.surfaceAlt }]}
        contentContainerStyle={styles.trackScrollInner}
      >
        {content}
      </ScrollView>
    );
  }

  return <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>{content}</View>;
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    borderCurve: 'continuous',
    gap: 2,
  },
  trackScroll: {
    borderRadius: 12,
    borderCurve: 'continuous',
    flexGrow: 0,
  },
  trackScrollInner: {
    padding: 3,
    gap: 4,
    flexDirection: 'row',
  },
  tab: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 9,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  tabFlex: {
    flex: 1,
  },
  label: {
    fontSize: 13,
  },
  badge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
