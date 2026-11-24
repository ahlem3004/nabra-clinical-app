import React, { forwardRef, useMemo } from 'react';
import {
  Pressable as NativePressable,
  Text as NativeText,
  TextInput as NativeTextInput,
  StyleSheet,
  View as NativeView,
  useWindowDimensions,
  type PressableProps,
  type TextInputProps,
  type TextProps,
  type ViewProps,
} from 'react-native';
import { LinearGradient as NativeLinearGradient, type LinearGradientProps } from 'expo-linear-gradient';
import { SafeAreaView as NativeSafeAreaView, type SafeAreaViewProps } from 'react-native-safe-area-context';
import { MaterialCommunityIcons as NativeMaterialCommunityIcons } from '@expo/vector-icons';
import { translate } from '../localization/messages';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import type { LocaleCode } from '../localization/ar';

type ThemePrefs = { locale: LocaleCode; dark: boolean };
function useThemePrefs(): ThemePrefs {
  const { preferences } = useDemoClinicalStore();
  return { locale: preferences.locale, dark: preferences.appearance === 'dark' };
}

const darkBackgrounds: Record<string, string> = {
  '#F7F9FF': '#0B1220', '#FFFFFF': '#172235', '#FFF': '#172235', '#E7F2FF': '#1D2D45', '#EEF4FD': '#202D42', '#E8EEF7': '#253247',
  '#E2E8F0': '#263449', '#EAF1FF': '#1D2D45', '#CFDCFA': '#34435B', '#FFF3F1': '#3A2429', '#FEF3C7': '#3B3020', '#CCFBF1': '#153B3B',
};
const darkText: Record<string, string> = {
  '#0F172A': '#F1F5F9', '#161C22': '#E2E8F0', '#334155': '#CBD5E1', '#434655': '#CBD5E1', '#475569': '#CBD5E1', '#566276': '#CBD5E1', '#596579': '#CBD5E1', '#5D6779': '#CBD5E1', '#657187': '#CBD5E1', '#667287': '#CBD5E1', '#677388': '#CBD5E1', '#687488': '#CBD5E1', '#69768B': '#C0CAD8', '#707C90': '#B6C3D3', '#738098': '#AAB8CB', '#778297': '#AAB8CB', '#8993A4': '#91A0B4',
};
function normalizeColor(value: string) { return value.toUpperCase(); }
function isLightColor(value: string) {
  const match = value.match(/^#([0-9a-f]{6})$/i);
  if (!match) return false;
  const hex = match[1];
  const r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 205;
}
function darkColor(value: unknown, key: string) {
  if (typeof value !== 'string' || value === 'transparent') return value;
  const normalized = normalizeColor(value);
  if (key === 'color' || key === 'placeholderTextColor') return darkText[normalized] ?? (isLightColor(value) ? '#E2E8F0' : value);
  if (key.toLowerCase().includes('border')) return isLightColor(value) || value.startsWith('rgba(196,') ? '#35445A' : value;
  if (key === 'backgroundColor') {
    if (value.startsWith('rgba(255,255,255')) return value.replace(/rgba\(255,255,255,[^)]+\)/, 'rgba(23,34,53,0.97)');
    if (value.startsWith('rgba(238,244,253')) return value.replace(/rgba\(238,244,253,[^)]+\)/, 'rgba(32,45,66,0.96)');
    if (value.startsWith('rgba(234,241,255')) return value.replace(/rgba\(234,241,255,[^)]+\)/, 'rgba(29,45,69,0.97)');
    if (value.startsWith('rgba(255,255,255')) return 'rgba(23,34,53,0.94)';
    return darkBackgrounds[normalized] ?? (isLightColor(value) ? '#202D42' : value);
  }
  if (key === 'shadowColor' && isLightColor(value)) return '#000000';
  return value;
}
function themedStyle(style: any, locale: LocaleCode, dark: boolean): any {
  if (!style) return style;
  if (Array.isArray(style)) return style.map((item) => themedStyle(item, locale, dark));
  if (typeof style === 'function') return style;
  if (typeof style !== 'object') return style;
  const next: Record<string, any> = { ...style };
  if (locale !== 'ar') {
    if (next.direction === 'rtl') next.direction = 'ltr';
    if (next.writingDirection === 'rtl') next.writingDirection = 'ltr';
    if (next.textAlign === 'right') next.textAlign = 'left';
    else if (next.textAlign === 'left' && next.writingDirection !== 'ltr') next.textAlign = 'right';
    if (typeof next.fontFamily === 'string' && next.fontFamily.includes('IBMPlexSansArabic')) next.fontFamily = 'System';
  }
  if (dark) {
    for (const key of ['color', 'backgroundColor', 'borderColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'shadowColor', 'placeholderTextColor']) {
      if (key in next) next[key] = darkColor(next[key], key);
    }
  }
  return next;
}
function translateChildren(children: React.ReactNode, locale: LocaleCode): React.ReactNode {
  if (typeof children === 'string') return translate(children, locale);
  if (Array.isArray(children)) return children.map((child, index) => <React.Fragment key={index}>{translateChildren(child, locale)}</React.Fragment>);
  return children;
}

type LocalizedTextProps = TextProps & { translateText?: boolean };
export const ThemedText = forwardRef<NativeText, LocalizedTextProps>(function ThemedText({ children, style, translateText = true, ...props }, ref) {
  const { locale, dark } = useThemePrefs();
  const { width } = useWindowDimensions();
  const themed = themedStyle(style, locale, dark);
  const flattened = StyleSheet.flatten(themed) as { fontSize?: number; lineHeight?: number; writingDirection?: 'auto' | 'ltr' | 'rtl' } | undefined;
  // Keep compact metadata readable in mobile/tablet layouts without changing desktop type.
  const mobileViewport = width < 1200;
  const mobileReadable = mobileViewport && typeof flattened?.fontSize === 'number' && flattened.fontSize >= 9 && flattened.fontSize < 13
    ? { ...flattened, fontSize: 13, lineHeight: Math.max(flattened.lineHeight ?? 0, 18) }
    : themed;
  const direction = flattened?.writingDirection ?? (locale === 'ar' ? 'rtl' : 'ltr');
  return <NativeText ref={ref} {...props} style={[mobileReadable, { writingDirection: direction }]}>{translateText ? translateChildren(children, locale) : children}</NativeText>;
});
export const ThemedView = forwardRef<NativeView, ViewProps>(function ThemedView({ style, ...props }, ref) {
  const { locale, dark } = useThemePrefs();
  return <NativeView ref={ref} {...props} style={themedStyle(style, locale, dark)} />;
});
export const ThemedSafeAreaView = forwardRef<React.ElementRef<typeof NativeSafeAreaView>, SafeAreaViewProps>(function ThemedSafeAreaView({ style, ...props }, ref) {
  const { locale, dark } = useThemePrefs();
  return <NativeSafeAreaView ref={ref} {...props} style={themedStyle(style, locale, dark)} />;
});
export const ThemedTextInput = forwardRef<NativeTextInput, TextInputProps>(function ThemedTextInput({ style, placeholder, textAlign, accessibilityLabel, accessibilityHint, ...props }, ref) {
  const { locale, dark } = useThemePrefs();
  const resolvedStyle = themedStyle(style, locale, dark);
  const direction = (StyleSheet.flatten(resolvedStyle) as any)?.writingDirection ?? (locale === 'ar' ? 'rtl' : 'ltr');
  return <NativeTextInput ref={ref} {...props} accessibilityLabel={accessibilityLabel ? translate(accessibilityLabel, locale) : accessibilityLabel} accessibilityHint={accessibilityHint ? translate(accessibilityHint, locale) : accessibilityHint} placeholder={placeholder ? translate(placeholder, locale) : placeholder} placeholderTextColor={dark ? '#91A0B4' : props.placeholderTextColor} textAlign={locale === 'ar' ? textAlign : textAlign === 'left' ? 'right' : 'left'} style={[resolvedStyle, { writingDirection: direction }]} />;
});
export function ThemedPressable(props: PressableProps) {
  const { locale, dark } = useThemePrefs();
  const originalStyle = props.style;
  const style = typeof originalStyle === 'function' ? (state: any) => themedStyle(originalStyle(state), locale, dark) : themedStyle(originalStyle, locale, dark);
  return <NativePressable {...props} accessibilityLabel={props.accessibilityLabel ? translate(props.accessibilityLabel, locale) : props.accessibilityLabel} style={style} />;
}
export function ThemedMaterialCommunityIcons(props: React.ComponentProps<typeof NativeMaterialCommunityIcons>) {
  const { dark, locale } = useThemePrefs();
  const color = typeof props.color === 'string' && dark ? darkColor(props.color, 'color') as string : props.color;
  const names: Record<string, string> = { 'arrow-left': 'arrow-right', 'arrow-right': 'arrow-left', 'chevron-left': 'chevron-right', 'chevron-right': 'chevron-left' };
  const name = locale === 'ar' ? props.name : (names[props.name] as typeof props.name | undefined) ?? props.name;
  return <NativeMaterialCommunityIcons {...props} name={name} color={color} />;
}
export function ThemedLinearGradient(props: LinearGradientProps) {
  const { dark } = useThemePrefs();
  const colors = useMemo(() => dark ? props.colors.map((color) => { const value = String(color); if (value.startsWith('rgba(255,255,255')) return value.replace(/rgba\(255,255,255,[^)]+\)/, 'rgba(23,34,53,0.95)'); if (value.startsWith('rgba(231,242,255')) return value.replace(/rgba\(231,242,255,[^)]+\)/, 'rgba(35,52,75,0.96)'); return darkBackgrounds[normalizeColor(value)] ?? (isLightColor(value) ? '#1D2D45' : value); }) as unknown as LinearGradientProps['colors'] : props.colors, [dark, props.colors]);
  return <NativeLinearGradient {...props} colors={colors} />;
}
