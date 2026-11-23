export const colors = {
  electricBlue: '#2563EB',
  primary: '#0037B0',
  primaryContainer: '#1D4ED8',
  iceBlue: '#E7F2FF',
  cyan: '#38BDF8',
  navy: '#0F172A',
  ink: '#161C22',
  background: '#F7F9FF',
  surface: '#FFFFFF',
  surfaceLow: '#EEF4FD',
  surfaceContainer: '#E8EEF7',
  textMuted: '#434655',
  outline: '#C4C5D7',
  success: '#0F766E',
  successBg: '#CCFBF1',
  successText: '#115E59',
  warning: '#B45309',
  warningBg: '#FEF3C7',
  warningText: '#92400E',
  draft: '#475569',
  draftBg: '#E2E8F0',
  draftText: '#334155',
  white: '#FFFFFF',
} as const;

export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 16,
  md: 24,
  lg: 32,
  xl: 40,
  section: 32,
} as const;

export const radius = {
  sm: 6,
  md: 10,
  card: 24,
  xl: 24,
  full: 999,
} as const;

export const font = {
  regular: 'IBMPlexSansArabic_400Regular',
  medium: 'IBMPlexSansArabic_500Medium',
  semibold: 'IBMPlexSansArabic_600SemiBold',
  bold: 'IBMPlexSansArabic_700Bold',
  mono: 'IBMPlexMono_500Medium',
} as const;

export const shadow = {
  color: '#0F172A',
  opacity: 0.055,
  radius: 18,
  offset: { width: 0, height: 8 },
  elevation: 3,
} as const;
