import type { PropsWithChildren, CSSProperties } from 'react';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';

type Props = PropsWithChildren<{
  className?: string;
  contentClassName?: string;
  style?: CSSProperties;
  tone?: 'white' | 'blue';
}>;

export function GlassCard({ children, className = '', contentClassName = '', style, tone = 'white' }: Props) {
  const { preferences } = useDemoClinicalStore();
  const dark = preferences.appearance === 'dark';

  const background = dark
    ? tone === 'blue'
      ? 'linear-gradient(135deg, rgba(30,48,74,0.94), rgba(20,31,49,0.94))'
      : 'linear-gradient(135deg, rgba(26,39,59,0.94), rgba(18,28,44,0.94))'
    : tone === 'blue'
      ? 'linear-gradient(135deg, rgba(231,242,255,0.92), rgba(255,255,255,0.82))'
      : 'linear-gradient(135deg, rgba(255,255,255,0.88), rgba(255,255,255,0.72))';

  return (
    <div
      style={{ ...style, background }}
      className={`rounded-[24px] border backdrop-blur-md overflow-hidden transition-colors ${
        dark
          ? 'border-[#334663] shadow-[0_8px_20px_rgba(0,0,0,0.3)] ring-1 ring-inset ring-white/[0.04]'
          : 'border-white/95 shadow-[0_8px_18px_rgba(15,23,42,0.055)] ring-1 ring-inset ring-white/60'
      } ${className}`}
    >
      <div className={`p-5 ${contentClassName}`}>{children}</div>
    </div>
  );
}
