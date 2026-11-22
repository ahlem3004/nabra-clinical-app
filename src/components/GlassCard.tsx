import { ThemedView as View } from './LocaleTheme';
import type { PropsWithChildren } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { ThemedLinearGradient as LinearGradient } from './LocaleTheme';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import { colors, radius, shadow } from '../theme/tokens';

type Props = PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  tone?: 'white' | 'blue';
}>;

export function GlassCard({ children, style, contentStyle, tone = 'white' }: Props) {
  const { preferences } = useDemoClinicalStore();
  const gradient = preferences.appearance === 'dark'
    ? tone === 'blue' ? ['rgba(35,52,75,0.96)', 'rgba(23,34,53,0.94)'] as const : ['rgba(29,43,63,0.96)', 'rgba(20,31,48,0.96)'] as const
    : tone === 'blue' ? ['rgba(231,242,255,0.91)', 'rgba(255,255,255,0.79)'] as const : ['rgba(255,255,255,0.86)', 'rgba(255,255,255,0.68)'] as const;

  return (
    <View style={[styles.shadow, style]}>
      <View style={styles.clip}>
        <BlurView intensity={22} tint={preferences.appearance === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={[styles.content, contentStyle]}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: {
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    backgroundColor: 'rgba(255,255,255,0.76)',
    shadowColor: shadow.color,
    shadowOpacity: shadow.opacity,
    shadowRadius: shadow.radius,
    shadowOffset: shadow.offset,
    elevation: shadow.elevation,
  },
  clip: { borderRadius: radius.card, overflow: 'hidden' },
  content: { padding: 20 },
});
