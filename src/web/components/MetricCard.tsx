import type { DashboardStat } from '../../types/dashboard';
import { GlassCard } from './GlassCard';
import { Icon, type IconName } from './Icon';
import { useTranslation } from './LocaleHelpers';

const tones = {
  blue: { color: '#0037B0', darkColor: '#60A5FA', bg: '#EAF1FF', darkBg: '#1D2D45' },
  teal: { color: '#0F766E', darkColor: '#2DD4BF', bg: '#CCFBF1', darkBg: '#153B3B' },
  amber: { color: '#B45309', darkColor: '#FBBF24', bg: '#FEF3C7', darkBg: '#3B3020' },
  slate: { color: '#475569', darkColor: '#94A3B8', bg: '#E2E8F0', darkBg: '#263449' },
} as const;

export function MetricCard({ stat, compact = false }: { stat: DashboardStat; compact?: boolean }) {
  const { t, dark } = useTranslation();
  const tone = tones[stat.tone];

  return (
    <GlassCard
      className="w-full min-w-0"
      contentClassName={
        compact
          ? 'min-h-[116px] sm:min-h-[124px] !p-[14px] flex flex-col justify-between gap-[10px]'
          : 'min-h-[142px] !p-[20px] flex flex-col justify-between gap-[15px]'
      }
    >
      <div className="flex flex-row-reverse items-center justify-between gap-2">
        <span
          className={`flex-1 min-w-0 font-medium text-start ${
            compact ? 'text-[12px] leading-[17px]' : 'text-[14px] leading-[20px]'
          } ${dark ? 'text-[#CBD5E1]' : 'text-[#51596B]'}`}
        >
          {t(stat.label)}
        </span>
        <div
          className={`flex items-center justify-center shrink-0 ${
            compact ? 'w-[34px] h-[34px] rounded-[11px]' : 'w-[42px] h-[42px] rounded-[13px]'
          }`}
          style={{ backgroundColor: dark ? tone.darkBg : tone.bg }}
        >
          <Icon name={stat.icon as IconName} size={compact ? 18 : 21} color={dark ? tone.darkColor : tone.color} />
        </div>
      </div>
      <div className="w-full min-w-0 flex flex-row-reverse flex-wrap items-baseline justify-between gap-2">
        <span
          dir="ltr"
          className={`shrink min-w-0 font-bold ${
            compact ? 'text-[24px] leading-[30px]' : 'text-[28px] leading-[34px]'
          } ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}
        >
          {stat.value}
        </span>
        <span className={`shrink min-w-0 text-[12px] leading-[18px] text-start ${dark ? 'text-[#B6C3D3]' : 'text-[#637083]'}`}>
          {t(stat.detail)}
        </span>
      </div>
    </GlassCard>
  );
}
