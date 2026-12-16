import { describe, expect, it } from 'vitest';
import { frV2, enV2 } from '../localization/v2Messages';
import { translate } from '../localization/messages';
import { ANALYZE_BUTTON_LABEL_FR } from '../web/state/v2Profiling';

/**
 * V2 profiling batch (Cahier des charges V2.0): fr/en dictionaries must stay
 * in EXACT key parity with non-empty values, and the critical V2 chrome
 * strings must never fall back to Arabic under fr/en locales. Clinical
 * CONTENT (fiche item wording, engine texts) is intentionally NOT in this
 * dictionary — it is rendered verbatim from the backend in the original
 * French/Arabic.
 */
describe('v2Messages — localization integrity', () => {
  it('fr/en batches are in exact key parity', () => {
    expect(Object.keys(enV2).sort()).toEqual(Object.keys(frV2).sort());
  });

  it('every translation is non-empty', () => {
    for (const [key, value] of Object.entries(frV2)) {
      expect(value.length, key).toBeGreaterThan(0);
      expect((enV2[key] ?? '').length, key).toBeGreaterThan(0);
    }
  });

  it('critical V2 chrome strings are covered under fr and en', () => {
    const critical = [
      'ورقة التقييم الأصلية (12 مرحلة)',
      'القاموس الموحد للعلامات السريرية',
      'التنميط السريري V2',
      'حفظ المسودة يختلف عن الاعتماد السريري — كل مرحلة تُحفظ وتُستأنف بشكل مستقل.',
      'أؤكد أن جميع المراحل الـ12 اكتملت وأن أرغب في إنهاء ورقة التقييم (للقراءة بعد الإنهاء).',
      'لا تُعرض الأنماط المرتبطة في واجهة اختيار العلامات — منعًا لتوجيه القرار أثناء التوثيق.',
      'كل مراسيم تبقى غير مفعّلة للاستخدام السريري حتى يعتمدها المختص المسؤول — لا تُعرض الأنماط في واجهة اختيار العلامات، فقط هنا.',
      'اعتماد النمط',
      'تعديل النمط',
      'رفض الاقتراح',
      'ورقة التقييم V2 (12 مرحلة)',
      'العلامات السريرية (V2)',
      'التنميط V2',
      'أوراق التقييم',
      'اختيار العلامات',
      'التحليل والنتائج',
    ] as const;
    for (const key of critical) {
      expect(translate(key, 'fr'), key).not.toBe(key);
      expect(translate(key, 'en'), key).not.toBe(key);
    }
  });

  it('keeps the exact mandated analyze button label (French, verbatim)', () => {
    expect(ANALYZE_BUTTON_LABEL_FR).toBe('Analyser les signes et proposer un profil');
    // The label itself is content — it must NOT be transformed by translate().
    expect(translate(ANALYZE_BUTTON_LABEL_FR, 'fr')).toBe(ANALYZE_BUTTON_LABEL_FR);
    expect(translate(ANALYZE_BUTTON_LABEL_FR, 'en')).toBe(ANALYZE_BUTTON_LABEL_FR);
  });
});
