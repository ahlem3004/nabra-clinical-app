import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import { Icon } from './Icon';
import { useTranslation } from './LocaleHelpers';

const toggleLabels = {
  ar: { toDark: 'تفعيل الوضع الداكن', toLight: 'تفعيل الوضع الفاتح', dark: 'داكن', light: 'فاتح' },
  fr: { toDark: 'Activer le mode sombre', toLight: 'Activer le mode clair', dark: 'Sombre', light: 'Clair' },
  en: { toDark: 'Switch to dark mode', toLight: 'Switch to light mode', dark: 'Dark', light: 'Light' },
} as const;

export function ThemeToggleButton({ compact = false }: { compact?: boolean }) {
  const { setPreference } = useDemoClinicalStore();
  const { locale, dark } = useTranslation();
  const copy = toggleLabels[locale];
  const label = dark ? copy.toLight : copy.toDark;

  const toggle = () => {
    void setPreference('appearance', dark ? 'light' : 'dark');
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      aria-pressed={dark}
      title={label}
      className={`${
        compact
          ? 'w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] rounded-[11px]'
          : 'w-[43px] h-[43px] rounded-[11px]'
      } shrink-0 border flex items-center justify-center cursor-pointer transition-all active:scale-[0.985] ${
        dark
          ? 'bg-[#202D42] border-[#35445A] hover:bg-[#273852] shadow-[0_2px_7px_rgba(0,0,0,0.2)]'
          : 'bg-white/80 border-white/95 hover:bg-white shadow-[0_2px_7px_rgba(15,23,42,0.04)]'
      }`}
    >
      <Icon
        name={dark ? 'weather-sunny' : 'weather-night'}
        size={20}
        color={dark ? '#FBBF24' : '#0F172A'}
      />
    </button>
  );
}
