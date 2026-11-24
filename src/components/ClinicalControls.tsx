import { ThemedPressable as Pressable, ThemedText as Text, ThemedTextInput as TextInput, ThemedView as View } from './LocaleTheme';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, type KeyboardTypeOptions, type StyleProp, type ViewStyle } from 'react-native';
import { ThemedMaterialCommunityIcons as MaterialCommunityIcons } from './LocaleTheme';
import { colors, font, radius } from '../theme/tokens';

type Props = { label: string; value: string; onChange: (value: string) => void; placeholder?: string; multiline?: boolean; keyboardType?: KeyboardTypeOptions; required?: boolean; helper?: string; editable?: boolean; containerStyle?: StyleProp<ViewStyle> };

export function FormTextField({ label, value, onChange, placeholder, multiline, keyboardType, required, helper, editable = true, containerStyle }: Props) {
  return (
    <View style={[styles.field, containerStyle]}>
      <Text style={styles.fieldLabel}>{label}{required ? ' *' : ''}</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#8993A4" multiline={multiline} keyboardType={keyboardType} editable={editable} textAlign="right" textAlignVertical={multiline ? 'top' : 'center'} style={[styles.input, multiline && styles.textArea, !editable && styles.disabled]} />
      {helper ? <Text style={styles.helper}>{helper}</Text> : null}
    </View>
  );
}

export function ChoiceField({ label, value, options, onChange, required, helper, containerStyle }: { label: string; value: string; options: string[]; onChange: (value: string) => void; required?: boolean; helper?: string; containerStyle?: StyleProp<ViewStyle> }) {
  const [open, setOpen] = useState(false);
  const { width } = useWindowDimensions();
  const mobile = width < 1200;
  return (
    <View style={[styles.field, containerStyle]}>
      <Text style={styles.fieldLabel}>{label}{required ? ' *' : ''}</Text>
      <Pressable onPress={() => setOpen((current) => !current)} style={styles.selectButton}>
        <MaterialCommunityIcons name={open ? 'chevron-up' : 'chevron-down'} size={19} color={colors.primary} />
        <Text style={[styles.selectText, !value && styles.placeholder]}>{value || 'اختر من القائمة'}</Text>
      </Pressable>
      {open && <View style={styles.optionList}>{options.map((option) => <Pressable key={option} onPress={() => { onChange(option); setOpen(false); }} style={[styles.option, mobile && styles.mobileOption, option === value && styles.optionSelected]}><Text style={[styles.optionText, option === value && styles.optionSelectedText]}>{option}</Text>{option === value && <MaterialCommunityIcons name="check" size={17} color={colors.primary} />}</Pressable>)}</View>}
      {helper ? <Text style={styles.helper}>{helper}</Text> : null}
    </View>
  );
}

export function StatusChoices({ label, value, onChange, options = ['مُلاحظ', 'غير مُلاحظ بعد التقييم', 'لم يتم التقييم', 'غير معروف'] }: { label: string; value: string; onChange: (value: string) => void; options?: string[] }) {
  const { width } = useWindowDimensions();
  const mobile = width < 1200;
  return <View style={styles.field}><Text style={styles.fieldLabel}>{label}</Text><View style={styles.chips}>{options.map((option) => <Pressable key={option} onPress={() => onChange(option)} style={[styles.chip, mobile && styles.mobileChip, value === option && styles.chipActive]}><Text style={[styles.chipText, value === option && styles.chipTextActive]}>{option}</Text></Pressable>)}</View></View>;
}

export function CheckField({ label, value, onChange, helper }: { label: string; value: boolean; onChange: (value: boolean) => void; helper?: string }) {
  const { width } = useWindowDimensions();
  return <View style={styles.checkWrap}><Pressable onPress={() => onChange(!value)} style={[styles.checkRow, width < 1200 && styles.mobileCheckRow]}><View style={[styles.checkbox, value && styles.checkboxActive]}>{value && <MaterialCommunityIcons name="check" size={14} color={colors.white} />}</View><Text style={styles.checkLabel}>{label}</Text></Pressable>{helper ? <Text style={styles.helper}>{helper}</Text> : null}</View>;
}

export function ActionButton({ label, icon, onPress, variant = 'primary', disabled = false }: { label: string; icon?: React.ComponentProps<typeof MaterialCommunityIcons>['name']; onPress: () => void; variant?: 'primary' | 'secondary' | 'quiet' | 'danger'; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.actionButton, styles[`action_${variant}`], disabled && styles.disabledButton, pressed && !disabled && styles.pressed]}>{icon && <MaterialCommunityIcons name={icon} size={18} color={variant === 'primary' ? colors.white : variant === 'danger' ? '#B42318' : colors.primary} />}<Text style={[styles.actionText, variant === 'primary' && styles.actionTextPrimary, variant === 'danger' && styles.actionTextDanger]}>{label}</Text></Pressable>;
}

export function InlineNotice({ text, tone = 'info' }: { text: string; tone?: 'info' | 'warning' | 'success' }) {
  const color = tone === 'warning' ? colors.warning : tone === 'success' ? colors.success : colors.primary;
  return <View style={[styles.inlineNotice, { borderColor: `${color}30`, backgroundColor: `${color}0D` }]}><MaterialCommunityIcons name={tone === 'warning' ? 'alert-outline' : tone === 'success' ? 'check-circle-outline' : 'information-outline'} size={17} color={color} /><Text style={[styles.inlineText, { color }]}>{text}</Text></View>;
}

const styles = StyleSheet.create({
  field: { width: '100%', minWidth: 0, gap: 8 },
  fieldLabel: { width: '100%', minWidth: 0, color: colors.navy, fontFamily: font.semibold, fontSize: 13, lineHeight: 21, textAlign: 'right' },
  input: { width: '100%', minWidth: 0, minHeight: 46, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(116,118,134,0.35)', backgroundColor: 'rgba(255,255,255,0.78)', color: colors.ink, fontFamily: font.regular, fontSize: 13, lineHeight: 21, textAlign: 'right' },
  textArea: { minHeight: 98, paddingTop: 12 },
  helper: { width: '100%', minWidth: 0, color: '#707C90', fontFamily: font.regular, fontSize: 10, lineHeight: 17, textAlign: 'right' },
  disabled: { backgroundColor: '#EEF1F6', color: '#657187' },
  selectButton: { width: '100%', minWidth: 0, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(116,118,134,0.35)', backgroundColor: 'rgba(255,255,255,0.78)' },
  selectText: { flex: 1, minWidth: 0, color: colors.ink, fontFamily: font.regular, fontSize: 12, lineHeight: 19, textAlign: 'right' },
  placeholder: { color: '#8993A4' },
  optionList: { borderRadius: 11, borderWidth: 1, borderColor: 'rgba(196,197,215,0.55)', backgroundColor: 'rgba(255,255,255,0.98)', overflow: 'hidden' },
  option: { width: '100%', minWidth: 0, minHeight: 42, paddingHorizontal: 12, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(196,197,215,0.4)' },
  mobileOption: { minHeight: 44 },
  optionSelected: { backgroundColor: colors.iceBlue },
  optionText: { flex: 1, minWidth: 0, color: colors.ink, fontFamily: font.regular, fontSize: 12, lineHeight: 19, textAlign: 'right' },
  optionSelectedText: { color: colors.primary, fontFamily: font.semibold },
  chips: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { maxWidth: '100%', minWidth: 0, flexShrink: 1, borderWidth: 1, borderColor: 'rgba(196,197,215,0.6)', backgroundColor: 'rgba(255,255,255,0.65)', borderRadius: radius.full, paddingHorizontal: 11, paddingVertical: 7 },
  mobileChip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 9 },
  chipActive: { borderColor: colors.primary, backgroundColor: colors.iceBlue },
  chipText: { flexShrink: 1, minWidth: 0, color: '#596579', fontFamily: font.medium, fontSize: 11, lineHeight: 17, textAlign: 'right' },
  chipTextActive: { color: colors.primary },
  checkWrap: { gap: 5 },
  checkRow: { width: '100%', minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  mobileCheckRow: { minHeight: 44, alignItems: 'center', paddingVertical: 6 },
  checkbox: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: '#8E9AAF', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkboxActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkLabel: { flex: 1, minWidth: 0, color: colors.ink, fontFamily: font.regular, fontSize: 12, lineHeight: 20, textAlign: 'right' },
  actionButton: { maxWidth: '100%', minWidth: 0, minHeight: 44, paddingHorizontal: 16, paddingVertical: 11, borderRadius: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'flex-start' },
  action_primary: { backgroundColor: colors.primary },
  action_secondary: { backgroundColor: 'rgba(255,255,255,0.8)', borderWidth: 1, borderColor: 'rgba(196,197,215,0.6)' },
  action_quiet: { backgroundColor: 'transparent' },
  action_danger: { backgroundColor: '#FFF3F1', borderWidth: 1, borderColor: '#F4CBC4' },
  actionText: { flexShrink: 1, minWidth: 0, color: colors.primary, fontFamily: font.semibold, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  actionTextPrimary: { color: colors.white },
  actionTextDanger: { color: '#B42318' },
  disabledButton: { opacity: 0.5 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.985 }] },
  inlineNotice: { width: '100%', minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderRadius: 10 },
  inlineText: { flex: 1, minWidth: 0, fontFamily: font.medium, fontSize: 11, lineHeight: 19, textAlign: 'right' },
});
