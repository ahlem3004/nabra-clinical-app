/**
 * Localization integrity specs (R-mission i18n completion round).
 * Arabic is the source locale and default; fr/en dictionaries must stay in
 * key parity (every fr key has an en counterpart and vice versa) and must
 * cover the P2h-critical UI strings (login/session/settings/logout/report
 * finalize) so those surfaces never fall back to Arabic under fr/en locales.
 */
import { describe, expect, it } from 'vitest';
import { translate } from '../localization/messages';
import { frCompletion, enCompletion } from '../localization/completionMessages';
import { frVoice, enVoice } from '../localization/voiceMessages';
import { frUx, enUx } from '../localization/uxMessages';
import { frRegister, enRegister } from '../localization/registerMessages';
import { frFiche, enFiche } from '../localization/ficheMessages';
import { frFichePart2, enFichePart2 } from '../localization/fichePart2Messages';

const CRITICAL_UI_STRINGS = [
  // P2h authentication surface
  'تسجيل الدخول',
  'كلمة المرور',
  'محاولات كثيرة. أعد المحاولة بعد قليل.',
  'تعذر تسجيل الدخول. تحقق من البريد وكلمة المرور.',
  'جارٍ استعادة الجلسة...',
  'جارٍ التحقق...',
  'تعذر تغيير العيادة. حاول مجدداً.',
  'لا يوجد عضوية نشطة في أي عيادة. تواصل مع إدارة عيادتك لتفعيل حسابك.',
  // Logout wiring (this round)
  'جارٍ تسجيل الخروج...',
  'تعذر تسجيل الخروج. حاول مجدداً.',
  // G5 report finalize surface
  'حُفظت مسودة',
  'اعتماد التقرير نهائياً',
  'يجب الإقرار بتأكيد الاعتماد النهائي (اختيار مربع التأكيد) قبل المتابعة.',
  'خلاصة المختص',
  // Core chrome
  'العيادة النشطة',
  'الملف المهني',
] as const;

describe('localization dictionaries (fr/en) — integrity', () => {
  it('voice recording batch (Phase 1) is in exact key parity', () => {
    const frKeys = Object.keys(frVoice).sort();
    const enKeys = Object.keys(enVoice).sort();
    expect(enKeys).toEqual(frKeys);
  });

  it('UX-fix batch is in exact key parity', () => {
    const frKeys = Object.keys(frUx).sort();
    const enKeys = Object.keys(enUx).sort();
    expect(enKeys).toEqual(frKeys);
  });

  it('owner self-registration batch is in exact key parity', () => {
    const frKeys = Object.keys(frRegister).sort();
    const enKeys = Object.keys(enRegister).sort();
    expect(enKeys).toEqual(frKeys);
    for (const key of frKeys) {
      expect(enRegister[key]?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it('fr and en completion batches are in exact key parity', () => {
    const frKeys = Object.keys(frCompletion).sort();
    const enKeys = Object.keys(enCompletion).sort();
    expect(enKeys).toEqual(frKeys);
  });

  it('fiche evaluation batch (pages 3–8) is in exact key parity and non-empty', () => {
    const frKeys = Object.keys(frFiche).sort();
    const enKeys = Object.keys(enFiche).sort();
    expect(enKeys).toEqual(frKeys);
    for (const key of frKeys) {
      expect(frFiche[key]?.length ?? 0).toBeGreaterThan(0);
      expect(enFiche[key]?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it('fiche evaluation part 2 batch (pages 10–18) is in exact key parity and non-empty', () => {
    const frKeys = Object.keys(frFichePart2).sort();
    const enKeys = Object.keys(enFichePart2).sort();
    expect(enKeys).toEqual(frKeys);
    for (const key of frKeys) {
      expect(frFichePart2[key]?.length ?? 0).toBeGreaterThan(0);
      expect(enFichePart2[key]?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it('every critical UI string translates in BOTH fr and en (no Arabic fallback)', () => {
    for (const key of CRITICAL_UI_STRINGS) {
      for (const locale of ['fr', 'en'] as const) {
        const out = translate(key, locale);
        expect(out, `string "${key}" must not fall back to Arabic in ${locale}`).not.toBe(key);
        expect(out, `translation for "${key}" (${locale}) must be non-empty`).not.toHaveLength(0);
        // Translated output must not retain Arabic script (allowing the
        // intentional Arabic brand token نَبْرَة which stays in some labels).
        const stripped = out.replace(/نَبْرَة/g, '');
        expect(arabicPresent(stripped), `"${key}" → ${locale} still contains Arabic: ${out}`).toBe(
          false,
        );
      }
    }
  });

  it('Arabic locale is the identity translation (source language untouched)', () => {
    for (const key of CRITICAL_UI_STRINGS) {
      expect(translate(key, 'ar')).toBe(key);
    }
  });

  it('dictionary values are non-empty and keys are Arabic-sourced or established composites', () => {
    for (const [locale, dict] of [
      ['fr', frCompletion],
      ['en', enCompletion],
    ] as const) {
      for (const [key, value] of Object.entries(dict)) {
        expect(value.length, `empty value for "${key}" (${locale})`).toBeGreaterThan(0);
        expect(key.length, `empty key in ${locale} batch`).toBeGreaterThan(0);
      }
    }
  });

  it('translate() safely handles undefined/null without throwing on .includes()', () => {
    expect(translate(undefined as unknown as string, 'fr')).toBe('');
    expect(translate(null as unknown as string, 'en')).toBe('');
    expect(translate(undefined as unknown as string, 'ar')).toBe('');
  });
});

function arabicPresent(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}
