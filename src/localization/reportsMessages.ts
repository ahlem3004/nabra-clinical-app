/**
 * Phase 2.2-E — localization for the unified reports & history screen
 * (Arabic default UI wording; FR/EN translations for the interface chrome.
 * Report CONTENT is the frozen snapshot's own bilingual/verbatim wording and
 * is never re-translated by this layer.)
 */
export const frReports: Record<string, string> = {
  'جارٍ تحميل تاريخ التقارير...': 'Chargement de l’historique des rapports…',
  'مسار التقارير الموحّدة غير مفعّل في هذا النشر. لا تُعرض بيانات محاكاة — التفعيل يتطلب قرار التقطيع الموحّد.':
    'Le parcours de rapports unifiés n’est pas activé dans ce déploiement. Aucune donnée simulée n’est affichée — l’activation requiert la décision de bascule unifiée.',
  'العودة إلى ملف المريض': 'Retour au dossier du patient',
  'تقرير موحّد لهذا التقييم': 'Rapport unifié de cette évaluation',
  'لحظة غير قابلة للتغيير من التقييم والسجل والبروفيل: الاقتراح يبقى اقتراحاً والقرار قرار المختص.':
    'Instantané immuable de l’évaluation, du registre et du profilage : la proposition reste une proposition, la décision appartient au spécialiste.',
  'إنشاء مسودة تقرير موحّد': 'Créer un brouillon de rapport unifié',
  'أُنشئت مسودة التقرير الموحّد (لحظة غير قابلة للتغيير).':
    'Brouillon de rapport unifié créé (instantané immuable).',
  'التاريخ الكامل': 'Historique complet',
  'كل التقارير القابلة للقراءة — القديمة والموحّدة — مرتبة من الأحدث.':
    'Tous les rapports lisibles — historiques et unifiés — du plus récent au plus ancien.',
  'لا توجد تقارير محفوظة لهذا المريض بعد.': 'Aucun rapport enregistré pour ce patient pour le moment.',
  'تقارير موحّدة (لحظة غير قابلة للتغيير)': 'Rapports unifiés (instantané immuable)',
  'تقارير تاريخية — نظام سابق، محفوظة كما هي': 'Rapports historiques — système précédent, conservés tels quels',
  'محتوى التقرير': 'Contenu du rapport',
  'الإصدار': 'Version',
  'معتمد نهائياً': 'Validé définitivement',
  'مسودة': 'Brouillon',
  'تقرير موحّد': 'Rapport unifié',
  'تقرير تاريخي (نظام سابق)': 'Rapport historique (système précédent)',
  'تقرير تاريخي: المحتوى المحفوظ من النظام السابق يُعرض كما هو بجواره الأقسام الرئيسية فقط — لا يُعاد تفسيره أبداً كأنواع D01–D07.':
    'Rapport historique : le contenu conservé du système précédent est affiché tel quel, sections principales uniquement — jamais réinterprété en types D01–D07.',
  'مصدر اللحظة (provenance)': 'Provenance de l’instantané',
  'محرك البروفيل': 'Moteur de profilage',
  'مرجع البروفيل': 'Référence du profilage',
  'العلامات السريرية (السجل الموحّد)': 'Signes cliniques (registre unifié)',
  'الأدلة المؤكدة (مراجع دقيقة)': 'Preuves confirmées (références exactes)',
  'اقتراح المحرك — دعم قرار، ليس تشخيصاً': 'Proposition du moteur — aide à la décision, pas un diagnostic',
  'أنواع مقترحة (شفافة: مطابِق/نواقص)': 'Types proposés (transparent : correspondances/manquants)',
  'القرار السريري — اعتماد المختص (مميّز عن الاقتراح)': 'Décision clinique — validation du spécialiste (distincte de la proposition)',
  'لا قرار سريري مسجّل بعد — الاقتراح ليس نتيجة معتمدة.':
    'Aucune décision clinique enregistrée — la proposition n’est pas un résultat validé.',
  'ملحق النظام السابق موجود داخل اللحظة، محفوظاً كما هو وغير معاد تفسيره.':
    'L’annexe du système précédent est présente dans l’instantané, conservée telle quelle et jamais réinterprétée.',
  'خلاصة المختص': 'Conclusion du spécialiste',
  'خلاصة المختص (مطلوبة للاعتماد)': 'Conclusion du spécialiste (requise pour la validation)',
  'التوصيات (اختياري)': 'Recommandations (facultatif)',
  'أؤكد أن هذه الخلاصة قرار سريري من إعدتي (الاعتماد نهائي وغير قابل للتعديل).':
    'Je confirme que cette conclusion est une décision clinique de ma part (la validation est définitive et non modifiable).',
  'اعتماد التقرير نهائياً': 'Valider le rapport définitivement',
  'اعتُمد التقرير نهائياً — لم يعد قابلاً للتعديل.': 'Rapport validé définitivement — il n’est plus modifiable.',
};

export const enReports: Record<string, string> = {
  'جارٍ تحميل تاريخ التقارير...': 'Loading report history…',
  'مسار التقارير الموحّدة غير مفعّل في هذا النشر. لا تُعرض بيانات محاكاة — التفعيل يتطلب قرار التقطيع الموحّد.':
    'The unified reports workflow is not enabled in this deployment. No simulated data is shown — enablement requires the unified-cutover decision.',
  'العودة إلى ملف المريض': 'Back to patient file',
  'تقرير موحّد لهذا التقييم': 'Unified report for this assessment',
  'لحظة غير قابلة للتغيير من التقييم والسجل والبروفيل: الاقتراح يبقى اقتراحاً والقرار قرار المختص.':
    'An immutable snapshot of the assessment, registry and profiling: the proposal stays a proposal, the decision belongs to the clinician.',
  'إنشاء مسودة تقرير موحّد': 'Create unified report draft',
  'أُنشئت مسودة التقرير الموحّد (لحظة غير قابلة للتغيير).':
    'Unified report draft created (immutable snapshot).',
  'التاريخ الكامل': 'Full history',
  'كل التقارير القابلة للقراءة — القديمة والموحّدة — مرتبة من الأحدث.':
    'All readable reports — historical and unified — newest first.',
  'لا توجد تقارير محفوظة لهذا المريض بعد.': 'No reports saved for this patient yet.',
  'تقارير موحّدة (لحظة غير قابلة للتغيير)': 'Unified reports (immutable snapshot)',
  'تقارير تاريخية — نظام سابق، محفوظة كما هي': 'Historical reports — previous system, preserved verbatim',
  'محتوى التقرير': 'Report content',
  'الإصدار': 'Version',
  'معتمد نهائياً': 'Finalized',
  'مسودة': 'Draft',
  'تقرير موحّد': 'Unified report',
  'تقرير تاريخي (نظام سابق)': 'Historical report (previous system)',
  'تقرير تاريخي: المحتوى المحفوظ من النظام السابق يُعرض كما هو بجواره الأقسام الرئيسية فقط — لا يُعاد تفسيره أبداً كأنواع D01–D07.':
    'Historical report: content preserved from the previous system is shown verbatim, main sections only — never reinterpreted as D01–D07 types.',
  'مصدر اللحظة (provenance)': 'Snapshot provenance',
  'محرك البروفيل': 'Profiling engine',
  'مرجع البروفيل': 'Profiling reference',
  'العلامات السريرية (السجل الموحّد)': 'Clinical signs (unified registry)',
  'الأدلة المؤكدة (مراجع دقيقة)': 'Confirmed evidence (exact references)',
  'اقتراح المحرك — دعم قرار، ليس تشخيصاً': 'Engine proposal — decision support, not a diagnosis',
  'أنواع مقترحة (شفافة: مطابِق/نواقص)': 'Proposed types (transparent: matched/missing)',
  'القرار السريري — اعتماد المختص (مميّز عن الاقتراح)': 'Clinical decision — clinician-approved (distinct from the proposal)',
  'لا قرار سريري مسجّل بعد — الاقتراح ليس نتيجة معتمدة.':
    'No clinical decision recorded yet — the proposal is not a validated result.',
  'ملحق النظام السابق موجود داخل اللحظة، محفوظاً كما هو وغير معاد تفسيره.':
    'The previous-system annex is present inside the snapshot, preserved verbatim and never reinterpreted.',
  'خلاصة المختص': 'Clinician’s conclusion',
  'خلاصة المختص (مطلوبة للاعتماد)': 'Clinician’s conclusion (required to finalize)',
  'التوصيات (اختياري)': 'Recommendations (optional)',
  'أؤكد أن هذه الخلاصة قرار سريري من إعدتي (الاعتماد نهائي وغير قابل للتعديل).':
    'I confirm this conclusion is a clinical decision of my own (finalization is permanent and non-editable).',
  'اعتماد التقرير نهائياً': 'Finalize report permanently',
  'اعتُمد التقرير نهائياً — لم يعد قابلاً للتعديل.': 'Report finalized permanently — it is no longer editable.',
};
