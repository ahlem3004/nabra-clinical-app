# NABRA — Frontend Architecture Plan

**Document Status:** Architecture & Migration Reference (Design Review Only)  
**Sources of Truth:** `app/`, `src/screens/`, `src/components/`, `src/state/DemoClinicalStore.tsx`, `src/web/`, `public/manifest.json`, `vite.config.ts`.

---

## 1. Current Frontend Implementations & Data-Store Status

The repository currently contains **two** client-side frontend implementations, both operating on **in-memory demo data** with **zero backend API calls**:

### 1.1 Original React Native / Expo Router App (**Implemented & Preserved**)
- **Entry & Routing:** `app/_layout.tsx` (Expo Router `Stack`, font loading, `DemoClinicalStoreProvider`), `app/*.tsx` routes.
- **Screens & Components:** `src/screens/` (`DashboardScreen.tsx`, `PatientScreens.tsx`, `AssessmentScreens.tsx`, `ResultsScreens.tsx`, `OperationalScreens.tsx`) and `src/components/` (`WorkspaceShell.tsx`, `LocaleTheme.tsx`, `GlassCard.tsx`, `MetricCard.tsx`, `ClinicalControls.tsx`, `ClinicalStatusBadge.tsx`, `BrandMark.tsx`).
- **Data Store:** `src/state/DemoClinicalStore.tsx` holds `patients`, `assessments`, `observations`, `moduleStatuses`, `questionnaireAnswers`, `professionalNotes`, `reportReview`, `reportConfirmed`, `severityForms`, and `therapySessions` in React state only, plus `AsyncStorage` (`nabra.global-preferences.v1`) for `preferences` (`locale`, `appearance`, `highContrast`, `microphoneConsentRequired`, `exportBackup`, `notifications`). `src/services/demoDashboardData.ts` provides static presentation stats.

### 1.2 Migrated React + Vite + Tailwind CSS Web App (**Implemented & Verified Build**)
- **Entry & Routing:** `index.html`, `src/web/main.tsx`, `src/web/App.tsx` (`BrowserRouter` + React Router v7), `vite.config.ts` (`@tailwindcss/vite`).
- **PWA & UI Enhancements:** `public/manifest.json`, `public/service-worker.js`, `src/web/components/InstallAppButton.tsx` (cross-device install prompt/guide), `src/web/components/ThemeToggleButton.tsx` (dark/light toggle), `src/web/components/Icon.tsx` (`@mdi/react` + `@mdi/js`).
- **Shared Modules Reused:** `src/localization/`, `src/navigation/routes.ts`, `src/types/`, `src/services/demoDashboardData.ts`, `assets/fonts/`.
- **Data Store:** `src/web/state/DemoClinicalStore.tsx` mirrors the React Native store in memory and uses `window.localStorage` (`nabra.global-preferences.v1`) for `preferences`. No `fetch` or backend API client is wired yet.

---

## 2. Routes & Screens to Backend Endpoints Mapping (*Proposed Design — Not Implemented*)

| Route (`src/web/App.tsx` / `app/`) | Screen Component | Data Needed | Proposed Backend Endpoints |
|---|---|---|---|
| `/login`, `/bootstrap` *(Proposed)* | `LoginScreen`, `BootstrapOwnerScreen` | Bootstrap status, session, active clinic | `POST /api/auth/bootstrap-owner`, `POST /api/auth/login`, `GET /api/auth/me` |
| `/` | `DashboardScreen` | Assigned patient count, assessment counts, recent records | `GET /api/patients?limit=5`, `GET /api/assessments?limit=5` |
| `/patients` | `PatientDirectoryScreen` | Filtered list of assigned patients | `GET /api/patients?query=&status=&period=` |
| `/patients/new` | `AddPatientScreen` | Existing patient (if `?patientId=`), consent flags | `POST /api/patients`, `GET /api/patients/:id`, `PATCH /api/patients/:id`, `POST /api/patients/:id/consents` |
| `/patients/:patientId` | `PatientProfileScreen` | Patient dossier, contacts, consents, history | `GET /api/patients/:id`, `GET /api/patients/:id/history`, `GET /api/patients/:id/consents` |
| `/assessments/:assessmentId` | `ClinicalWorkspaceScreen` | Assessment header, 8 domain statuses, task counts | `GET /api/assessments/:id`, `POST /api/assessments` |
| `/assessments/:assessmentId/:moduleId` | `AssessmentModuleScreen` / `ClinicalSignsSummaryScreen` | Domain tasks, attempts, measurements, signs, observations | `PATCH /api/assessments/:id/domains/:code`, `PATCH /api/assessments/:id/tasks/:taskId`, `POST /api/assessments/:id/signs`, `POST /api/assessments/:id/observations` |
| `/assessments/:assessmentId/questionnaire` & `/questionnaire/breathy` | `AdaptiveQuestionnaireScreen`, `BreathinessFollowupScreen` | Next question, branching state, saved answers, coverage | `GET /api/assessments/:id/questionnaire/next`, `PUT /api/assessments/:id/questionnaire/responses` |
| `/assessments/:assessmentId/results` | `ResultsAnalysisScreen` | Consented recordings, DSP jobs/results + caveats, conclusion | `POST /api/assessments/:id/recordings/upload-url`, `POST /api/recordings/:id/confirm`, `GET /api/assessments/:id/dsp-results` |
| `/assessments/:assessmentId/comparison` | `ClinicalProfileComparisonScreen` | Rule-based comparison (when validated) + manual evidence | `GET /api/assessments/:id/comparison`, `PUT /api/assessments/:id/comparison` |
| `/assessments/:assessmentId/severity` | `SeverityAssessmentScreen` | Validated scale options & severity notes | `PUT /api/assessments/:id/severity` |
| `/reports/:assessmentId` | `ClinicalReportScreen` | Draft/finalized `ClinicalReport` snapshot, print preview | `POST /api/assessments/:id/reports/draft`, `POST /api/reports/:id/finalize` |
| `/therapy` | `TherapyTrackingScreen` | Assigned patients, separate therapy sessions & frequency | `GET /api/patients`, `GET /api/patients/:id/therapy-sessions`, `POST /api/patients/:id/therapy-sessions` |
| `/settings` | `SettingsScreen` | User profile, `UserPreference`, clinic members (`OWNER`/`ADMIN`) | `GET /api/auth/me`, `PATCH /api/users/me/preferences`, `GET /api/clinics/current/members`, `POST /api/auth/logout` |

---

## 3. Proposed Backend Integration Layer (*Not Implemented*)

1. **System Boundaries:**
   - **Frontend Navigation & UI:** React Router SPA (`src/web/`) / Expo Router (`app/`).
   - **Backend API:** NestJS 12 REST API (`/api/*`), enforcing auth, clinic scoping, `PatientAssignment`, and `Consent` checks.
   - **Database:** PostgreSQL 17 via Prisma 7 (`backend/prisma/schema.prisma`).
   - **External Services:** S3-compatible object storage (pre-signed audio PUT/GET) and asynchronous DSP worker queue.
2. **`AuthContext` & `apiClient`:** Future `fetch` wrapper with `credentials: 'include'`, `401` redirect to `/login`, and `403` error surfacing via `InlineNotice` without altering existing UI layouts or clinical safety rules.
