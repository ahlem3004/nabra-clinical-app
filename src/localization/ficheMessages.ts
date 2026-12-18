/**
 * Phase 2.2-C — localization for the unified 12-stage fiche screen
 * (Arabic is the source wording; FR/EN translations for the interface chrome.
 * The fiche's CLINICAL content itself is bilingual from the original source
 * document and is never re-translated by this layer.)
 */
export const frFiche: Record<string, string> = {
  'الاستمارة السريرية — 12 مرحلة': 'Fiche clinique — 12 étapes',
  'الاستمارة الأصلية مرتبطة بهذا التقييم حصراً: مسودة لكل مرحلة، إنهاء صادق يتطلب اكتمال كل المراحل، ولا يُستبدل أي محتوى مصدري بمحتوى مُخترع.':
    'La fiche originale est liée exclusivement à cette évaluation : brouillon par étape, clôture honnête exigeant l’achèvement de toutes les étapes, aucun contenu source remplacé par du contenu inventé.',
  'مراحل الاستمارة': 'Étapes de la fiche',
  'المحتوى الأصلي للاستمارة — المصطلحات الأصلية فقط، والعناصر الناقصة من المصدر معلّمة كمعلّقة.':
    'Contenu original de la fiche — wording original uniquement ; les éléments manquants du document source sont marqués « en attente ».',
  'حالة الاستمارة': 'État de la fiche',
  'الإنهاء الصادق يتطلب تعليم كل مرحلة مكتملة صراحةً.':
    'La clôture honnête exige que chaque étape soit explicitement marquée comme achevée.',
  'عناصر معلّقة بانتظار المصدر (لا يُخترع لها محتوى):': 'Éléments en attente du document source (jamais inventés) :',
  'حفظ المسودة': 'Enregistrer le brouillon',
  'تعليم المرحلة مكتملة': 'Marquer l’étape comme achevée',
  'إنهاء الاستمارة': 'Clôturer la fiche',
  'إعادة فتح الاستمارة': 'Rouvrir la fiche',
  'لا يُستنتج الاكتمال تلقائياً: كل مرحلة تُعلَّم مكتملة بقرار المختص.':
    'L’achèvement n’est jamais déduit automatiquement : chaque étape est marquée achevée par la décision du spécialiste.',
  'عدد مرات إعادة الفتح (نفس السجل):': 'Nombre de réouvertures (même enregistrement) :',
  'حُفظت مسودة المرحلة.': 'Brouillon de l’étape enregistré.',
  'اكتملت المرحلة — راجع المراحل المتبقية ثم أنهِ الاستمارة.':
    'Étape achevée — revoyez les étapes restantes puis clôturez la fiche.',
  'أُنهيت الاستمارة السريرية.': 'Fiche clinique clôturée.',
  'أُعيد فتح الاستمارة في وضع المسودة على نفس السجل.':
    'Fiche rouverte en mode brouillon sur le même enregistrement.',
  'الاستمارة منهية — التعديل يتطلب إعادة فتح على نفس السجل.':
    'Fiche clôturée — toute modification exige une réouverture sur le même enregistrement.',
  'جارٍ تحميل الاستمارة...': 'Chargement de la fiche…',
  'تعذر تحميل الاستمارة من الخادم. تحقق من الاتصال ثم أعد المحاولة.':
    'Impossible de charger la fiche depuis le serveur. Vérifiez la connexion puis réessayez.',
  'مسار الاستمارة الموحّدة غير مفعّل في هذا النشر. لا تُعرض استمارة محاكاة — التفعيل يتطلب قرار التقطيع الموحّد.':
    'Le parcours de fiche unifiée n’est pas activé dans ce déploiement. Aucune fiche simulée n’est affichée — l’activation requiert la décision de bascule unifiée.',
  'العودة إلى التقييم': 'Retour à l’évaluation',
  'عنصر معلّق — بانتظار المستند المصدر (لا يُخترع محتوى)':
    'Élément en attente — document source manquant (contenu jamais inventé)',
  'معلّق (تحقق من المصدر)': 'en attente (vérification source)',
};

export const enFiche: Record<string, string> = {
  'الاستمارة السريرية — 12 مرحلة': 'Clinical fiche — 12 stages',
  'الاستمارة الأصلية مرتبطة بهذا التقييم حصراً: مسودة لكل مرحلة، إنهاء صادق يتطلب اكتمال كل المراحل، ولا يُستبدل أي محتوى مصدري بمحتوى مُخترع.':
    'The original fiche belongs exclusively to this assessment: per-stage drafts, an honest completion gate requiring every stage, and no source content ever replaced by invented content.',
  'مراحل الاستمارة': 'Fiche stages',
  'المحتوى الأصلي للاستمارة — المصطلحات الأصلية فقط، والعناصر الناقصة من المصدر معلّمة كمعلّقة.':
    'Original fiche content — original wording only; items missing from the source document are marked pending.',
  'حالة الاستمارة': 'Fiche status',
  'الإنهاء الصادق يتطلب تعليم كل مرحلة مكتملة صراحةً.':
    'Honest completion requires every stage to be explicitly marked completed.',
  'عناصر معلّقة بانتظار المصدر (لا يُخترع لها محتوى):': 'Items pending the source document (never invented):',
  'حفظ المسودة': 'Save draft',
  'تعليم المرحلة مكتملة': 'Mark stage completed',
  'إنهاء الاستمارة': 'Terminate fiche',
  'إعادة فتح الاستمارة': 'Reopen fiche',
  'لا يُستنتج الاكتمال تلقائياً: كل مرحلة تُعلَّم مكتملة بقرار المختص.':
    'Completion is never inferred: each stage is marked completed by the clinician’s decision.',
  'عدد مرات إعادة الفتح (نفس السجل):': 'Reopen count (same record):',
  'حُفظت مسودة المرحلة.': 'Stage draft saved.',
  'اكتملت المرحلة — راجع المراحل المتبقية ثم أنهِ الاستمارة.':
    'Stage completed — review the remaining stages then terminate the fiche.',
  'أُنهيت الاستمارة السريرية.': 'Clinical fiche terminated.',
  'أُعيد فتح الاستمارة في وضع المسودة على نفس السجل.':
    'Fiche reopened in draft mode on the same record.',
  'الاستمارة منهية — التعديل يتطلب إعادة فتح على نفس السجل.':
    'Fiche terminated — editing requires reopening the same record.',
  'جارٍ تحميل الاستمارة...': 'Loading the fiche…',
  'تعذر تحميل الاستمارة من الخادم. تحقق من الاتصال ثم أعد المحاولة.':
    'Could not load the fiche from the server. Check the connection and try again.',
  'مسار الاستمارة الموحّدة غير مفعّل في هذا النشر. لا تُعرض استمارة محاكاة — التفعيل يتطلب قرار التقطيع الموحّد.':
    'The unified fiche workflow is not enabled in this deployment. No simulated fiche is shown — enablement requires the unified-cutover decision.',
  'العودة إلى التقييم': 'Back to assessment',
  'عنصر معلّق — بانتظار المستند المصدر (لا يُخترع محتوى)':
    'Pending item — source document missing (content never invented)',
  'معلّق (تحقق من المصدر)': 'pending (source verification)',
};
