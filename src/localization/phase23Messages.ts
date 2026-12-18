/**
 * Phase 2.3 — localization for owner-testing screens (unified registry,
 * D01–D07 profiling, reference catalogue). Arabic is the source wording;
 * FR/EN translations cover the interface chrome. Clinical content (sign
 * names, definitions, fiche wording) is the original source wording and is
 * never re-translated by this layer — missing Arabic labels are shown as
 * pending, not machine-translated.
 */
export const frPhase23: Record<string, string> = {
  // Registry
  'جارٍ تحميل السجل...': 'Chargement du registre…',
  'مسار السجل الموحّد غير مفعّل في هذا النشر. لا تُعرض بيانات محاكاة — التفعيل يتطلب قرار التقطيع الموحّد.':
    'Le parcours de registre unifié n’est pas activé dans ce déploiement. Aucune donnée simulée n’est affichée — l’activation requiert la décision de bascule unifiée.',
  'العودة إلى ملف المريض': 'Retour au dossier du patient',
  'طبقة الأدلة للمريض: 65 علامة مرجعية بحالاتها الأصلية. التأكيد يغطي الملاحظة الحالية بالضبط، ولا يُستنتج أي شيء تلقائياً.':
    'Couche de preuves du patient : 65 signes de référence avec leurs statuts d’origine. La confirmation couvre exactement l’observation courante ; rien n’est déduit automatiquement.',
  'الأدلة = الملاحظات الحالية المؤكدة-الموجودة فقط. العناصر غير المقيّمة ليست غائبة.':
    'Preuves = uniquement les observations courantes confirmées-présentes. Les éléments non évalués ne sont pas « absents ».',
  'أدلة مؤكدة حالياً': 'Preuves confirmées actuellement',
  'كل كتابة (توثيق/تأكيد) حصراً لأخصائية النطق، مع تدقيق ومراجعة كاملة في سجل التدقيق.':
    'Chaque écriture (documentation/confirmation) est réservée à l’orthophoniste, avec piste d’audit complète dans le journal d’audit.',
  'النوع': 'Type',
  'أحداث': 'Événements',
  'توثيق': 'Documenter',
  'لم تُوثَّق بعد': 'Pas encore documenté',
  'مؤكدة': 'confirmé',
  'سُجّلت الملاحظة في سجل الأحداث غير القابل للتغيير — أكّدها لتصبح دليلاً.':
    'Observation enregistrée dans le journal d’événements immuable — confirmez-la pour en faire une preuve.',
  'أُكدّت الملاحظة الحالية — أصبحت دليلاً مؤكداً مرتبطاً بحدثها بالضبط.':
    'Observation courante confirmée — elle devient une preuve liée à son événement exact.',
  'المصادر (سطر لكل مصدر) — تُجمَّد مع الحدث ولا تُدمج أبداً في أحداث سابقة':
    'Sources (une ligne par source) — figées avec l’événement, jamais fusionnées dans des événements passés',
  'حفظ التوثيق': 'Enregistrer la documentation',
  'إلغاء': 'Annuler',
  'جارٍ تحميل سجل الأحداث...': 'Chargement du journal d’événements…',
  'لا أحداث بعد — سجل الأحداث غير القابل للتغيير فارغ لهذه العلامة.':
    'Aucun événement — le journal immuable est vide pour ce signe.',
  'تأكيد': 'confirmation',
  'يستبدل حدثاً سابقاً': 'remplace un événement antérieur',
  'تأكيد هذه الملاحظة': 'Confirmer cette observation',
  'موجود': 'Présent',
  'غائب بعد الفحص': 'Absent après l’examen',
  'غير مُقيَّم': 'Non évalué',
  'غير محدد': 'Indéterminé',
  // Profiling
  'جارٍ تحميل نتائج البروفيل...': 'Chargement des résultats de profilage…',
  'مسار البروفيل غير مفعّل في هذا النشر. لا تُعرض بيانات محاكاة — التفعيل يتطلب قرار التقطيع الموحّد.':
    'Le parcours de profilage n’est pas activé dans ce déploiement. Aucune donnée simulée n’est affichée — l’activation requiert la décision de bascule unifiée.',
  'محرّك دعم قرار فقط، ليس تشخيصاً: الأدلة = الملاحظات الحالية المؤكدة-الموجودة، والاقتراح شفاف (مطابِق/نواقص) بلا درجات أو عتبات، وقرار المختص منفصل ونهائي.':
    'Moteur d’aide à la décision uniquement, jamais un diagnostic : preuves = observations courantes confirmées-présentes ; proposition transparente (correspondances/manquants) sans scores ni seuils ; décision du spécialiste séparée et finale.',
  'المدخلات تُجمع من الخادم (السجل + مراسبات العيادة المعتمدة) — العميل لا يرسل أي دليل.':
    'Les entrées sont collectées côté serveur (registre + correspondances activées de la clinique) — le client n’envoie aucune preuve.',
  'تشغيل البروفيل الآن': 'Lancer le profilage maintenant',
  'كل تشغيل يُنشئ لقطة غير قابلة للتغيير تحفظ الأدلة بالضبط ونسخة المحرّك. المراسبات غير المعتمدة سريرياً لا تُفعّل — الحالة المحظورة تُعرض مع سببها.':
    'Chaque exécution crée un instantané immuable (preuves exactes + version du moteur). Les correspondances non validées cliniquement ne s’activent pas — l’état bloqué est affiché avec sa raison.',
  'أُنتجت نتيجة محظورة (مسجّلة كاملة مع سببها) — لا اقتراح بدون اعتماد سريري للمراسبات.':
    'Résultat bloqué produit (enregistré avec sa raison) — aucune proposition sans validation clinique des correspondances.',
  'أُنتجت نتيجة جديدة — مقترح شفاف يتطلب مراجعة المختص، وليس تشخيصاً.':
    'Nouveau résultat produit — proposition transparente exigeant la revue du spécialiste, pas un diagnostic.',
  'حالة المراسبات المرجعية (D01–D07)': 'État des correspondances de référence (D01–D07)',
  'مرجع النظام فقط — كلها بانتظار الاعتماد السريري (D-3)؛ لا شيء مُفعّل ولا شيء مُخترع.':
    'Référence du système uniquement — toutes en attente de validation clinique (D-3) ; rien d’activé, rien d’inventé.',
  'مشتق (بلا مراسبات مباشرة)': 'dérivé (aucune correspondance directe)',
  'مراسبات مقترحة': 'Correspondances proposées',
  'بحالة': 'statut',
  'مفعّلة سريرياً': 'activées cliniquement',
  'النتائج المحفوظة': 'Résultats enregistrés',
  'كل نتيجة لقطة غير قابلة للتغيير — تُعرض الأخيرة أولاً.':
    'Chaque résultat est un instantané immuable — le plus récent d’abord.',
  'لا نتائج محفوظة بعد — شغّل المحرّك لإنشاء أول لقطة.':
    'Aucun résultat enregistré — lancez le moteur pour créer le premier instantané.',
  'محظورة (السبب مسجّل)': 'bloquée (raison enregistrée)',
  'مقترح — يتطلب مراجعة المختص': 'proposition — revue du spécialiste requise',
  'قرار مسجّل': 'décision enregistrée',
  'أدلة': 'Preuves',
  'أنواع مقترحة': 'Types proposés',
  'تفصيل النتيجة': 'Détail du résultat',
  'شفافية كاملة: الأدلة المستخدمة بالضبط + سبب الحظر أو قوائم المطابِق/النواقص.':
    'Transparence totale : preuves utilisées exactement + raison de blocage ou listes correspondances/manquants.',
  'اقتراح المحرك — دعم قرار، ليس تشخيصاً · يتطلب مراجعة المختص':
    'Proposition du moteur — aide à la décision, pas un diagnostic · revue du spécialiste requise',
  'سبب الحظر': 'Raison du blocage',
  'مطابِق': 'Correspondances',
  'نواقص': 'Manquants',
  'الأدلة المستخدمة (بالضبط)': 'Preuves utilisées (exactement)',
  'لا أدلة مؤكدة-موجودة حالياً — وثّق وأكّد العلامات في السجل أولاً.':
    'Aucune preuve confirmée-présente actuellement — documentez et confirmez d’abord les signes dans le registre.',
  'القرار السريري (اعتماد المختص — مميّز عن الاقتراح)':
    'Décision clinique (validation du spécialiste — distincte de la proposition)',
  'تسجيل القرار السريري (أخصائية النطق فقط — نهائي ولا يُعدَّل)':
    'Enregistrer la décision clinique (orthophoniste uniquement — finale, non modifiable)',
  'أؤكد الاقتراح': 'Je valide la proposition',
  'أعدّل النوع': 'Je modifie le type',
  'أرفض': 'Je refuse',
  'تعليق (اختياري)': 'Commentaire (facultatif)',
  'حفظ القرار النهائي': 'Enregistrer la décision finale',
  'سُجّل القرار السريري — نهائي، ولا يعدّل أبداً اللقطة المحفوظة للاقتراح.':
    'Décision clinique enregistrée — finale, elle ne modifie jamais l’instantané de la proposition.',
  // Reference catalogue
  'جارٍ تحميل المرجع السريري...': 'Chargement de la référence clinique…',
  'واجهة المرجع غير متاحة في هذا النشر. لا تُعرض بيانات محاكاة — أعد المحاولة أو راجع إعدادات النشر.':
    'L’interface de référence n’est pas disponible dans ce déploiement. Aucune donnée simulée — réessayez ou vérifiez la configuration.',
  'العودة إلى لوحة التحكم': 'Retour au tableau de bord',
  'طبقة البيانات المرجعية للنظام الموحّد — معروضة كما هي: كل عنصر يحمل حالته الحقيقية، والمحتوى الناقص من المصدر يظهر ناقصاً ولا يُخترع أبداً.':
    'Couche de données de référence du système unifié — affichée telle quelle : chaque élément porte son statut réel, le contenu manquant du document source apparaît manquant et n’est jamais inventé.',
  'الأنواع D01–D07': 'Types D01–D07',
  'D07 مشتق بالتصميم (بلا مراسبات مباشرة). الأوصاف الناقصة تظهر كناقصة بانتظار المصدر.':
    'D07 est dérivé par conception (aucune correspondance directe). Les descriptions manquantes apparaissent manquantes, en attente du document source.',
  'الاسم العربي: بانتظار المصدر': 'Nom arabe : en attente du document source',
  'الوصف: بانتظار المصدر السريري': 'Description : en attente du document source clinique',
  'بانتظار الاعتماد السريري': 'En attente de validation clinique',
  'مشتق': 'dérivé',
  'المراسبات المقترحة (70)': 'Correspondances proposées (70)',
  'علامة → نوع، بحالة الاعتماد لكل عيادة. لا تُفعّل أي مراسبة قبل الاعتماد السريري، والمبررات الناقصة تظهر ناقصة.':
    'Signe → type, avec l’état de validation par clinique. Aucune correspondance ne s’active avant la validation clinique ; les justifications manquantes apparaissent manquantes.',
  'لا مراسبات مباشرة (مشتق) — لا يُخترع لها مراسبات.':
    'Aucune correspondance directe (dérivé) — aucune correspondance n’est inventée.',
  'بانتظار الاعتماد': 'en attente de validation',
  'التبرير: بانتظار المصدر': 'justification : en attente du document source',
  'العلامات المرجعية (65)': 'Signes de référence (65)',
  'مصنفة حسب الأنظمة الفرعية الستة، بالأسماء الأصلية (فرنسي + عربي متوفر). التسميات الناقصة تظهر بانتظار المصدر.':
    'Classés selon les six sous-systèmes, avec les noms d’origine (français + arabe lorsqu’il existe). Les noms manquants apparaissent en attente du document source.',
  'التعريف: بانتظار المصدر': 'Définition : en attente du document source',
  'الأسماء الفرنسية هي الصياغة الأصلية للمصدر؛ الأسماء العربية الناقصة تُستكمل من المصدر فقط عند توفّره.':
    'Les noms français sont la formulation d’origine du document source ; les noms arabes manquants ne seront complétés qu’à partir de ce document.',
};

export const enPhase23: Record<string, string> = {
  // Registry
  'مسار السجل الموحّد غير مفعّل في هذا النشر. لا تُعرض بيانات محاكاة — التفعيل يتطلب قرار التقطيع الموحّد.':
    'The unified registry workflow is not enabled in this deployment. No simulated data is shown — enablement requires the unified-cutover decision.',
  'طبقة الأدلة للمريض: 65 علامة مرجعية بحالاتها الأصلية. التأكيد يغطي الملاحظة الحالية بالضبط، ولا يُستنتج أي شيء تلقائياً.':
    'The patient’s evidence layer: 65 reference signs with their original statuses. Confirmation covers exactly the current observation; nothing is inferred automatically.',
  'الأدلة = الملاحظات الحالية المؤكدة-الموجودة فقط. العناصر غير المقيّمة ليست غائبة.':
    'Evidence = only confirmed-PRESENT current observations. Items not evaluated are not “absent”.',
  'كل كتابة (توثيق/تأكيد) حصراً لأخصائية النطق، مع تدقيق ومراجعة كاملة في سجل التدقيق.':
    'Every write (documentation/confirmation) is ORTHOPHONIST-only, with a full audit trail in the audit log.',
  'سُجّلت الملاحظة في سجل الأحداث غير القابل للتغيير — أكّدها لتصبح دليلاً.':
    'Observation recorded in the immutable event log — confirm it to make it evidence.',
  'أُكدّت الملاحظة الحالية — أصبحت دليلاً مؤكداً مرتبطاً بحدثها بالضبط.':
    'Current observation confirmed — it is now confirmed evidence tied to its exact event.',
  'المصادر (سطر لكل مصدر) — تُجمَّد مع الحدث ولا تُدمج أبداً في أحداث سابقة':
    'Sources (one line each) — frozen with the event, never merged into past events',
  'لا أحداث بعد — سجل الأحداث غير القابل للتغيير فارغ لهذه العلامة.':
    'No events yet — the immutable event log is empty for this sign.',
  // Profiling
  'مسار البروفيل غير مفعّل في هذا النشر. لا تُعرض بيانات محاكاة — التفعيل يتطلب قرار التقطيع الموحّد.':
    'The profiling workflow is not enabled in this deployment. No simulated data is shown — enablement requires the unified-cutover decision.',
  'محرّك دعم قرار فقط، ليس تشخيصاً: الأدلة = الملاحظات الحالية المؤكدة-الموجودة، والاقتراح شفاف (مطابِق/نواقص) بلا درجات أو عتبات، وقرار المختص منفصل ونهائي.':
    'A decision-support engine only, never a diagnosis: evidence = confirmed-PRESENT current observations; transparent proposals (matched/missing) with no scores or thresholds; the clinician’s decision is separate and final.',
  'المدخلات تُجمع من الخادم (السجل + مراسبات العيادة المعتمدة) — العميل لا يرسل أي دليل.':
    'Inputs are collected server-side (registry + the clinic’s activated correspondences) — the client sends no evidence at all.',
  'كل تشغيل يُنشئ لقطة غير قابلة للتغيير تحفظ الأدلة بالضبط ونسخة المحرّك. المراسبات غير المعتمدة سريرياً لا تُفعّل — الحالة المحظورة تُعرض مع سببها.':
    'Each run creates an immutable snapshot storing the exact evidence and the engine version. Clinically unvalidated correspondences are never activated — the blocked state is shown with its reason.',
  'أُنتجت نتيجة محظورة (مسجّلة كاملة مع سببها) — لا اقتراح بدون اعتماد سريري للمراسبات.':
    'A blocked result was produced (fully recorded with its reason) — no proposal without clinical validation of the correspondences.',
  'أُنتجت نتيجة جديدة — مقترح شفاف يتطلب مراجعة المختص، وليس تشخيصاً.':
    'A new result was produced — a transparent proposal requiring the clinician’s review, not a diagnosis.',
  'مرجع النظام فقط — كلها بانتظار الاعتماد السريري (D-3)؛ لا شيء مُفعّل ولا شيء مُخترع.':
    'System reference only — all pending clinical validation (D-3); nothing activated, nothing invented.',
  'كل نتيجة لقطة غير قابلة للتغيير — تُعرض الأخيرة أولاً.':
    'Every result is an immutable snapshot — newest first.',
  'لا نتائج محفوظة بعد — شغّل المحرّك لإنشاء أول لقطة.':
    'No saved results yet — run the engine to create the first snapshot.',
  'شفافية كاملة: الأدلة المستخدمة بالضبط + سبب الحظر أو قوائم المطابِق/النواقص.':
    'Full transparency: the exact evidence used + the blocked reason or matched/missing lists.',
  'اقتراح المحرك — دعم قرار، ليس تشخيصاً · يتطلب مراجعة المختص':
    'Engine proposal — decision support, not a diagnosis · clinician review required',
  'لا أدلة مؤكدة-موجودة حالياً — وثّق وأكّد العلامات في السجل أولاً.':
    'No confirmed-PRESENT evidence yet — document and confirm signs in the registry first.',
  'القرار السريري (اعتماد المختص — مميّز عن الاقتراح)':
    'Clinical decision (clinician-approved — distinct from the proposal)',
  'تسجيل القرار السريري (أخصائية النطق فقط — نهائي ولا يُعدَّل)':
    'Record the clinical decision (ORTHOPHONIST only — final, never edited)',
  'سُجّل القرار السريري — نهائي، ولا يعدّل أبداً اللقطة المحفوظة للاقتراح.':
    'Clinical decision recorded — final; it never edits the saved proposal snapshot.',
  // Reference catalogue
  'واجهة المرجع غير متاحة في هذا النشر. لا تُعرض بيانات محاكاة — أعد المحاولة أو راجع إعدادات النشر.':
    'The reference interface is unavailable in this deployment. No simulated data — retry or check the deployment configuration.',
  'طبقة البيانات المرجعية للنظام الموحّد — معروضة كما هي: كل عنصر يحمل حالته الحقيقية، والمحتوى الناقص من المصدر يظهر ناقصاً ولا يُخترع أبداً.':
    'The unified system’s reference data layer — shown as stored: every item carries its true status, and content missing from the source document appears missing and is never invented.',
  'D07 مشتق بالتصميم (بلا مراسبات مباشرة). الأوصاف الناقصة تظهر كناقصة بانتظار المصدر.':
    'D07 is derived by design (no direct correspondences). Missing descriptions appear missing, pending the source document.',
  'علامة → نوع، بحالة الاعتماد لكل عيادة. لا تُفعّل أي مراسبة قبل الاعتماد السريري، والمبررات الناقصة تظهر ناقصة.':
    'Sign → type, with per-clinic validation status. No correspondence is activated before clinical validation; missing justifications appear missing.',
  'لا مراسبات مباشرة (مشتق) — لا يُخترع لها مراسبات.':
    'No direct correspondences (derived) — none are invented.',
  'مصنفة حسب الأنظمة الفرعية الستة، بالأسماء الأصلية (فرنسي + عربي متوفر). التسميات الناقصة تظهر بانتظار المصدر.':
    'Grouped by the six subsystems, with original names (French + Arabic where available). Missing names appear pending the source document.',
  'الأسماء الفرنسية هي الصياغة الأصلية للمصدر؛ الأسماء العربية الناقصة تُستكمل من المصدر فقط عند توفّره.':
    'French names are the source document’s original wording; missing Arabic names will be completed only from that document.',
};
