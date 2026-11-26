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
      ? 'linear-gradient(135deg, rgba(35,52,75,0.96), rgba(23,34,53,0.94))'
      : 'linear-gradient(135deg, rgba(29,43,63,0.96), rgba(20,31,48,0.96))'
    : tone === 'blue'
      ? 'linear-gradient(135deg, rgba(231,242,255,0.91), rgba(255,255,255,0.79))'
      : 'linear-gradient(135deg, rgba(255,255,255,0.86), rgba(255,255,255,0.68))';

  return (
    <div
      style={{ ...style, background }}
      className={`rounded-[24px] border backdrop-blur-md overflow-hidden ${
        dark
          ? 'border-[#35445A] shadow-[0_8px_18px_rgba(0,0,0,0.28)]'
          : 'border-white/90 shadow-[0_8px_18px_rgba(15,23,42,0.055)]'
      } ${className}`}
    >
      <div className={`p-5 ${contentClassName}`}>{children}</div>
    </div>
  );
}
