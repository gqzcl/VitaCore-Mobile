import { useColorScheme } from 'react-native';

export interface ThemeColors {
  isDark: boolean;
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  primaryText: string;
  onPrimary: string;
  amber: string;
  amberSoft: string;
  green: string;
  greenSoft: string;
  red: string;
  redSoft: string;
  indigo: string;
  indigoSoft: string;
  violet: string;
  violetSoft: string;
  tabBar: string;
  overlay: string;
  codeBg: string;
  shadow: string;
}

const lightColors: ThemeColors = {
  isDark: false,
  background: '#F7F6F2',
  surface: '#FFFFFF',
  surfaceAlt: '#EFECE6',
  border: '#E4E0D7',
  borderStrong: '#CCC6BA',
  text: '#17191D',
  textSecondary: '#4E5460',
  textMuted: '#7B8290',
  primary: '#0F766E',
  primarySoft: '#E3F4F1',
  primaryText: '#0F5E58',
  onPrimary: '#FFFFFF',
  amber: '#B45309',
  amberSoft: '#FEF3C7',
  green: '#047857',
  greenSoft: '#DCFCE7',
  red: '#B91C1C',
  redSoft: '#FEE2E2',
  indigo: '#4338CA',
  indigoSoft: '#E0E7FF',
  violet: '#6D28D9',
  violetSoft: '#EDE9FE',
  tabBar: '#FAF9F6',
  overlay: 'rgba(15, 23, 42, 0.48)',
  codeBg: '#F1EFEA',
  shadow: '0 1px 3px rgba(15, 23, 42, 0.06)',
};

const darkColors: ThemeColors = {
  isDark: true,
  background: '#0F131A',
  surface: '#171D27',
  surfaceAlt: '#1F2735',
  border: '#273040',
  borderStrong: '#384459',
  text: '#F2F5F9',
  textSecondary: '#AEB7C6',
  textMuted: '#7E899B',
  primary: '#2DD4BF',
  primarySoft: 'rgba(45, 212, 191, 0.14)',
  primaryText: '#5EEAD4',
  onPrimary: '#0B1716',
  amber: '#FBBF24',
  amberSoft: 'rgba(251, 191, 36, 0.15)',
  green: '#34D399',
  greenSoft: 'rgba(52, 211, 153, 0.14)',
  red: '#F87171',
  redSoft: 'rgba(248, 113, 113, 0.16)',
  indigo: '#818CF8',
  indigoSoft: 'rgba(129, 140, 248, 0.16)',
  violet: '#A78BFA',
  violetSoft: 'rgba(167, 139, 250, 0.16)',
  tabBar: '#131822',
  overlay: 'rgba(3, 7, 18, 0.72)',
  codeBg: '#0B0E14',
  shadow: '0 2px 6px rgba(0, 0, 0, 0.3)',
};

export function useThemeColors(): ThemeColors {
  const scheme = useColorScheme();
  return scheme === 'dark' ? darkColors : lightColors;
}
