import { Icon } from './Icon';
import { useTranslation } from './LocaleHelpers';

export function BrandMark({ compact = false }: { compact?: boolean }) {
  const { t, dark } = useTranslation();
  return (
    <div className="flex flex-row items-center gap-3">
      <div
        className={`flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(37,99,235,0.28)] ${
          compact ? 'w-[38px] h-[38px] rounded-[11px]' : 'w-[42px] h-[42px] rounded-[10px]'
        }`}
        style={{ background: 'linear-gradient(225deg, #0037B0 0%, #2563EB 52%, #38BDF8 100%)' }}
      >
        <Icon name="waveform" size={compact ? 21 : 23} color="#FFFFFF" />
      </div>
      {!compact && (
        <div className="flex flex-col gap-0">
          <span className={`font-semibold text-[18px] leading-[23px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
            {t('نَبْرَة')}
          </span>
          <span
            dir="ltr"
            className={`font-mono-code font-medium text-[11px] leading-[15px] tracking-[1.2px] ${
              dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'
            }`}
          >
            NABRA
          </span>
        </div>
      )}
    </div>
  );
}
