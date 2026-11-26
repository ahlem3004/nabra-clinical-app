import type { ClinicalStatus } from '../../types/dashboard';
import { useTranslation } from './LocaleHelpers';

const labels: Record<ClinicalStatus, string> = {
  completed: 'مكتمل',
  inProgress: 'قيد الإنجاز',
  draft: 'مسودة',
  notStarted: 'لم يبدأ',
  notAssessed: 'لم يتم التقييم',
};

const palettes: Record<ClinicalStatus, { bg: string; darkBg: string; text: string; dot: string }> = {
  completed: { bg: '#CCFBF1', darkBg: '#153B3B', text: '#115E59', dot: '#0F766E' },
  inProgress: { bg: '#FEF3C7', darkBg: '#3B3020', text: '#92400E', dot: '#B45309' },
  draft: { bg: '#E2E8F0', darkBg: '#263449', text: '#334155', dot: '#475569' },
  notStarted: { bg: '#E2E8F0', darkBg: '#263449', text: '#334155', dot: '#475569' },
  notAssessed: { bg: '#E2E8F0', darkBg: '#263449', text: '#334155', dot: '#475569' },
};

export function ClinicalStatusBadge({ status }: { status: ClinicalStatus }) {
  const { t, dark } = useTranslation();
  const palette = palettes[status];

  return (
    <span
      className="inline-flex flex-row items-center gap-[6px] px-[10px] py-[5px] rounded-full self-start shrink-0"
      style={{ backgroundColor: dark ? palette.darkBg : palette.bg }}
    >
      <span className="w-[6px] h-[6px] rounded-full shrink-0" style={{ backgroundColor: palette.dot }} />
      <span className="font-medium text-[11px] leading-[16px]" style={{ color: dark ? '#CBD5E1' : palette.text }}>
        {t(labels[status])}
      </span>
    </span>
  );
}
