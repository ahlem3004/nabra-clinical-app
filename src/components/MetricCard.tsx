import { ThemedText as Text, ThemedView as View } from './LocaleTheme';
import { StyleSheet } from 'react-native';
import { ThemedMaterialCommunityIcons as MaterialCommunityIcons } from './LocaleTheme';
import { GlassCard } from './GlassCard';
import type { DashboardStat } from '../types/dashboard';
import { colors, font } from '../theme/tokens';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const tones = {
  blue: { color: colors.primary, bg: '#EAF1FF' },
  teal: { color: colors.success, bg: colors.successBg },
  amber: { color: colors.warning, bg: colors.warningBg },
  slate: { color: '#475569', bg: colors.draftBg },
} as const;

export function MetricCard({ stat, compact = false }: { stat: DashboardStat; compact?: boolean }) {
  const tone = tones[stat.tone];
  return (
    <GlassCard style={styles.card} contentStyle={[styles.content, compact && styles.compactContent]}>
      <View style={styles.topRow}>
        <Text style={[styles.label, compact && styles.compactLabel]}>{stat.label}</Text>
        <View style={[styles.iconBox, compact && styles.iconBoxCompact, { backgroundColor: tone.bg }]}>
          <MaterialCommunityIcons name={stat.icon as IconName} size={compact ? 18 : 21} color={tone.color} />
        </View>
      </View>
      <View style={styles.valueRow}>
        <Text style={[styles.value, compact && styles.compactValue]}>{stat.value}</Text>
        <Text style={styles.detail}>{stat.detail}</Text>
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: { flexGrow: 1, flexBasis: 0, minWidth: 145 },
  content: { minHeight: 142, justifyContent: 'space-between', padding: 20, gap: 15 },
  compactContent: { minHeight: 124, padding: 14, gap: 10 },
  topRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  label: { color: '#51596B', fontFamily: font.medium, fontSize: 14, lineHeight: 20, flex: 1, textAlign: 'right' },
  compactLabel: { fontSize: 12, lineHeight: 17 },
  iconBox: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  iconBoxCompact: { width: 34, height: 34, borderRadius: 11 },
  valueRow: { flexDirection: 'row-reverse', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  value: { color: colors.navy, fontFamily: font.bold, fontSize: 28, lineHeight: 34, writingDirection: 'ltr' },
  compactValue: { fontSize: 24, lineHeight: 30 },
  detail: { color: '#637083', fontFamily: font.regular, fontSize: 12, lineHeight: 18, textAlign: 'right' },
});
