import { useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';
import { useDismissOnOutside, useTranslation } from './LocaleHelpers';

type FormTextFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  inputType?: 'text' | 'tel' | 'email' | 'number';
  required?: boolean;
  helper?: string;
  error?: string | null;
  maxLength?: number;
  dir?: 'ltr' | 'rtl';
  onBlur?: () => void;
  editable?: boolean;
  className?: string;
};

export function FormTextField({
  label,
  value,
  onChange,
  placeholder,
  multiline,
  inputType = 'text',
  required,
  helper,
  error,
  maxLength,
  dir,
  onBlur,
  editable = true,
  className = '',
}: FormTextFieldProps) {
  const { t, dark, isRtl } = useTranslation();
  const hasError = Boolean(error);

  const baseInputClass = `w-full min-w-0 px-[13px] py-[10px] rounded-[10px] border text-[13px] leading-[21px] outline-none transition-colors ${
    dir === 'ltr' ? 'text-left' : dir === 'rtl' ? 'text-right' : isRtl ? 'text-right' : 'text-left'
  } ${
    !editable
      ? dark
        ? 'bg-[#202D42] text-[#B6C3D3] border-[#35445A]'
        : 'bg-[#EEF1F6] text-[#657187] border-[rgba(116,118,134,0.35)]'
      : hasError
        ? dark
          ? 'bg-[#172235]/85 text-[#E2E8F0] border-[#F87171] placeholder:text-[#91A0B4] focus:border-[#F87171]'
          : 'bg-white/80 text-[#161C22] border-[#DC2626] placeholder:text-[#8993A4] focus:border-[#DC2626]'
        : dark
          ? 'bg-[#172235]/85 text-[#E2E8F0] border-[#35445A] placeholder:text-[#91A0B4] focus:border-[#60A5FA]'
          : 'bg-white/80 text-[#161C22] border-[rgba(116,118,134,0.35)] placeholder:text-[#8993A4] focus:border-[#0037B0]'
  }`;

  return (
    <div className={`w-full min-w-0 flex flex-col gap-2 ${className}`}>
      <label className={`w-full min-w-0 font-semibold text-[13px] leading-[21px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {t(label)}
        {required ? ' *' : ''}
      </label>
      {multiline ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          placeholder={placeholder ? t(placeholder) : undefined}
          disabled={!editable}
          maxLength={maxLength}
          dir={dir}
          rows={4}
          className={`${baseInputClass} min-h-[98px] pt-3 resize-y`}
        />
      ) : (
        <input
          type={inputType === 'number' ? 'text' : inputType}
          inputMode={inputType === 'number' ? 'decimal' : inputType === 'tel' ? 'tel' : inputType === 'email' ? 'email' : 'text'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          placeholder={placeholder ? t(placeholder) : undefined}
          disabled={!editable}
          maxLength={maxLength}
          dir={dir}
          className={`${baseInputClass} min-h-[46px]`}
        />
      )}
      {error ? (
        <span role="alert" className={`w-full min-w-0 text-[11px] font-medium leading-[17px] text-start ${dark ? 'text-[#FCA5A5]' : 'text-[#DC2626]'}`}>
          {t(error)}
        </span>
      ) : helper ? (
        <span className={`w-full min-w-0 text-[10px] leading-[17px] text-start ${dark ? 'text-[#B6C3D3]' : 'text-[#707C90]'}`}>
          {t(helper)}
        </span>
      ) : null}
    </div>
  );
}

export function ChoiceField({
  label,
  value,
  options,
  onChange,
  required,
  helper,
  className = '',
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  required?: boolean;
  helper?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const { t, dark } = useTranslation();
  const accentColor = dark ? '#60A5FA' : '#0037B0';

  useDismissOnOutside(open, containerRef, () => setOpen(false));

  return (
    <div ref={containerRef} className={`w-full min-w-0 flex flex-col gap-2 ${className}`}>
      <span className={`w-full min-w-0 font-semibold text-[13px] leading-[21px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {t(label)}
        {required ? ' *' : ''}
      </span>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className={`w-full min-w-0 min-h-[46px] flex flex-row items-center justify-between gap-2 px-[13px] py-[9px] rounded-[10px] border cursor-pointer transition-colors ${
          dark
            ? 'bg-[#172235]/85 border-[#35445A] hover:border-[#4B6180]'
            : 'bg-white/80 border-[rgba(116,118,134,0.35)] hover:border-[#0037B0]/60'
        }`}
      >
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={19} color={accentColor} />
        <span
          className={`flex-1 min-w-0 text-[12px] leading-[19px] text-start ${
            !value
              ? dark
                ? 'text-[#91A0B4]'
                : 'text-[#8993A4]'
              : dark
                ? 'text-[#E2E8F0]'
                : 'text-[#161C22]'
          }`}
        >
          {value ? t(value) : t('اختر من القائمة')}
        </span>
      </button>
      {open && (
        <div
          className={`rounded-[11px] border overflow-hidden shadow-sm ${
            dark
              ? 'bg-[#172235] border-[#35445A]'
              : 'bg-white/98 border-[rgba(196,197,215,0.55)]'
          }`}
        >
          {options.map((option) => {
            const selected = option === value;
            return (
              <button
                type="button"
                key={option}
                onClick={() => {
                  onChange(option);
                  setOpen(false);
                }}
                className={`w-full min-w-0 min-h-[42px] px-3 py-[9px] flex flex-row items-center justify-between gap-2 border-b last:border-b-0 cursor-pointer transition-colors ${
                  dark ? 'border-[#35445A]/50' : 'border-[rgba(196,197,215,0.4)]'
                } ${
                  selected
                    ? dark
                      ? 'bg-[#1D2D45]'
                      : 'bg-[#E7F2FF]'
                    : dark
                      ? 'hover:bg-white/[0.04]'
                      : 'hover:bg-black/5'
                }`}
              >
                <span
                  className={`flex-1 min-w-0 text-[12px] leading-[19px] text-start ${
                    selected
                      ? dark
                        ? 'text-[#93C5FD] font-semibold'
                        : 'text-[#0037B0] font-semibold'
                      : dark
                        ? 'text-[#E2E8F0]'
                        : 'text-[#161C22]'
                  }`}
                >
                  {t(option)}
                </span>
                {selected && <Icon name="check" size={17} color={accentColor} />}
              </button>
            );
          })}
        </div>
      )}
      {helper ? (
        <span className={`w-full min-w-0 text-[10px] leading-[17px] text-start ${dark ? 'text-[#B6C3D3]' : 'text-[#707C90]'}`}>
          {t(helper)}
        </span>
      ) : null}
    </div>
  );
}

export function StatusChoices({
  label,
  value,
  onChange,
  options = ['مُلاحظ', 'غير مُلاحظ بعد التقييم', 'لم يتم التقييم', 'غير معروف'],
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options?: string[];
}) {
  const { t, dark } = useTranslation();
  return (
    <div className="w-full min-w-0 flex flex-col gap-2">
      <span className={`w-full min-w-0 font-semibold text-[13px] leading-[21px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {t(label)}
      </span>
      <div className="w-full min-w-0 flex flex-row flex-wrap gap-[7px]">
        {options.map((option) => {
          const active = value === option;
          return (
            <button
              type="button"
              key={option}
              onClick={() => onChange(option)}
              className={`max-w-full min-w-0 shrink border rounded-full px-[11px] py-[7px] cursor-pointer transition-colors ${
                active
                  ? dark
                    ? 'border-[#38BDF8] bg-[#1D2D45]'
                    : 'border-[#0037B0] bg-[#E7F2FF]'
                  : dark
                    ? 'border-[#35445A] bg-[#202D42] hover:border-[#4B6180]'
                    : 'border-[rgba(196,197,215,0.6)] bg-white/65 hover:border-[#0037B0]/50'
              }`}
            >
              <span
                className={`font-medium text-[11px] leading-[17px] text-start ${
                  active ? (dark ? 'text-[#38BDF8]' : 'text-[#0037B0]') : dark ? 'text-[#CBD5E1]' : 'text-[#596579]'
                }`}
              >
                {t(option)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function CheckField({
  label,
  value,
  onChange,
  helper,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  helper?: string;
}) {
  const { t, dark } = useTranslation();
  return (
    <div className="flex flex-col gap-[5px]">
      <button
        type="button"
        onClick={() => onChange(!value)}
        className="w-full min-w-0 flex flex-row items-start gap-[10px] cursor-pointer text-start"
      >
        <span
          className={`w-5 h-5 rounded-[5px] border-[1.5px] flex items-center justify-center shrink-0 mt-[1px] transition-colors ${
            value
              ? dark
                ? 'bg-[#2563EB] border-[#3B82F6]'
                : 'bg-[#0037B0] border-[#0037B0]'
              : 'border-[#8E9AAF] bg-transparent'
          }`}
        >
          {value && <Icon name="check" size={14} color="#FFFFFF" />}
        </span>
        <span className={`flex-1 min-w-0 text-[12px] leading-[20px] ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
          {t(label)}
        </span>
      </button>
      {helper ? (
        <span className={`w-full min-w-0 text-[10px] leading-[17px] text-start ${dark ? 'text-[#B6C3D3]' : 'text-[#707C90]'}`}>
          {t(helper)}
        </span>
      ) : null}
    </div>
  );
}

export function ActionButton({
  label,
  icon,
  onPress,
  variant = 'primary',
  disabled = false,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
  disabled?: boolean;
}) {
  const { t, dark } = useTranslation();

  const variantClasses =
    variant === 'primary'
      ? dark
        ? 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-[0_4px_12px_rgba(37,99,235,0.3)]'
        : 'bg-[#0037B0] text-white shadow-[0_4px_10px_rgba(0,55,176,0.18)]'
      : variant === 'danger'
        ? dark
          ? 'bg-[#3A2429] border border-[#F87171]/40 text-[#FCA5A5]'
          : 'bg-[#FFF3F1] border border-[#F4CBC4] text-[#B42318]'
        : variant === 'quiet'
          ? dark
            ? 'bg-transparent text-[#93C5FD] hover:bg-[#1D2D45]/50'
            : 'bg-transparent text-[#0037B0] hover:bg-[#E7F2FF]/60'
          : dark
            ? 'bg-[#202D42] border border-[#35445A] text-[#E2E8F0] hover:bg-[#273852]'
            : 'bg-white/85 border border-[rgba(196,197,215,0.6)] text-[#0037B0] hover:bg-white';

  const iconColor =
    variant === 'primary'
      ? '#FFFFFF'
      : variant === 'danger'
        ? dark
          ? '#FCA5A5'
          : '#B42318'
        : dark
          ? '#93C5FD'
          : '#0037B0';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPress}
      className={`max-w-full min-w-0 min-h-[44px] px-4 py-[11px] rounded-[12px] inline-flex flex-row flex-wrap items-center justify-center gap-2 self-start transition-all ${variantClasses} ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:opacity-95 active:scale-[0.985]'
      }`}
    >
      {icon && <Icon name={icon} size={18} color={iconColor} />}
      <span className="shrink min-w-0 font-semibold text-[12px] leading-[18px] text-center">{t(label)}</span>
    </button>
  );
}

export function InlineNotice({ text, tone = 'info' }: { text: string; tone?: 'info' | 'warning' | 'success' }) {
  const { t, dark } = useTranslation();
  const palette = dark
    ? tone === 'warning'
      ? { color: '#FCD34D', border: 'rgba(251,191,36,0.35)', bg: 'rgba(180,83,9,0.18)' }
      : tone === 'success'
        ? { color: '#5EEAD4', border: 'rgba(45,212,191,0.35)', bg: 'rgba(15,118,110,0.2)' }
        : { color: '#93C5FD', border: 'rgba(96,165,250,0.32)', bg: 'rgba(37,99,235,0.16)' }
    : tone === 'warning'
      ? { color: '#B45309', border: 'rgba(180,83,9,0.2)', bg: 'rgba(180,83,9,0.06)' }
      : tone === 'success'
        ? { color: '#0F766E', border: 'rgba(15,118,110,0.2)', bg: 'rgba(15,118,110,0.06)' }
        : { color: '#0037B0', border: 'rgba(0,55,176,0.18)', bg: 'rgba(0,55,176,0.05)' };

  const iconName: IconName =
    tone === 'warning' ? 'alert-outline' : tone === 'success' ? 'check-circle-outline' : 'information-outline';

  return (
    <div
      className="w-full min-w-0 flex flex-row items-start gap-2 px-3 py-[10px] border rounded-[10px]"
      style={{ borderColor: palette.border, backgroundColor: palette.bg }}
    >
      <Icon name={iconName} size={17} color={palette.color} />
      <span className="flex-1 min-w-0 font-medium text-[11px] leading-[19px] text-start" style={{ color: palette.color }}>
        {t(text)}
      </span>
    </div>
  );
}

export interface OptionItem {
  code: string;
  label: string;
}

/**
 * Accessible multi-select checkbox group (matches existing light medical card
 * styling and supports RTL Arabic, French, and English).
 */
export function CheckboxGroupField({
  label,
  helper,
  options,
  selectedCodes,
  onToggle,
  columns = 2,
}: {
  label?: string;
  helper?: string;
  options: readonly OptionItem[];
  selectedCodes: readonly string[];
  onToggle: (code: string) => void;
  columns?: 1 | 2 | 3;
}) {
  const { t, dark } = useTranslation();
  const gridClass =
    columns === 1
      ? 'grid-cols-1'
      : columns === 3
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
        : 'grid-cols-1 sm:grid-cols-2';
  const selectedSet = new Set(selectedCodes);

  return (
    <div className="w-full min-w-0 flex flex-col gap-2">
      {label ? (
        <span className={`w-full min-w-0 font-semibold text-[13px] leading-[21px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t(label)}
        </span>
      ) : null}
      {helper ? (
        <span className={`w-full min-w-0 text-[11px] leading-[17px] text-start ${dark ? 'text-[#B6C3D3]' : 'text-[#667287]'}`}>
          {t(helper)}
        </span>
      ) : null}
      <div className={`w-full min-w-0 grid ${gridClass} gap-2`}>
        {options.map((opt) => {
          const checked = selectedSet.has(opt.code);
          return (
            <label
              key={opt.code}
              className={`w-full min-w-0 min-h-[44px] px-3 py-2.5 rounded-[10px] border flex flex-row items-center gap-2.5 cursor-pointer transition-colors ${
                checked
                  ? dark
                    ? 'bg-[#1D2D45] border-[#3B82F6]'
                    : 'bg-[#E7F2FF] border-[#0037B0]'
                  : dark
                    ? 'bg-[#172235]/70 border-[#35445A] hover:border-[#4B6180]'
                    : 'bg-white/75 border-[rgba(196,197,215,0.55)] hover:border-[#0037B0]/50'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onToggle(opt.code)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`w-5 h-5 rounded-[5px] border-[1.5px] flex items-center justify-center shrink-0 transition-colors ${
                  checked
                    ? dark
                      ? 'bg-[#2563EB] border-[#3B82F6]'
                      : 'bg-[#0037B0] border-[#0037B0]'
                    : 'border-[#8E9AAF] bg-transparent'
                }`}
              >
                {checked && <Icon name="check" size={14} color="#FFFFFF" />}
              </span>
              <span
                className={`flex-1 min-w-0 text-[12px] leading-[19px] text-start ${
                  checked
                    ? dark
                      ? 'text-[#E2E8F0] font-semibold'
                      : 'text-[#0037B0] font-semibold'
                    : dark
                      ? 'text-[#CBD5E1]'
                      : 'text-[#161C22]'
                }`}
              >
                {t(opt.label)}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Accessible single-choice radio group (mutually exclusive — impossible to
 * retain conflicting answers). Uses native `<input type="radio">` semantics.
 */
export function RadioGroupField({
  name,
  label,
  helper,
  options,
  value,
  onChange,
  compact = false,
}: {
  name: string;
  label?: string;
  helper?: string;
  options: readonly OptionItem[];
  value: string;
  onChange: (code: string) => void;
  compact?: boolean;
}) {
  const { t, dark } = useTranslation();

  return (
    <fieldset className="w-full min-w-0 flex flex-col gap-2 border-0 p-0 m-0">
      {label ? (
        <legend className={`w-full min-w-0 font-semibold text-[13px] leading-[21px] text-start p-0 mb-0.5 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t(label)}
        </legend>
      ) : null}
      {helper ? (
        <span className={`w-full min-w-0 text-[11px] leading-[17px] text-start ${dark ? 'text-[#B6C3D3]' : 'text-[#667287]'}`}>
          {t(helper)}
        </span>
      ) : null}
      <div className="w-full min-w-0 flex flex-row flex-wrap gap-2">
        {options.map((opt) => {
          const selected = value === opt.code;
          return (
            <label
              key={opt.code}
              className={`max-w-full min-w-0 shrink inline-flex flex-row items-center gap-2 rounded-full border cursor-pointer transition-colors ${
                compact ? 'px-3 py-1.5 min-h-[36px]' : 'px-3.5 py-2 min-h-[40px]'
              } ${
                selected
                  ? dark
                    ? 'bg-[#1D2D45] border-[#38BDF8]'
                    : 'bg-[#E7F2FF] border-[#0037B0]'
                  : dark
                    ? 'bg-[#202D42] border-[#35445A] hover:border-[#4B6180]'
                    : 'bg-white/75 border-[rgba(196,197,215,0.6)] hover:border-[#0037B0]/50'
              }`}
            >
              <input
                type="radio"
                name={name}
                value={opt.code}
                checked={selected}
                onChange={() => onChange(opt.code)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`w-4 h-4 rounded-full border-[1.5px] flex items-center justify-center shrink-0 ${
                  selected
                    ? dark
                      ? 'border-[#38BDF8]'
                      : 'border-[#0037B0]'
                    : 'border-[#8E9AAF]'
                }`}
              >
                {selected && (
                  <span
                    className={`w-2 h-2 rounded-full ${
                      dark ? 'bg-[#38BDF8]' : 'bg-[#0037B0]'
                    }`}
                  />
                )}
              </span>
              <span
                className={`min-w-0 text-[12px] leading-[18px] text-start ${
                  selected
                    ? dark
                      ? 'text-[#38BDF8] font-semibold'
                      : 'text-[#0037B0] font-semibold'
                    : dark
                      ? 'text-[#CBD5E1]'
                      : 'text-[#475569]'
                }`}
              >
                {t(opt.label)}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
