# Formulaire « Ajouter un patient » — sections 1–4 : rapport d'implémentation

**Branche :** `arena/bb7c883b-nabra-clinical-app` (arbre = baseline pré-PR #28,rollback PR #30 toujours ouvert et non fusionné)
**Date :** 2026-12-18 · **Statut :** terminé, en attente de relecture propriétaire. **Rien n'a été commité ni poussé** (voir « Décision requise » en fin de rapport).

---

## 1. Champ d'application respecté

Seul le formulaire existant « إضافة مريض جديد » (5 étapes) et sa persistance ont été modifiés.
Aucun changement aux sections d'évaluation après la §4, au catalogue de signes, au scoring, aux rapports/PDF, à l'audio, à l'authentification, aux tableaux de bord ni à l'architecture globale.
Aucune migration destructive : la migration est **additive, nullable, idempotente** (`IF NOT EXISTS`), sans réécriture ni réinterprétation de données existantes.

---

## 2. Fichiers modifiés

| Fichier | Changement |
|---|---|
| `backend/src/patients/patient-intake-options.ts` | **NOUVEAU** — vocabulaire de codes stable partagé API/UI (`CONSULTATION_REASON_CODES`, `MEDICAL_CONDITION_CODES`, `IMAGING_MODALITY_CODES`) + `filterKnownCodes` (dédoublonnage + filtrage défensif serveur). |
| `backend/prisma/schema.prisma` | 7 colonnes **additives, nullable** sur `Patient` (voir §3). |
| `backend/prisma/migrations/20261221000000_patient_intake_sections/migration.sql` | **NOUVELLE** migration SQL additive (`ADD COLUMN IF NOT EXISTS`), appliquée sur `nabra_staging` via psql. |
| `backend/src/patients/dto/patient.dto.ts` | Nouvelle classe `PatientIntakeFieldsDto` (validation class-validator) ; `CreatePatientDto` / `UpdatePatientDto` **héritent** (`extends`) de ces champs décorés — jamais redéclarés (métadonnées whitelist). |
| `backend/src/patients/patients.service.ts` | `create` : persiste les sélections structurées assainies ; `update` : patch par champ, même motif `!== undefined` qu'avant, assainissement identique. |
| `backend/src/patients/patients.service.intake.spec.ts` | **NOUVEAU** — 5 tests unitaires (création, codes inconnus, patch par champ, effacement explicite, NULL par défaut). |
| `src/types/clinical.ts` | `PatientRecord` : + `knownCause` (trouvé absent du front alors que présent au backend) + 7 champs structurés + `clinicianName`. |
| `src/web/state/dateValidation.ts` | **+ `computeAgeParts`** (âge en années/mois, pur, déterministe, testé). |
| `src/web/state/dateValidation.spec.ts` | + 5 tests `computeAgeParts`. |
| `src/web/screens/PatientScreens.tsx` | Formulaire : §1 (Âge calculé, Date de l'évaluation, Orthophoniste), §2 (motif à choix unique + Autre), §3 (antécédents multi-sélection + Autres), §4 (date d'apparition, évaluation médicale, examens, imagerie type/ résultat, étiologie, Autres informations), résumés de revue mis à jour, validations d'étape mises à jour, composant `IntakeOptionRow` (radio ○ / checkbox □ accessible `role=radio|checkbox`). |
| `src/web/state/ApiClinicalStore.tsx` | Mappage API↔UI des nouveaux champs, envoi create/patch, nom de l'orthophoniste issu de la session authentifiée à la création. |
| `src/web/state/DemoClinicalStore.tsx` | Défauts défensifs pour les 4 enregistrements de démo + nouvelles créations démo. |
| `src/localization/patientMessages.ts` | ~40 entrées FR + EN pour tous les nouveaux libellés/aides/messages (parité AR/FR/EN). |

**Généré (non édité à la main) :** `backend/src/generated/prisma/**` régénéré (`PRISMA_SCHEMA_ENGINE_BINARY=/bin/true npx prisma generate`).

---

## 3. Changements base de données (additifs uniquement)

Nouvelles colonnes `Patient` — toutes `NULL` pour les enregistrements existants, aucune donnée migrée :

| Colonne | Type | Alimentée par |
|---|---|---|
| `consultReasonOptions` | JSONB (tableau de codes) | §2 sélection(s) du motif |
| `medicalConditions` | JSONB (tableau de codes) | §3 antécédents cochés |
| `symptomOnsetDate` | DATE | §4 date d'apparition des symptômes |
| `medicalEvaluation` | TEXT (≤2000) | §4 évaluation médicale |
| `medicalExams` | TEXT (≤2000) | §4 examens médicaux |
| `imagingModalities` | JSONB (`SCANNER`/`IRM`) | §4 **type** d'imagerie |
| `imagingReport` | TEXT (≤2000) | §4 **résultat**/compte rendu (distinct du type) |

**Réutilisation des colonnes existantes (aucun doublon de source de vérité) :** Nom/Prénom → `firstName`/`lastName` (le champ « Nom complet » existant est conservé tel quel) ; « Autre » §2 → `consultReason` (texte existant) ; « Autres » §3 → `medicalHistory` ; étiologie → `knownCause` (colonne backend existante, qui manquait côté front — corrigé) ; « Autres informations » → `specialistNotes` (libellé « ملاحظات المختص / Autres informations ») ; médicaments, `priorConditions`, `neurologicalHistory`, `knownDiagnosis`, `knownLesionLocation` inchangés.
**Âge :** jamais stocké — calculé à la volée depuis `dateOfBirth` (`computeAgeParts`).
**Date de l'évaluation :** contexte de la session uniquement, délibérément NON persistée sur `Patient` (les évaluations ont leur propre `assessmentDate`) — affichée à l'étape 1 et à la revue.
**Orthophoniste :** association automatique au compte authentifié — source de vérité backend inchangée (créateur `createdByMembershipId` + ligne d'assignation créée comme avant) ; affiché en lecture seule.

Vérifié sur `nabra_staging` : les 3 patients synthétiques pré-existants ont toutes les nouvelles colonnes à `NULL`, leurs anciens textes intacts ; journal d'audit `PATIENT_CREATE`/`PATIENT_UPDATE` alimenté comme avant.

---

## 4. Description de l'interface (identité NABRA inchangée, thème clair)

Les 5 étapes existantes sont conservées (aucune étape ajoutée) ; les sections 2 et 3 de la demande correspondent à l'étape 2 (« المعلومات الطبية »), la section 4 à l'étape 3 (« المعلومات العصبية »).

**Étape 1 — المعلومات الشخصية (§1)**
- Champs existants : Nom complet, تاريخ الميلاد (YYYY-MM-DD, validation existante), الجنس (أنثى/ذكر), téléphone, e-mail, adresse.
- **العمر (يُحسب تلقائياً من تاريخ الميلاد)** : lecture seule, se met à jour dès une date valide — ex. « 42 سنة · 5 أشهر » (FR : « 42 ans · 5 mois ») ; vide si date invalide ou future (l'erreur de format s'affiche sur le champ de naissance, jamais d'âge inventé).
- **تاريخ التقييم (ليس تاريخ الميلاد)** : explicitement étiqueté « pas la date de naissance », format contrôlé, message dédié si futur ; aide « contexte de l'évaluation, non enregistré dans le dossier ».
- **الأخصائي المعالج (Orthophoniste)** (mode API uniquement) : lecture seule = compte authentifié ; aide « association automatique à l'enregistrement ».

**Étape 2 — المعلومات الطبية (§2 + §3)**
- **سبب الاستشارة \*** : panneau à choix **unique** (radio ○) avec les libellés verbatim : اضطراب الكلام، كلام غير مفهوم، تأخرات ملحوظة، بطء في الكلام، صعوبات في النطق، **Autre**. Si « Autre » est coché (ou si un ancien texte `consultReason` existe), le champ texte apparaît ; « Autre » exige le texte (blocage à l'étape avec message dédié). Les anciens textes restent affichés et jamais effacés.
- **Antécédents médicaux** : panneau à **choix multiple** (checkbox □) : AVC، Traumatisme crânien، Maladie neurodégénérative، Parkinson، Alzheimer، SLA/ALS، Tumeur، Maladie neuromusculaire، **Autres** (+ texte lié à `medicalHistory`, exigé si « Autres »).
- Champ « الأمراض السابقة » et champ médicaments **conservés inchangés**.

**Étape 3 — المعلومات العصبية (§4)**
- **تاريخ ظهور الأعراض (اختياري)** : YYYY-MM-DD, pas de futur, « ne jamais déduire ».
- **الإحالة الطبية (Évaluation médicale)** ; **الفحوصات الطبية (Examens médicaux)**.
- **Imagerie médicale** : panneau □ Scanner / □ IRM (**type** seulement) + champ « نتائج التصوير (كما وردت في التقرير الطبي) » qui n'apparaît qu'après avoir coché un type — séparation stricte type ↔ résultat, « ne jamais inventer une résultante ».
- Champs existants conservés : سبب الإحالة، التاريخ العصبي، تشخيص موثق، موقع الإصابة موثق ; **السبب/الأسباب الموثقة (Étiologie/Cause)** ajouté (colonne `knownCause` existante) ; « ملاحظات المختص / Autres informations » (libellé enrichi, champ existant).

**Étape 4** inchangée (consents) ; **Étape 5 (revue)** : les résumés des sections 1–3 affichent l'âge, la date d'évaluation, l'orthophoniste, les libellés sélectionnés (motif, maladies), la date d'apparition, l'imagerie choisie, etc.

**Contrôles** : boutons `role="radio"`/`role="checkbox"` avec `aria-checked`, focus clavier natif (boutons), couleurs de la palette NABRA existante (accent `#0037B0`, surfaces claires, mode sombre existant non activé) — aucune nouvelle dépendance ni icône.

---

## 5. Vérification exécutée

| Vérification | Résultat |
|---|---|
| Backend `tsc --noEmit` + `nest build` | ✅ propres |
| Backend vitest (37 fichiers) | ✅ **373 passed / 3 skipped** (baseline 368 + 5 nouveaux) |
| Web `typecheck:web` | ✅ propre |
| Web vitest (21 fichiers) | ✅ **220 passed** (baseline 215 + 5 nouveaux `computeAgeParts`) |
| Web `build` (vite) | ✅ propre · oxlint : **0 erreur** sur les fichiers modifiés |
| Migration appliquée `nabra_staging` (psql) | ✅ 7 colonnes visibles, idempotente |
| API — création complète (4 sections) `POST /api/patients` | ✅ tout persisté (codes, date, textes) |
| API — codes inconnus / doublons | ✅ `["LENTEUR_PAROLE","AUTRE","HACKED_CODE",…]` → codes connus uniquement, dédoublonnés |
| API — patch par champ | ✅ champs non envoyés intacts ; `null` explicite → effacement |
| API — validations | ✅ date invalide → 400 ; chaîne au lieu de tableau → 400 |
| API — anciens enregistrements | ✅ nouvelles colonnes `NULL`, textes historiques intacts, audit alimenté |
| SPA (vite) | ✅ modules transformés sans erreur (aperçu 5173 en direct) |

**Captures d'écran : indisponibles** (aucun navigateur headless dans cet environnement — CDN Playwright hors liste d'accès réseau). La description §4 ci-dessus remplace les captures ; l'aperçu live https://5173-ir0ebcv6mef2w6sifwbw9.e2b.app montre le formulaire (comptes de test habituels).

---

## 6. Ambiguïtés et points nécessitant clarification (jamais devinés)

1. **Document original de 18 pages non fourni** (pièce jointe vide, absent du dépôt et de l'historique). Les libellés sont donc les textes verbatim du brief propriétaire ; les symboles ○/□ par question n'ont **pas** pu être vérifiés page 1–2. Décisions appliquées (à confirmer) :
   - §2 motif : **choix unique (○)** — la liste se lit comme un choix principal ; interruptible vers Autre.
   - §3 antécédents : **choix multiple (□)** — cliniquement nécessaire (co-morbidités) et « multiple selection where appropriate » dans le brief.
   - §4 imagerie : **choix multiple (□)** Scanner/IRM (un patient peut avoir les deux).
2. **§2 un seul motif ?** si le document autorise plusieurs motifs, passer le panneau en multi est un changement de ~1 ligne (les données JSONB l'acceptent déjà).
3. **Date de l'évaluation** : interprétée comme **contexte de session non persisté** sur la fiche patient (les évaluations portent leur propre date). Si le document la veut sur la fiche, ajouter une colonne additive `assessmentDate` sera nécessaire — décision propriétaire/clinique.
4. **Orthophoniste** : association = compte authentifié créateur (lecture seule). La liste des patients n'expose pas le créateur côté API ; sur édition d'un dossier créé par un autre collègue, le champ affiche l'utilisateur connecté — limitation documentée (aucune donnée backend modifiée).
5. **« Autres informations » (§4)** : fusionné avec « ملاحظات المختص » (colonne `specialistNotes`) plutôt qu'une nouvelle colonne — conforme au plan de réutilisation, à confirmer.
6. **Sélection §2 obligatoire** (comme l'ancien texte obligatoire) ; si le document la rend facultative, retirer la règle est trivial.

---

## 7. Décision requise — commit

Conformément au dilemme déjà signalé : **aucun commit/push n'a été fait** — un commit sur la branche actuelle apparaîtrait dans la PR #30 (roulement, doit rester « revert-only »). Options :
**(a)** commit ici + la PR #30 se retrouverait avec ces commits mêlés au revert ;
**(b)** commit après fusion/approbation de la PR #30 ;
**(c)** nouvelle branche dédiée + nouvelle PR (nécessite votre validation car la session est liée à la branche courante).
Le travail reste enregistré dans l'espace de travail en attendant votre choix.

> **Mise à jour (2026-12-18)** : le propriétaire a tranché ce point de procédure — publication sur une **branche dédiée** (`feature/patient-intake-sections-1-4`) avec une **PR séparée** ciblant `main`, **sans** les commits de rollback de la PR #30 et sans modifier cette dernière. Les deux questions **cliniques** (§6 : motif de consultation mono- vs multi-sélection ; persistance ou non de la date de l'évaluation) **restent ouvertes** et documentées — aucune décision silencieuse.
