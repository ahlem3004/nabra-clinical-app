# G5 — Report "Create draft & finalize" UI/Interaction Proposal (DESIGN ONLY — awaiting review and separate approval)

Status: **IMPLEMENTED (approved with strict scope; this document remains the spec of record).** Implementation: `src/web/state/reportFinalize.ts` (state machine, 13 unit specs in `reportFinalize.spec.ts`) + `ReportFinalizeSection` in `src/web/screens/ResultsScreens.tsx` (API mode only). No schema change, no API change, no new dependencies — every condition of the approval is honored (distinct draft, explicit confirmation, gated conclusion, preserved draft id/version, finalize-only retries, duplicate guards, success only after backend confirmation, demo mode untouched). The §7 orphan-draft-after-reload limitation remains documented and open. G2 (signs/observations UI) remains out of scope (risk R15).

## 1. Why an explicit action (re-stated)

Auto-wiring draft+finalize into the existing `setReportReviewed`/`setReportConfirmed` boolean setters was rejected during Phase 3 because it creates fake-success semantics: the backend calls can fail while the UI shows a checked box. G5 therefore becomes one **explicit, clinician-initiated action** with honest loading/error/success states. The existing review/confirmation booleans keep their current meaning (in-session review tracking) and are untouched.

## 2. Backend contracts used (all pre-existing — verified against code)

| Endpoint | Contract | Notes |
|---|---|---|
| `POST /api/assessments/:assessmentId/reports/draft` | no body → `ClinicalReport` (status `DRAFT`, immutable `snapshot` built server-side, `version = max+1`, `@@unique([assessmentId, version])`) | Audits `REPORT_DRAFT_CREATE`. No list-by-assessment endpoint exists (see §7 limitation). |
| `POST /api/reports/:reportId/finalize` | `FinalizeReportDto { conclusion: string (required, trimmed non-empty, ≤8000), recommendations?: string (≤8000), confirmed: boolean (must be true) }` | Server rejects: empty/missing conclusion, `confirmed=false` (`400 'Report confirmation is required'`), non-clinician roles (`403`; only ORTHOPHONIST / OWNER / ADMIN), already-FINALIZED (`400 'Report is already finalized'`). Sets `status=FINALIZED`, `finalizedAt`, `finalizedByMembershipId`, persists conclusion/recommendations. Audits `REPORT_FINALIZE`. |
| `GET /api/reports/:reportId` | full report row (clinic-scoped) | Used to re-display a draft after a failed finalize. |

There is no un-finalize path and no report-delete path; finalization is irreversible — which is why the confirmation step (§6) is mandatory and explicit.

## 3. Entry point and trigger

A new section at the bottom of `ClinicalReportScreen` (ResultsScreens.tsx):

- Primary button: **«إنشاء مسودة واعتماد التقرير»** ("Create draft & finalize report").
- The action is **only** triggerable by this button — never by navigation, never automatically on data save, never on the review checkboxes.
- API mode only. In demo mode the section is not rendered (demo stays exactly as today — standing requirement).
- Role note: the backend restricts finalization to ORTHOPHONIST/OWNER/ADMIN; the UI renders the section for those roles and surfaces the backend 403 verbatim if a role change happened mid-session.

## 4. Conclusion sourcing and required validation

- The conclusion input is **pre-filled from the persisted clinician severity note** (`severityForms[assessmentId].scaleNote` — the field already mapped to the backend severity record; the local-only `notes` field is only a fallback for display and is explicitly labeled as session-only if used).
- **Blocked when empty:** the button and the confirm step are disabled while the trimmed conclusion is empty, with an inline hint: «أضف أولاً خلاصة المختص (ملاحظة تقييم الشدة) قبل إنشاء التقرير.» The backend's `IsNotEmpty` validation remains the authoritative gate; a backend 400 for the conclusion is surfaced verbatim in the error state — the UI never claims success when the server rejected the write.
- `recommendations` is an optional secondary field, same validation display rules.
- No clinical content is generated, scored, or interpreted by the UI — the snapshot is built server-side (existing `buildReportSnapshot` clinical-safety contract: support document only).

## 5. Sequence and state machine (single async chain)

```
idle
  └─(press button)→ confirmStep          [inline confirmation panel, §6]
       └─(confirm)→ creatingDraft        [loading; POST .../reports/draft]
            ├─ failure → draftFailed     [honest error + «إعادة المحاولة»; NOTHING persisted, no success shown]
            └─ success(reportId, version)
                 └─→ finalizing         [loading; POST /api/reports/:reportId/finalize]
                      ├─ failure → draftExistsFinalizeFailed   [§7]
                      └─ success → finalized           [success state with version + timestamp]
```

States and their exact UI:

| State | UI | Honest-copy rule |
|---|---|---|
| `idle` | Button enabled per §4 gating | — |
| `confirmStep` | Inline panel: snapshot summary line, conclusion/recommendations fields (editable), confirmation checkbox | — |
| `creatingDraft` | Button + panel disabled, spinner label «جارٍ إنشاء المسودة…» | — |
| `draftFailed` | Error notice with the backend message («تعذر إنشاء المسودة: <رسالة الخادم>»), retry returns to `confirmStep`; **no draft exists, nothing claimed saved** | Never shows success |
| `finalizing` | Disabled controls, label «جارٍ اعتماد التقرير…» | — |
| `draftExistsFinalizeFailed` | Distinct banner: «تم إنشاء المسودة (الإصدار N) بنجاح لكن فشل الاعتماد: <رسالة الخادم>» + **«إعادة محاولة الاعتماد»** button + «عرض المسودة» (GET report) | The draft is REAL and said to be real |
| `finalized` | Success notice: «تم اعتماد التقرير — الإصدار N بتاريخ <date>» + read-only summary; the create action is replaced by a disabled note «التقرير معتمد نهائياً» | Success only after the server returned the finalized row |

## 6. Explicit user confirmation before finalization (mandatory step)

- The inline confirmation panel is the confirmation: it displays the conclusion text, the recommendations text, and a required checkbox **«أقرّ بأن هذه الخلاصة من إعدادي وأن التقرير سيُعتمد نهائياً دون إمكانية التراجع»** ("I affirm this conclusion is mine and the report will be finalized irreversibly").
- The confirm button inside the panel is disabled until the checkbox is true; the checkbox value is what is sent as `FinalizeReportDto.confirmed` — one source of truth, no UI-only re-interpretation.
- Because finalization is irreversible server-side, there is no "undo" affordance anywhere in the flow; the panel copy says so explicitly before anything is sent.

## 7. Behavior when draft creation succeeds but finalization fails

- The draft is a real server row: the UI stores `reportId` + `version` in component state and switches to `draftExistsFinalizeFailed`.
- **Retry calls finalize ONLY** (`POST /api/reports/:reportId/finalize`) — it never creates a second draft, so versions cannot multiply from retries.
- The banner states the draft exists, its version, and the exact backend rejection reason (empty conclusion → the conclusion field is re-focused and marked; `confirmed=false` cannot occur — the checkbox is forced true to reach the call; 403/409-family messages are shown verbatim).
- If the user navigates away and returns **within the same session**, component state persists the draftId and the banner; the user can also re-fetch via `GET /api/reports/:reportId`.
- **Stated limitation (honest):** after a full page reload the UI cannot discover an orphaned DRAFT from the previous session, because the backend has no list-reports-by-assessment endpoint. In that case the user may create a NEW draft (version N+1 — harmless by design, `@@unique([assessmentId, version])`), but the orphan stays DRAFT forever. Closing this gap requires a small backend read endpoint (e.g. `GET /api/assessments/:assessmentId/reports`) — explicitly **out of scope without its own approval**; it is listed as the first follow-up below.

## 8. Duplicate-submission prevention

- A single in-flight ref guards the whole chain: while a draft/finalize request is in flight, every control in the section is disabled and the button handler returns early (no second HTTP call can be triggered by double-click or by rapid re-entry).
- State transitions are driven exclusively by promise resolution/rejection of that one chain — no timer-based or checkbox-derived triggers.
- After `finalized`, the action is permanently disabled for the session (server also rejects re-finalization with `400 'Report is already finalized'`, surfaced verbatim if ever reached).
- After a successful draft, the stored `reportId` routes any retry to finalize-only (§7) — draft creation can never run twice per confirmed attempt.

## 9. Explicitly out of scope (follow-ups requiring their own approval)

1. `GET /api/assessments/:assessmentId/reports` (list-by-assessment) to close the reload-orphan gap — backend read endpoint, new route.
2. Any un-finalize / amendment flow (product decision; currently irreversible by design).
3. G2 signs/observations clinical UI (risk R15, unchanged).

## 10. Testing plan (at implementation time, no new dependencies)

- Store-level (node vitest): a report-action controller mirroring the §5 state machine — success path, draft-failure, draft-OK/finalize-failure (retry calls finalize only), in-flight guard, conclusion-gating; reuses the existing web test config; no DOM tests (R13 unchanged).
- The backend contracts are already covered by the existing suites (draft/finalize/audit); the UI layer adds no backend change, so no backend tests change.
- Reload persistence of clinical forms remains excluded from "fully verified" until the real isolated API/database E2E round (standing R16 caveat).
