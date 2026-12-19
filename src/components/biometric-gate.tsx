import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { StyleSheet, Text, View } from 'react-native';
import { useVitaCore } from '@/context/vitacore-context';
import { useThemeColors } from '@/theme/colors';
import { Button } from './button';

export function BiometricGate() {
  const colors = useThemeColors();
  const { biometricEnabled, biometricLocked, unlockBiometric } = useVitaCore();

  if (!biometricEnabled || !biometricLocked) return null;

  return (
    <View style={[styles.overlay, { backgroundColor: colors.background }]}>
      <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
        <MaterialIcons name="fingerprint" size={44} color={colors.primary} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>VitaCore 已锁定</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
        验证生物识别后继续访问你的记忆与知识档案
      </Text>
      <Button label="解锁" onPress={() => void unlockBiometric()} style={styles.btn} />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  iconBox: {
    width: 84,
    height: 84,
    borderRadius: 26,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  btn: {
    marginTop: 12,
    minWidth: 160,
  },
});
