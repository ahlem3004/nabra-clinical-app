import { describe, expect, it, vi } from 'vitest';
import {
  REPORT_FINALIZE_VALIDATION,
  ReportFinalizeController,
  type ReportFinalizeApi,
  type ReportFinalizeSnapshot,
} from './reportFinalize';

/**
 * G5 state-machine + retry behavior tests (node environment, NO DOM runner —
 * R13 unchanged). These pin the exact contracts of the G5 approval:
 * validation gating before submission, draft creation as a DISTINCT
 * operation, draft-preserved/finalize-only retries, duplicate-submission
 * prevention, and success states emitted only after the backend confirms.
 */

function makeHarness(
  overrides: Partial<Record<'createDraft' | 'finalize', ReturnType<typeof vi.fn>>> = {},
) {
  const calls: ReportFinalizeSnapshot[] = [];
  const api = {
    createDraft:
      overrides.createDraft ??
      vi.fn(async (_assessmentId: string) => ({ id: 'report-1', version: 1 })),
    finalize:
      overrides.finalize ??
      vi.fn(async (_reportId: string, _payload: unknown) => ({ finalizedAt: '2026-11-27T10:00:00.000Z' })),
  } as unknown as ReportFinalizeApi & Record<string, ReturnType<typeof vi.fn>>;
  const controller = new ReportFinalizeController(api, 'asm-1', (s) => calls.push({ ...s }));
  return { controller, api, calls };
}

const VALID = { conclusion: '  خلاصة المختص  ', recommendations: ' توصية ', confirmed: true };

describe('G5 validation gating (before ANY network call)', () => {
  it('blocks an empty conclusion with the validation message and zero API calls', () => {
    const h = makeHarness();
    h.controller.begin();
    h.controller.submit({ conclusion: '   ', confirmed: true });
    expect(h.controller.current.state).toBe('confirmStep');
    expect(h.controller.current.validationError).toBe(REPORT_FINALIZE_VALIDATION.conclusionRequired);
    expect(h.api.createDraft).not.toHaveBeenCalled();
    expect(h.api.finalize).not.toHaveBeenCalled();
  });

  it('blocks a missing confirmation with the validation message and zero API calls', () => {
    const h = makeHarness();
    h.controller.begin();
    h.controller.submit({ conclusion: 'خلاصة', confirmed: false });
    expect(h.controller.current.validationError).toBe(REPORT_FINALIZE_VALIDATION.confirmationRequired);
    expect(h.api.createDraft).not.toHaveBeenCalled();
    expect(h.api.finalize).not.toHaveBeenCalled();
  });

  it('begin/cancel transition idle → confirmStep → idle', () => {
    const h = makeHarness();
    h.controller.begin();
    expect(h.controller.current.state).toBe('confirmStep');
    h.controller.cancel();
    expect(h.controller.current.state).toBe('idle');
  });

  it('begin is refused while in-flight and outside idle/draftFailed', () => {
    const h = makeHarness();
    h.controller.begin();
    h.controller.begin(); // already confirmStep — no toggle back
    expect(h.controller.current.state).toBe('confirmStep');
  });
});

describe('G5 happy path (draft is a DISTINCT operation)', () => {
  it('runs confirmStep → creatingDraft → finalizing → finalized with the exact finalize payload', async () => {
    const h = makeHarness();
    h.controller.begin();
    h.controller.submit(VALID);
    await vi.waitFor(() => expect(h.controller.current.state).toBe('finalized'));

    expect(h.api.createDraft).toHaveBeenCalledTimes(1);
    expect(h.api.createDraft).toHaveBeenCalledWith('asm-1');
    expect(h.api.finalize).toHaveBeenCalledTimes(1);
    expect(h.api.finalize).toHaveBeenCalledWith('report-1', {
      conclusion: 'خلاصة المختص', // trimmed
      recommendations: 'توصية', // trimmed
      confirmed: true, // the checkbox IS the DTO flag
    });
    // Success timestamp comes from the backend response, never generated.
    expect(h.controller.current.finalizedAt).toBe('2026-11-27T10:00:00.000Z');
    // The state sequence proves "never success before backend confirms".
    expect(h.calls.map((s) => s.state)).toEqual([
      'confirmStep',
      'creatingDraft',
      'finalizing',
      'finalized',
    ]);
  });

  it('omits recommendations when empty (payload shape exactness)', async () => {
    const h = makeHarness();
    h.controller.begin();
    h.controller.submit({ conclusion: 'خلاصة', recommendations: '   ', confirmed: true });
    await vi.waitFor(() => expect(h.controller.current.state).toBe('finalized'));
    expect(h.api.finalize).toHaveBeenCalledWith('report-1', { conclusion: 'خلاصة', confirmed: true });
    const payload = (h.api.finalize as ReturnType<typeof vi.fn>).mock.calls[0][1] as Record<string, unknown>;
    expect('recommendations' in payload).toBe(false);
  });
});

describe('G5 draft failure (nothing persisted, honest error)', () => {
  it('surfaces draftFailed with the backend message, no draft id, and finalize never called', async () => {
    const h = makeHarness({
      createDraft: vi.fn(async () => {
        throw new Error('Assessment not found');
      }),
      finalize: vi.fn(),
    });
    h.controller.begin();
    h.controller.submit(VALID);
    await vi.waitFor(() => expect(h.controller.current.state).toBe('draftFailed'));
    expect(h.controller.current.reportId).toBeNull();
    expect(h.controller.current.version).toBeNull();
    expect(h.controller.current.errorMessage).toBe('Assessment not found');
    expect(h.api.finalize).not.toHaveBeenCalled();
  });

  it('a new attempt after a failed draft MAY create a fresh draft (nothing existed)', async () => {
    let fail = true;
    const h = makeHarness({
      createDraft: vi.fn(async () => {
        if (fail) {
          fail = false;
          throw new Error('boom');
        }
        return { id: 'report-2', version: 1 };
      }),
    });
    h.controller.begin();
    h.controller.submit(VALID);
    await vi.waitFor(() => expect(h.controller.current.state).toBe('draftFailed'));
    h.controller.begin(); // retry entry point
    expect(h.controller.current.state).toBe('confirmStep');
    h.controller.submit(VALID);
    await vi.waitFor(() => expect(h.controller.current.state).toBe('finalized'));
    expect(h.api.createDraft).toHaveBeenCalledTimes(2);
    expect(h.controller.current.reportId).toBe('report-2');
  });
});

describe('G5 draft-OK / finalize-failed (preserve the REAL draft, finalize-only retry)', () => {
  async function harnessWithFailedFinalize() {
    let failFinalize = true;
    const h = makeHarness({
      createDraft: vi.fn(async () => ({ id: 'report-9', version: 3 })),
      finalize: vi.fn(async () => {
        if (failFinalize) {
          failFinalize = false;
          throw new Error('Report confirmation is required');
        }
        return { finalizedAt: '2026-11-27T11:00:00.000Z' };
      }),
    });
    h.controller.begin();
    h.controller.submit(VALID);
    await vi.waitFor(() => expect(h.controller.current.state).toBe('draftExistsFinalizeFailed'));
    return h;
  }

  it('preserves the real draft id + version and shows the backend message', async () => {
    const h = await harnessWithFailedFinalize();
    expect(h.controller.current.reportId).toBe('report-9');
    expect(h.controller.current.version).toBe(3);
    expect(h.controller.current.errorMessage).toBe('Report confirmation is required');
    // Draft creation happened EXACTLY once; finalize failed once.
    expect(h.api.createDraft).toHaveBeenCalledTimes(1);
    expect(h.api.finalize).toHaveBeenCalledTimes(1);
  });

  it('retry calls finalize ONLY with the SAME report id — never a second draft', async () => {
    const h = await harnessWithFailedFinalize();
    h.controller.submit(VALID);
    await vi.waitFor(() => expect(h.controller.current.state).toBe('finalized'));
    expect(h.api.createDraft).toHaveBeenCalledTimes(1); // never re-created
    expect(h.api.finalize).toHaveBeenCalledTimes(2);
    expect((h.api.finalize as ReturnType<typeof vi.fn>).mock.calls[1][0]).toBe('report-9');
  });

  it('a repeated failed retry keeps preserving the draft for further retries', async () => {
    let failures = 2;
    const h = makeHarness({
      createDraft: vi.fn(async () => ({ id: 'report-10', version: 1 })),
      finalize: vi.fn(async () => {
        if (failures > 0) {
          failures -= 1;
          throw new Error('still failing');
        }
        return { finalizedAt: '2026-11-27T12:00:00.000Z' };
      }),
    });
    h.controller.begin();
    h.controller.submit(VALID);
    await vi.waitFor(() => expect(h.controller.current.state).toBe('draftExistsFinalizeFailed'));
    h.controller.submit(VALID); // retry 1
    await vi.waitFor(() => expect(h.controller.current.state).toBe('draftExistsFinalizeFailed'));
    h.controller.submit(VALID); // retry 2
    await vi.waitFor(() => expect(h.controller.current.state).toBe('finalized'));
    expect(h.api.createDraft).toHaveBeenCalledTimes(1);
    expect(h.api.finalize).toHaveBeenCalledTimes(3);
  });
});

describe('G5 duplicate-submission prevention', () => {
  it('ignores a second submit while the chain is in flight (single createDraft)', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const h = makeHarness({
      createDraft: vi.fn(async () => {
        await gate;
        return { id: 'report-1', version: 1 };
      }),
    });
    h.controller.begin();
    h.controller.submit(VALID);
    h.controller.submit(VALID); // double-click while in flight — must be ignored
    h.controller.begin(); // also ignored while in flight
    release();
    await vi.waitFor(() => expect(h.controller.current.state).toBe('finalized'));
    expect(h.api.createDraft).toHaveBeenCalledTimes(1);
    expect(h.calls.filter((s) => s.state === 'creatingDraft')).toHaveLength(1);
  });

  it('finalize-only retry is also in-flight-guarded (one extra finalize call max)', async () => {
    let failures = 1;
    let release2!: () => void;
    const gate2 = new Promise<void>((resolve) => {
      release2 = resolve;
    });
    const h = makeHarness({
      createDraft: vi.fn(async () => ({ id: 'report-5', version: 2 })),
      finalize: vi.fn(async () => {
        if (failures > 0) {
          failures -= 1;
          throw new Error('fail'); // first attempt fails immediately
        }
        await gate2; // the RETRY hangs — window for the duplicate submit
        return { finalizedAt: '2026-11-27T13:00:00.000Z' };
      }),
    });
    h.controller.begin();
    h.controller.submit(VALID);
    await vi.waitFor(() => expect(h.controller.current.state).toBe('draftExistsFinalizeFailed'));
    h.controller.submit(VALID); // retry — hangs on the gate ('finalizing')
    h.controller.submit(VALID); // ignored: retry still in flight
    release2();
    await vi.waitFor(() => expect(h.controller.current.state).toBe('finalized'));
    expect(h.api.finalize).toHaveBeenCalledTimes(2);
    expect(h.api.createDraft).toHaveBeenCalledTimes(1);
  });

  it('submit after finalized is a no-op (terminal state)', async () => {
    const h = makeHarness();
    h.controller.begin();
    h.controller.submit(VALID);
    await vi.waitFor(() => expect(h.controller.current.state).toBe('finalized'));
    h.controller.submit(VALID);
    h.controller.begin();
    expect(h.api.createDraft).toHaveBeenCalledTimes(1);
    expect(h.api.finalize).toHaveBeenCalledTimes(1);
    expect(h.controller.current.state).toBe('finalized');
  });
});
