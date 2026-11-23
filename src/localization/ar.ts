export const ar = {
  brand: 'نَبْرَة',
  dashboard: 'لوحة التحكم',
  patients: 'المرضى',
  assessments: 'التقييمات السريرية',
  voiceAnalysis: 'تحليل الصوت',
  reports: 'الملفات والتقارير',
  therapy: 'متابعة العلاج',
  settings: 'الإعدادات',
  welcome: 'مرحباً بعودتك',
  today: 'السبت، 21 نوفمبر 2026',
  overview: 'إليك نظرة عامة على نشاطك السريري اليوم',
  demo: 'بيانات تجريبية',
  privacyTitle: 'حماية خصوصية المريض',
  privacyBody: 'تُعرض هنا بيانات تجريبية فقط. تبقى الملاحظات والقياسات منفصلة عن التفسير السريري، ولا تُعد التحليلات الآلية تشخيصاً. جميع الاستنتاجات تخضع لمراجعة الأخصائي.',
} as const;

export type ArabicMessageKey = keyof typeof ar;
export type LocaleCode = 'ar' | 'fr' | 'en';

// Keep copy behind a locale boundary; French and English dictionaries can be added
// without changing screen components. Arabic is the default and RTL locale.
export const defaultLocale: LocaleCode = 'ar';
