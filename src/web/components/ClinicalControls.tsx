import { useState } from 'react';
import { Icon, type IconName } from './Icon';
import { useTranslation } from './LocaleHelpers';

type FormTextFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  inputType?: 'text' | 'tel' | 'email' | 'number';
  required?: boolean;
  helper?: string;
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
  editable = true,
  className = '',
}: FormTextFieldProps) {
  const { t, dark, isRtl } = useTranslation();

  const baseInputClass = `w-full min-w-0 px-[13px] py-[10px] rounded-[10px] border text-[13px] leading-[21px] outline-none transition-colors ${
    isRtl ? 'text-right' : 'text-left'
  } ${
    !editable
      ? dark
        ? 'bg-[#202D42] text-[#B6C3D3] border-[#35445A]'
        : 'bg-[#EEF1F6] text-[#657187] border-[rgba(116,118,134,0.35)]'
      : dark
        ? 'bg-[#172235]/85 text-[#E2E8F0] border-[#35445A] placeholder:text-[#91A0B4] focus:border-[#38BDF8]'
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
          placeholder={placeholder ? t(placeholder) : undefined}
          disabled={!editable}
          rows={4}
          className={`${baseInputClass} min-h-[98px] pt-3 resize-y`}
        />
      ) : (
        <input
          type={inputType === 'number' ? 'text' : inputType}
          inputMode={inputType === 'number' ? 'decimal' : inputType === 'tel' ? 'tel' : inputType === 'email' ? 'email' : 'text'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ? t(placeholder) : undefined}
          disabled={!editable}
          className={`${baseInputClass} min-h-[46px]`}
        />
      )}
      {helper ? (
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
  const { t, dark } = useTranslation();

  return (
    <div className={`w-full min-w-0 flex flex-col gap-2 ${className}`}>
      <span className={`w-full min-w-0 font-semibold text-[13px] leading-[21px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {t(label)}
        {required ? ' *' : ''}
      </span>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className={`w-full min-w-0 min-h-[46px] flex flex-row items-center justify-between gap-2 px-[13px] py-[9px] rounded-[10px] border cursor-pointer ${
          dark
            ? 'bg-[#172235]/85 border-[#35445A]'
            : 'bg-white/80 border-[rgba(116,118,134,0.35)]'
        }`}
      >
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={19} color="#0037B0" />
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
          className={`rounded-[11px] border overflow-hidden ${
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
                className={`w-full min-w-0 min-h-[42px] px-3 py-[9px] flex flex-row items-center justify-between gap-2 border-b last:border-b-0 cursor-pointer ${
                  dark ? 'border-[#35445A]/50' : 'border-[rgba(196,197,215,0.4)]'
                } ${selected ? (dark ? 'bg-[#1D2D45]' : 'bg-[#E7F2FF]') : 'hover:bg-black/5'}`}
              >
                <span
                  className={`flex-1 min-w-0 text-[12px] leading-[19px] text-start ${
                    selected
                      ? 'text-[#0037B0] font-semibold'
                      : dark
                        ? 'text-[#E2E8F0]'
                        : 'text-[#161C22]'
                  }`}
                >
                  {t(option)}
                </span>
                {selected && <Icon name="check" size={17} color="#0037B0" />}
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
                    ? 'border-[#35445A] bg-[#202D42]'
                    : 'border-[rgba(196,197,215,0.6)] bg-white/65'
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
            value ? 'bg-[#0037B0] border-[#0037B0]' : 'border-[#8E9AAF] bg-transparent'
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
      ? 'bg-[#0037B0] text-white'
      : variant === 'danger'
        ? dark
          ? 'bg-[#3A2429] border border-[#F4CBC4]/40 text-[#FCA5A5]'
          : 'bg-[#FFF3F1] border border-[#F4CBC4] text-[#B42318]'
        : variant === 'quiet'
          ? 'bg-transparent text-[#0037B0]'
          : dark
            ? 'bg-[#202D42] border border-[#35445A] text-[#E2E8F0]'
            : 'bg-white/80 border border-[rgba(196,197,215,0.6)] text-[#0037B0]';

  const iconColor =
    variant === 'primary'
      ? '#FFFFFF'
      : variant === 'danger'
        ? dark
          ? '#FCA5A5'
          : '#B42318'
        : dark && variant === 'secondary'
          ? '#93C5FD'
          : '#0037B0';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPress}
      className={`max-w-full min-w-0 min-h-[44px] px-4 py-[11px] rounded-[12px] inline-flex flex-row flex-wrap items-center justify-center gap-2 self-start transition-all ${variantClasses} ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:opacity-90 active:scale-[0.985]'
      }`}
    >
      {icon && <Icon name={icon} size={18} color={iconColor} />}
      <span className="shrink min-w-0 font-semibold text-[12px] leading-[18px] text-center">{t(label)}</span>
    </button>
  );
}

export function InlineNotice({ text, tone = 'info' }: { text: string; tone?: 'info' | 'warning' | 'success' }) {
  const { t } = useTranslation();
  const color = tone === 'warning' ? '#B45309' : tone === 'success' ? '#0F766E' : '#0037B0';
  const iconName: IconName =
    tone === 'warning' ? 'alert-outline' : tone === 'success' ? 'check-circle-outline' : 'information-outline';

  return (
    <div
      className="w-full min-w-0 flex flex-row items-start gap-2 px-3 py-[10px] border rounded-[10px]"
      style={{ borderColor: `${color}30`, backgroundColor: `${color}0D` }}
    >
      <Icon name={iconName} size={17} color={color} />
      <span className="flex-1 min-w-0 font-medium text-[11px] leading-[19px] text-start" style={{ color }}>
        {t(text)}
      </span>
    </div>
  );
}
