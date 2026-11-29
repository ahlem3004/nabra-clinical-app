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
  overview: 'إليك نظرة عامة على نشاطك السريري اليوم',
  demo: 'بيانات تجريبية',
  privacyTitle: 'حماية خصوصية المريض',
  privacyBody: 'الملاحظات والقياسات منفصلة عن التفسير السريري، والتحليلات الآلية ليست تشخيصاً. جميع الاستنتاجات تخضع لمراجعة الأخصائي وتبقى بيانات المرضى محمية داخل العيادة.',
} as const;

export type ArabicMessageKey = keyof typeof ar;
export type LocaleCode = 'ar' | 'fr' | 'en';

// Keep copy behind a locale boundary; French and English dictionaries can be added
// without changing screen components. Arabic is the default and RTL locale.
export const defaultLocale: LocaleCode = 'ar';
