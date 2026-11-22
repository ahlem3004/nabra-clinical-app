import { ThemedText as Text, ThemedView as View } from './LocaleTheme';
import { StyleSheet } from 'react-native';
import type { ClinicalStatus } from '../types/dashboard';
import { colors, font, radius } from '../theme/tokens';

const labels: Record<ClinicalStatus, string> = {
  completed: 'مكتمل',
  inProgress: 'قيد الإنجاز',
  draft: 'مسودة',
  notStarted: 'لم يبدأ',
  notAssessed: 'لم يتم التقييم',
};

const palettes: Record<ClinicalStatus, { bg: string; text: string; dot: string }> = {
  completed: { bg: colors.successBg, text: colors.successText, dot: colors.success },
  inProgress: { bg: colors.warningBg, text: colors.warningText, dot: colors.warning },
  draft: { bg: colors.draftBg, text: colors.draftText, dot: colors.draft },
  notStarted: { bg: colors.draftBg, text: colors.draftText, dot: colors.draft },
  notAssessed: { bg: colors.draftBg, text: colors.draftText, dot: colors.draft },
};

export function ClinicalStatusBadge({ status }: { status: ClinicalStatus }) {
  const palette = palettes[status];
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      <View style={[styles.dot, { backgroundColor: palette.dot }]} />
      <Text style={[styles.text, { color: palette.text }]}>{labels[status]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.full, alignSelf: 'flex-start' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  text: { fontFamily: font.medium, fontSize: 11, lineHeight: 16 },
});
