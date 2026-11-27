# NABRA — Open Questions & Clinical Validation Register

**Document Status:** Unresolved Decisions Register (Do Not Guess or Implement Without Confirmation)  
**Sources of Truth:** *NABRA Clinical Assessment Specification — Version 1.0* (§14), Attached UML Diagram, `backend/prisma/schema.prisma`.

---

## 1. Clinical Points Pending Validation (Spec §14 — **Pending Clinical Validation**)

| ID | Topic | Status | Impact | Who Should Confirm |
|---|---|---|---|---|
| **CV-01** | Precise protocols for each assessment task | **Pending Clinical Validation** | Defines `AssessmentTemplateVersion.definition` & `AssessmentTask` | Clinical Lead / Orthophonistes |
| **CV-02** | Exact patient instructions per task | **Pending Clinical Validation** | Defines `AssessmentTask.instructions` shown in UI & reports | Clinical Lead / Orthophonistes |
| **CV-03** | Standard number of attempts per task | **Pending Clinical Validation** | Defines validation bounds on `AssessmentTask.attemptCount` | Clinical Lead / Orthophonistes |
| **CV-04** | Standardized audio recording conditions (mic distance, environment, noise floor) | **Pending Clinical Validation** | Defines `DspResult.resultMetadata` quality checks & caveats | Clinical Lead + DSP Specialist |
| **CV-05** | Clinical rating scales per domain | **Pending Clinical Validation** | Defines structured options in `AssessmentTask.measurements` | Clinical Lead / Orthophonistes |
| **CV-06** | Normative reference values (by age/sex/language) | **Pending Clinical Validation** | Determines whether reference ranges can be displayed alongside `DspMeasurement` | Clinical Lead + Research Team |
| **CV-07** | Validated method for determining overall dysarthria severity | **Pending Clinical Validation** | Blocks automated scoring in `SeverityAssessment` | Clinical Lead / Orthophonistes |
| **CV-08** | Clinical criteria and weighting for rule-based profile comparison (7 types) | **Pending Clinical Validation** | Blocks automated rule engine in `ClinicalComparison` | Clinical Lead / Orthophonistes |
| **CV-09** | Precise criteria for `Undetermined` (and `Mixed`) profile classification | **Pending Clinical Validation** | Defines fallback rules in `ClinicalComparison` | Clinical Lead / Orthophonistes |
| **CV-10** | Verification of handwritten clinical characteristics for Flaccid dysarthria (Spec §2.1) | **Pending Clinical Validation** | Confirms `ClinicalSign` catalog for Flaccid profile | Clinical Lead / Spec Author |

---

## 2. Technical & Product Open Decisions (**Pending Confirmation**)

| ID | Decision Needed | Options / Context | Impact | Who Should Confirm |
|---|---|---|---|---|
| **TD-01** | Authentication transport | HTTP-only opaque session cookie (`UserSession` in DB) vs. Bearer JWT + refresh tokens | Determines `AuthController`, `UserSession` table, and frontend `apiClient` credentials handling | Tech Lead / Security Owner |
| **TD-02** | `OWNER` / `ADMIN` access to unassigned patients | Require explicit `PatientAssignment` for all roles vs. clinic-wide read access for `OWNER`/`ADMIN` | Directly affects Prisma `where` clauses in `PatientsService` and `AssessmentsService` | Product Owner + Privacy/Compliance |
| **TD-03** | Audio retention after `AUDIO_RECORDING` consent withdrawal | Immediate hard-delete from object storage + cancel `DspJob` vs. soft-delete with legal retention period | Determines `AudioRecording.deletedAt` workflow & S3 lifecycle policy | Privacy/Compliance + Product Owner |
| **TD-04** | DSP worker runtime & production hosting | Python worker (Praat/Parselmouth + Librosa) + Redis/BullMQ vs. Node worker; cloud host for NestJS, PG, S3 | Determines `deployment.mmd`, `DspJob` queue implementation, and infra provisioning | Tech Lead / DevOps |
| **TD-05** | `AssessmentTemplate` scope | Global system templates shared across clinics vs. clinic-customizable templates | Determines whether `AssessmentTemplate` needs a nullable `clinicId` FK | Product Owner + Clinical Lead |
| **TD-06** | Multi-clinic switching in UI | Single active clinic per login vs. header clinic switcher for users with multiple `ClinicMembership`s | Determines `GET /api/auth/me` payload and `WorkspaceShell` header controls | Product Owner |
| **TD-07** | Finalized report export format | Browser print (`window.print()`) for Phase 1 vs. server-side signed PDF generation | Determines `ReportsService` dependencies and `ClinicalReport` download endpoints | Product Owner |

---

## 3. Contradictions & Gaps Discovered During Inspection

1. **`BootstrapState` (`schema.prisma`) vs. Attached UML**: `BootstrapState` exists in PostgreSQL migration `20261125183815_add_bootstrap_state` but is absent from the attached UML diagram. **Recommendation:** Keep `BootstrapState` in the ERD and Domain Model as **Implemented & Verified**.
2. **`AssessmentSection` (Attached UML) vs. Spec §4–§5 (`AssessmentDomain` + `AssessmentTask`)**: Attached UML groups answers into `AssessmentSection` without `AssessmentTask`. Spec §5 explicitly requires per-task cards with 5 statuses (`NOT_STARTED`, `IN_PROGRESS`, `COMPLETED`, `NOT_PERFORMED`, `IMPOSSIBLE`), `attemptCount`, and measurements. **Recommendation:** Model `AssessmentDomain` (8 domains) → `AssessmentTask` in future migrations.
3. **`Patient` Clinical Fields**: `schema.prisma` only has `firstName`, `lastName`, `dateOfBirth`, `status`, whereas Spec §3 and `src/types/clinical.ts` require `patientCode`, `sex`, `consultReason`, `medicalHistory`, `neurologicalHistory`, `knownDiagnosis`, `knownLesionLocation`, `knownCause`, and `specialistNotes`.
4. **Vercel SPA Routing vs. Expo**: Fixed in `vercel.json` for Vite SPA, while original Expo files (`app/`, `src/screens/`) remain preserved in the repo.
