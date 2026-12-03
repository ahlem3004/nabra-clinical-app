import type { ClinicalStatus } from '../../types/dashboard';
import { useTranslation } from './LocaleHelpers';

const labels: Record<ClinicalStatus, string> = {
  completed: 'مكتمل',
  inProgress: 'قيد الإنجاز',
  draft: 'مسودة',
  notStarted: 'لم يبدأ',
  notAssessed: 'لم يتم التقييم',
};

const palettes: Record<
  ClinicalStatus,
  { bg: string; darkBg: string; text: string; darkText: string; dot: string; darkDot: string }
> = {
  completed: { bg: '#CCFBF1', darkBg: '#133838', text: '#115E59', darkText: '#5EEAD4', dot: '#0F766E', darkDot: '#2DD4BF' },
  inProgress: { bg: '#FEF3C7', darkBg: '#3A2E1A', text: '#92400E', darkText: '#FCD34D', dot: '#B45309', darkDot: '#FBBF24' },
  draft: { bg: '#E2E8F0', darkBg: '#253348', text: '#334155', darkText: '#CBD5E1', dot: '#475569', darkDot: '#94A3B8' },
  notStarted: { bg: '#E2E8F0', darkBg: '#253348', text: '#334155', darkText: '#CBD5E1', dot: '#475569', darkDot: '#94A3B8' },
  notAssessed: { bg: '#E2E8F0', darkBg: '#253348', text: '#334155', darkText: '#CBD5E1', dot: '#475569', darkDot: '#94A3B8' },
};

export function ClinicalStatusBadge({ status }: { status: ClinicalStatus }) {
  const { t, dark } = useTranslation();
  const palette = palettes[status];

  return (
    <span
      className="inline-flex flex-row items-center gap-[6px] px-[10px] py-[5px] rounded-full self-start shrink-0 border"
      style={{
        backgroundColor: dark ? palette.darkBg : palette.bg,
        borderColor: dark ? 'rgba(255,255,255,0.08)' : 'transparent',
      }}
    >
      <span className="w-[6px] h-[6px] rounded-full shrink-0" style={{ backgroundColor: dark ? palette.darkDot : palette.dot }} />
      <span className="font-medium text-[11px] leading-[16px]" style={{ color: dark ? palette.darkText : palette.text }}>
        {t(labels[status])}
      </span>
    </span>
  );
}
