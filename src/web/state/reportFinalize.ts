/**
 * G5 (approved implementation): explicit "Create draft & finalize" report
 * action — framework-agnostic state machine per
 * docs/g5-report-finalize-proposal.md. Uses EXISTING backend endpoints only:
 *
 *   POST /api/assessments/:assessmentId/reports/draft   (distinct draft creation)
 *   POST /api/reports/:reportId/finalize                (FinalizeReportDto)
 *
 * Safety contracts implemented here (conditions of the G5 approval):
 *  - the required conclusion is validated BEFORE any submission;
 *  - finalization requires the explicit confirmation flag (the UI checkbox is
 *    the `confirmed` DTO field — no UI-only reinterpretation);
 *  - draft creation is a DISTINCT operation that runs before finalization;
 *  - if the draft succeeded but finalization failed, the REAL draft id and
 *    version are preserved and a retry calls finalize ONLY — another draft is
 *    never created while a draft exists;
 *  - duplicate submissions are impossible (single in-flight guard + terminal
 *    finalized state);
 *  - a success state is emitted ONLY after the backend confirms success.
 */

export type ReportFinalizeState =
  | 'idle'
  | 'confirmStep'
  | 'creatingDraft'
  | 'draftFailed'
  | 'finalizing'
  | 'draftExistsFinalizeFailed'
  | /** DRAFT rehydrated from a previous session via GET /reports/:id — finalize-only. */ 'draftRecovered'
  | 'finalized';

export interface ReportFinalizeSnapshot {
  state: ReportFinalizeState;
  /** Server-issued draft id — set as soon as the backend confirms the draft
   *  exists; NEVER cleared while it exists (finalize-only retries). */
  reportId: string | null;
  /** Server-issued version of the preserved draft. */
  version: number | null;
  /** Verbatim backend rejection message for the current failure state. */
  errorMessage: string | null;
  /** Pre-submission validation failure (conclusion/confirmation gating). */
  validationError: string | null;
  /** Backend-provided finalizedAt after a successful finalize (honest
   *  timestamp — never generated client-side). */
  finalizedAt: string | null;
}

export interface ReportFinalizePayload {
  conclusion: string;
  recommendations?: string;
  confirmed: boolean;
}

export interface ReportFinalizeApi {
  createDraft(assessmentId: string): Promise<{ id: string; version: number }>;
  finalize(reportId: string, payload: ReportFinalizePayload): Promise<unknown>;
}

export const REPORT_FINALIZE_VALIDATION = {
  conclusionRequired: 'أضف خلاصة المختص قبل إنشاء التقرير؛ الخلاصة إلزامية ولا يمكن الاعتماد بدونها.',
  confirmationRequired: 'يجب الإقرار بتأكيد الاعتماد النهائي (اختيار مربع التأكيد) قبل المتابعة.',
} as const;

const GENERIC_FAILURE = 'Request failed';

function messageOf(err: unknown): string {
  if (err && typeof err === 'object') {
    const anyErr = err as { message?: unknown };
    if (typeof anyErr.message === 'string' && anyErr.message) return anyErr.message;
  }
  return GENERIC_FAILURE;
}

export class ReportFinalizeController {
  private snapshot: ReportFinalizeSnapshot = {
    state: 'idle',
    reportId: null,
    version: null,
    errorMessage: null,
    validationError: null,
    finalizedAt: null,
  };
  private inFlight = false;

  constructor(
    private readonly api: ReportFinalizeApi,
    private readonly assessmentId: string,
    private readonly notify: (snapshot: ReportFinalizeSnapshot) => void,
  ) {}

  /** Current snapshot (the notify callback is the reactive channel; this is
   *  for tests and synchronous reads). */
  get current(): ReportFinalizeSnapshot {
    return this.snapshot;
  }

  /** Opens the inline confirmation panel (from idle or after a failed draft —
   *  nothing was persisted in the failed-draft case, so a new attempt may
   *  create a fresh draft). */
  begin(): void {
    if (this.inFlight) return;
    if (this.snapshot.state !== 'idle' && this.snapshot.state !== 'draftFailed') return;
    this.emit({
      ...this.snapshot,
      state: 'confirmStep',
      errorMessage: null,
      validationError: null,
    });
  }

  /** Closes the confirmation panel without submitting. */
  cancel(): void {
    if (this.inFlight) return;
    if (this.snapshot.state !== 'confirmStep') return;
    this.emit({
      ...this.snapshot,
      state: 'idle',
      errorMessage: null,
      validationError: null,
    });
  }

  /**
   * Report-draft recovery (R-mission, Phase 3 task E): rehydrates the
   * controller from a REAL backend report fetched via the existing
   * GET /api/reports/:reportId endpoint. Accepts only:
   *  - a DRAFT → `draftRecovered` (finalize-only submit path; a new draft is
   *    never created for a rehydrated one), or
   *  - an already FINALIZED report → `finalized` (backend finalizedAt only).
   * Callers must NOT invent values: id/version/status come verbatim from the
   * backend response; `finalizedAt` is null unless the backend provided one.
   * Rejected from any state other than `idle` (the machine is single-use per
   * confirmed action) and never runs while a submission is in flight.
   */
  rehydrate(report: {
    id: string;
    version: number;
    status: string;
    finalizedAt?: string | null;
  }): void {
    if (this.inFlight) return;
    if (this.snapshot.state !== 'idle') return;
    if (!report.id) return;
    if (report.status === 'DRAFT') {
      this.emit({
        state: 'draftRecovered',
        reportId: report.id,
        version: report.version,
        errorMessage: null,
        validationError: null,
        finalizedAt: null,
      });
      return;
    }
    if (report.status === 'FINALIZED') {
      this.emit({
        state: 'finalized',
        reportId: report.id,
        version: report.version,
        errorMessage: null,
        validationError: null,
        finalizedAt: report.finalizedAt ?? null,
      });
    }
    // Any other backend status: ignore — stay idle (no invented state).
  }

  /**
   * Submits the confirmed values. Two modes:
   *  - from `confirmStep` (no draft yet): draft creation THEN finalization;
   *  - from `draftExistsFinalizeFailed`: finalize ONLY on the preserved draft.
   * Validation gates run before ANY network call.
   */
  submit(payload: ReportFinalizePayload): void {
    if (this.inFlight || this.snapshot.state === 'finalized') return;

    // Required-conclusion validation BEFORE submission (backend validation
    // remains authoritative and is surfaced verbatim on failure).
    if (!payload.conclusion.trim()) {
      this.emit({ ...this.snapshot, validationError: REPORT_FINALIZE_VALIDATION.conclusionRequired });
      return;
    }
    if (payload.confirmed !== true) {
      this.emit({ ...this.snapshot, validationError: REPORT_FINALIZE_VALIDATION.confirmationRequired });
      return;
    }

    const clean: ReportFinalizePayload = {
      conclusion: payload.conclusion.trim(),
      confirmed: true, // the explicit confirmation IS the DTO flag
    };
    if (payload.recommendations !== undefined && payload.recommendations.trim() !== '') {
      clean.recommendations = payload.recommendations.trim();
    }

    // A real draft exists (draft OK / finalize failed earlier, or recovered
    // from a previous session): retry must NEVER create another draft —
    // finalize only, same report id.
    if (
      (this.snapshot.state === 'draftExistsFinalizeFailed' ||
        this.snapshot.state === 'draftRecovered') &&
      this.snapshot.reportId
    ) {
      void this.finalizeExisting(clean);
      return;
    }
    if (this.snapshot.state !== 'confirmStep') return;
    void this.runFullChain(clean);
  }

  private async runFullChain(payload: ReportFinalizePayload): Promise<void> {
    this.inFlight = true;
    this.emit({
      ...this.snapshot,
      state: 'creatingDraft',
      errorMessage: null,
      validationError: null,
    });

    let created: { id: string; version: number };
    try {
      // DISTINCT operation: the draft is created and confirmed server-side
      // before finalization is attempted.
      created = await this.api.createDraft(this.assessmentId);
    } catch (err) {
      this.inFlight = false;
      // Nothing was persisted: no draft id/version is kept, no success shown.
      this.emit({
        ...this.snapshot,
        state: 'draftFailed',
        reportId: null,
        version: null,
        errorMessage: messageOf(err),
      });
      return;
    }

    // The draft REALLY exists server-side now — preserve id + version for
    // every subsequent step (a failed finalize can never lose them).
    this.snapshot = {
      ...this.snapshot,
      state: 'finalizing',
      reportId: created.id,
      version: created.version,
      errorMessage: null,
    };
    this.emit(this.snapshot);

    try {
      const finalized = await this.api.finalize(created.id, payload);
      this.inFlight = false;
      this.emit({
        ...this.snapshot,
        state: 'finalized',
        errorMessage: null,
        finalizedAt: readFinalizedAt(finalized),
      });
    } catch (err) {
      this.inFlight = false;
      this.emit({
        ...this.snapshot,
        state: 'draftExistsFinalizeFailed',
        errorMessage: messageOf(err),
      });
    }
  }

  private async finalizeExisting(payload: ReportFinalizePayload): Promise<void> {
    const reportId = this.snapshot.reportId;
    if (!reportId) return; // unreachable: guarded at the call site
    this.inFlight = true;
    this.emit({
      ...this.snapshot,
      state: 'finalizing',
      errorMessage: null,
      validationError: null,
    });
    try {
      const finalized = await this.api.finalize(reportId, payload);
      this.inFlight = false;
      this.emit({
        ...this.snapshot,
        state: 'finalized',
        errorMessage: null,
        finalizedAt: readFinalizedAt(finalized),
      });
    } catch (err) {
      this.inFlight = false;
      // Draft id/version stay preserved; retry may call finalize ONLY.
      this.emit({
        ...this.snapshot,
        state: 'draftExistsFinalizeFailed',
        errorMessage: messageOf(err),
      });
    }
  }

  private emit(next: ReportFinalizeSnapshot): void {
    this.snapshot = next;
    this.notify(next);
  }
}

function readFinalizedAt(finalized: unknown): string | null {
  if (finalized && typeof finalized === 'object') {
    const value = (finalized as { finalizedAt?: unknown }).finalizedAt;
    if (typeof value === 'string' && value) return value;
  }
  return null;
}
