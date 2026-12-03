import { useEffect, useState, type RefObject } from 'react';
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

/**
 * Closes an open menu/popover when clicking or tapping outside `ref`, or when
 * pressing Escape. Applied uniformly across dropdowns, notification popovers,
 * and profile menus.
 */
export function useDismissOnOutside(
  open: boolean,
  ref: RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (ref.current && target && !ref.current.contains(target)) {
        onClose();
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, ref, onClose]);
}

/**
 * Real current date, formatted per the active locale (replaces the removed
 * hardcoded "السبت، 21 نوفمبر 2026"). Arabic keeps the Arabic day/month names
 * via Intl; fr/en use their own formats. Unit-tested in LocaleHelpers.spec.ts.
 */
export function formatLongDate(date: Date, locale: 'ar' | 'fr' | 'en'): string {
  const resolved = locale === 'ar' ? 'ar' : locale; // ar uses default Arabic-calendar names
  return new Intl.DateTimeFormat(resolved, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}
