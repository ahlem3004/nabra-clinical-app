import { ThemedText as Text, ThemedView as View } from './LocaleTheme';
import { StyleSheet } from 'react-native';
import { ThemedLinearGradient as LinearGradient } from './LocaleTheme';
import { ThemedMaterialCommunityIcons as MaterialCommunityIcons } from './LocaleTheme';
import { colors, font, radius } from '../theme/tokens';

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <View style={styles.wrap}>
      <LinearGradient colors={[colors.primary, colors.electricBlue, colors.cyan]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={[styles.logo, compact && styles.logoCompact]}>
        <MaterialCommunityIcons name="waveform" size={compact ? 21 : 23} color={colors.white} />
      </LinearGradient>
      {!compact && (
        <View style={styles.wordmark}>
          <Text style={styles.arabic}>نَبْرَة</Text>
          <Text style={styles.latin}>NABRA</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 42, height: 42, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', shadowColor: colors.electricBlue, shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  logoCompact: { width: 38, height: 38, borderRadius: 11 },
  wordmark: { gap: 0 },
  arabic: { color: colors.navy, fontFamily: font.semibold, fontSize: 18, lineHeight: 23 },
  latin: { color: colors.primary, fontFamily: font.mono, fontSize: 11, lineHeight: 15, letterSpacing: 1.2, writingDirection: 'ltr' },
});
