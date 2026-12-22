import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BiometricGate } from '@/components/biometric-gate';
import { VitaCoreProvider } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';

function RootNavigator() {
  const colors = useThemeColors();
  return (
    <>
      <StatusBar style={colors.isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="models" options={{ title: '心智模型' }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="cf-login"
          options={{ headerShown: false, presentation: 'modal' }}
        />
        <Stack.Screen
          name="quick-record"
          options={{ title: '记一条记忆', presentation: 'modal' }}
        />
        <Stack.Screen
          name="kb/new"
          options={{ title: '新建档案', presentation: 'modal' }}
        />
        <Stack.Screen
          name="kb/[code]"
          options={{ title: '档案详情' }}
        />
        <Stack.Screen
          name="persona"
          options={{ title: 'L0 人格与宪法' }}
        />
        <Stack.Screen
          name="masks"
          options={{ title: '假面配置' }}
        />
        <Stack.Screen
          name="extraction"
          options={{ title: '记忆抽取设置' }}
        />
      </Stack>
      <BiometricGate />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <VitaCoreProvider>
        <RootNavigator />
      </VitaCoreProvider>
    </SafeAreaProvider>
  );
}
