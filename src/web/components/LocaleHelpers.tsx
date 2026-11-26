import { useEffect, useState } from 'react';
import { translate } from '../../localization/messages';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';

export function useTranslation() {
  const { preferences } = useDemoClinicalStore();
  const locale = preferences.locale;
  const dark = preferences.appearance === 'dark';
  const isRtl = locale === 'ar';
  const t = (text: string) => translate(text, locale);
  return { t, locale, dark, isRtl };
}

export function useWindowWidth() {
  const [width, setWidth] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1280));
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return width;
}
