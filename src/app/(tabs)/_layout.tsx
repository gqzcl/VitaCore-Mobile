import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Tabs } from 'expo-router';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';

export default function TabsLayout() {
  const colors = useThemeColors();
  const { pendingBadgeCount } = useVitaCore();

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.border,
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '概览',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="dashboard" size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="inbox"
        options={{
          title: '待审',
          tabBarBadge: pendingBadgeCount > 0 ? pendingBadgeCount : undefined,
          tabBarBadgeStyle: {
            backgroundColor: colors.amber,
            color: '#FFFFFF',
            fontSize: 10,
          },
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="inbox" size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="memory"
        options={{
          title: '记忆',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="psychology" size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="archive"
        options={{
          title: '档案',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="folder-open" size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: '设置',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="tune" size={size} color={color as string} />
          ),
        }}
      />
    </Tabs>
  );
}
