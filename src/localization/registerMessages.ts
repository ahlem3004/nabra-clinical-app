/**
 * Owner self-registration strings ("Create Owner Account"). Arabic is the
 * source locale; fr/en dictionaries are kept in EXACT key parity (enforced
 * by localizationCoverage.spec.ts). Registered LAST in messages.ts so these
 * translations win over any earlier generic batch.
 */
export const frRegister: Record<string, string> = {
  // LoginScreen choice
  'إنشاء حساب مالك عيادة جديد': 'Créer un compte de propriétaire de clinique',
  // OwnerRegisterScreen
  'إنشاء حساب مالك عيادة جديد — عيادتك الخاصة ببياناتها المستقلة': 'Créer un compte de propriétaire — votre propre clinique avec des données indépendantes',
  'الاسم العائلي': 'Nom',
  'كلمة المرور (12 حرفاً على الأقل)': 'Mot de passe (12 caractères minimum)',
  'يوجد حساب بهذا البريد الإلكتروني أو اسم عيادة مشابه. سجّل الدخول أو اختر اسماً آخر.': 'Un compte avec cet e-mail existe déjà ou un nom de clinique similaire est pris. Connectez-vous ou choisissez un autre nom.',
  'تعذر إنشاء الحساب. تحقق من البيانات والاتصال ثم أعد المحاولة.': 'Impossible de créer le compte. Vérifiez les données et la connexion puis réessayez.',
  'يمكنك تصحيح البيانات وإعادة المحاولة، أو التبديل إلى تسجيل الدخول.': 'Vous pouvez corriger les données et réessayer, ou passer à la connexion.',
  'جارٍ إنشاء الحساب...': 'Création du compte…',
  'إنشاء الحساب والدخول': 'Créer le compte et se connecter',
  'لديك حساب بالفعل؟ تسجيل الدخول': 'Vous avez déjà un compte ? Se connecter',
  'يُنشأ حساب مالك عيادة مستقل — لا يُنضم إلى عيادة قائمة. بيانات المرضى تبقى محمية داخل عيادتك.': 'Un compte de propriétaire indépendant est créé — aucune adhésion à une clinique existante. Les données des patients restent protégées au sein de votre clinique.',
  'أدخل الاسم الكامل.': 'Saisissez le nom complet.',
};

export const enRegister: Record<string, string> = {
  // LoginScreen choice
  'إنشاء حساب مالك عيادة جديد': 'Create clinic owner account',
  // OwnerRegisterScreen
  'إنشاء حساب مالك عيادة جديد — عيادتك الخاصة ببياناتها المستقلة': 'Create a clinic-owner account — your own clinic with independent data',
  'الاسم العائلي': 'Last name',
  'كلمة المرور (12 حرفاً على الأقل)': 'Password (at least 12 characters)',
  'يوجد حساب بهذا البريد الإلكتروني أو اسم عيادة مشابه. سجّل الدخول أو اختر اسماً آخر.': 'An account with this email already exists, or a similar clinic name is taken. Log in instead or choose a different name.',
  'تعذر إنشاء الحساب. تحقق من البيانات والاتصال ثم أعد المحاولة.': 'Could not create the account. Check the details and your connection, then try again.',
  'يمكنك تصحيح البيانات وإعادة المحاولة، أو التبديل إلى تسجيل الدخول.': 'You can correct the details and try again, or switch to logging in.',
  'جارٍ إنشاء الحساب...': 'Creating the account…',
  'إنشاء الحساب والدخول': 'Create account & sign in',
  'لديك حساب بالفعل؟ تسجيل الدخول': 'Already have an account? Log in',
  'يُنشأ حساب مالك عيادة مستقل — لا يُنضم إلى عيادة قائمة. بيانات المرضى تبقى محمية داخل عيادتك.': 'An independent clinic-owner account is created — no membership in an existing clinic. Patient data stays protected within your clinic.',
  'أدخل الاسم الكامل.': 'Enter the full name.',
};
