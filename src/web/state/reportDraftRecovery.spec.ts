/**
 * Report-draft recovery specs (R-mission, Phase 3 task E): storage helper,
 * controller `rehydrate` (honest states only), and the finalize-only routing
 * from the recovered-draft state. No new dependencies; node environment.
 */
import { describe, expect, it } from 'vitest';
import {
  clearStoredDraft,
  loadStoredDraft,
  storeDraft,
  type StorageLike,
} from './reportDraftRecovery';
import {
  ReportFinalizeController,
  type ReportFinalizeApi,
  type ReportFinalizeSnapshot,
} from './reportFinalize';

/** In-memory Storage fake with the subset the helper needs. */
function fakeStorage(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

describe('reportDraftRecovery storage helper', () => {
  it('stores and reloads a draft ref per assessment', () => {
    const storage = fakeStorage();
    storeDraft(storage, 'ASM-1', { reportId: 'rep-77', version: 3 });
    expect(loadStoredDraft(storage, 'ASM-1')).toMatchObject({
      reportId: 'rep-77',
      version: 3,
    });
  });

  it('keys are per-assessment (no cross-assessment leakage)', () => {
    const storage = fakeStorage();
    storeDraft(storage, 'ASM-1', { reportId: 'rep-1', version: 1 });
    expect(loadStoredDraft(storage, 'ASM-2')).toBeNull();
  });

  it('clear removes the ref; clearing a missing key is a no-op', () => {
    const storage = fakeStorage();
    storeDraft(storage, 'ASM-1', { reportId: 'rep-1', version: 1 });
    clearStoredDraft(storage, 'ASM-1');
    expect(loadStoredDraft(storage, 'ASM-1')).toBeNull();
    expect(() => clearStoredDraft(storage, 'ASM-X')).not.toThrow();
  });

  it('null storage and malformed payloads never throw and read as null', () => {
    expect(() => storeDraft(null, 'ASM-1', { reportId: 'r', version: 1 })).not.toThrow();
    expect(loadStoredDraft(null, 'ASM-1')).toBeNull();
    const storage = fakeStorage();
    storage.map.set('nabra.reportDraft.BAD', '{not json');
    expect(loadStoredDraft(storage, 'BAD')).toBeNull();
    storage.map.set('nabra.reportDraft.BAD2', JSON.stringify({ version: 1 }));
    expect(loadStoredDraft(storage, 'BAD2')).toBeNull();
  });

  it('rejects invalid refs (empty id / non-finite version) silently', () => {
    const storage = fakeStorage();
    storeDraft(storage, 'ASM-1', { reportId: '', version: 1 });
    expect(loadStoredDraft(storage, 'ASM-1')).toBeNull();
    storeDraft(storage, 'ASM-1', { reportId: 'r', version: Number.NaN });
    expect(loadStoredDraft(storage, 'ASM-1')).toBeNull();
  });
});

/** Harness: api with controllable promises + snapshot recorder. */
function harness() {
  const finalizeCalls: Array<{ reportId: string; payload: unknown }> = [];
  const createDraftCalls: string[] = [];
  const api: ReportFinalizeApi = {
    createDraft: (assessmentId) => {
      createDraftCalls.push(assessmentId);
      return Promise.resolve({ id: 'new-draft', version: 1 });
    },
    finalize: (reportId, payload) => {
      finalizeCalls.push({ reportId, payload });
      return Promise.resolve({ finalizedAt: '2026-11-27T00:00:00.000Z' });
    },
  };
  const snapshots: ReportFinalizeSnapshot[] = [];
  const controller = new ReportFinalizeController(api, 'ASM-REC', (s) => snapshots.push({ ...s }));
  return { controller, snapshots, finalizeCalls, createDraftCalls };
}

describe('ReportFinalizeController.rehydrate (report-draft recovery)', () => {
  it('a backend DRAFT rehydrates to draftRecovered with verbatim id/version', () => {
    const { controller, snapshots } = harness();
    controller.rehydrate({ id: 'rep-42', version: 2, status: 'DRAFT' });
    expect(controller.current.state).toBe('draftRecovered');
    expect(controller.current.reportId).toBe('rep-42');
    expect(controller.current.version).toBe(2);
    expect(controller.current.errorMessage).toBeNull();
    expect(controller.current.finalizedAt).toBeNull();
    expect(snapshots.at(-1)?.state).toBe('draftRecovered');
  });

  it('an already FINALIZED backend report rehydrates to finalized with backend finalizedAt only', () => {
    const { controller } = harness();
    controller.rehydrate({
      id: 'rep-9',
      version: 1,
      status: 'FINALIZED',
      finalizedAt: '2026-11-26T10:00:00.000Z',
    });
    expect(controller.current.state).toBe('finalized');
    expect(controller.current.finalizedAt).toBe('2026-11-26T10:00:00.000Z');
  });

  it('FINALIZED without finalizedAt stays honest (null, never invented)', () => {
    const { controller } = harness();
    controller.rehydrate({ id: 'rep-9', version: 1, status: 'FINALIZED' });
    expect(controller.current.state).toBe('finalized');
    expect(controller.current.finalizedAt).toBeNull();
  });

  it('unknown backend status is ignored (stays idle, no invented state)', () => {
    const { controller } = harness();
    controller.rehydrate({ id: 'rep-9', version: 1, status: 'ARCHIVED' });
    expect(controller.current.state).toBe('idle');
    expect(controller.current.reportId).toBeNull();
  });

  it('rehydrate is refused once the machine has left idle', () => {
    const { controller } = harness();
    controller.begin();
    expect(controller.current.state).toBe('confirmStep');
    controller.rehydrate({ id: 'rep-42', version: 2, status: 'DRAFT' });
    expect(controller.current.state).toBe('confirmStep');
  });

  it('empty id is refused', () => {
    const { controller } = harness();
    controller.rehydrate({ id: '', version: 1, status: 'DRAFT' });
    expect(controller.current.state).toBe('idle');
  });
});

describe('finalize-only routing from draftRecovered', () => {
  it('submit from draftRecovered finalizes the SAME report and never creates a draft', async () => {
    const { controller, snapshots, finalizeCalls, createDraftCalls } = harness();
    controller.rehydrate({ id: 'rep-42', version: 2, status: 'DRAFT' });
    controller.submit({ conclusion: 'خلاصة', confirmed: true });
    await Promise.resolve();
    await Promise.resolve();
    expect(createDraftCalls).toHaveLength(0);
    expect(finalizeCalls).toHaveLength(1);
    expect(finalizeCalls[0]?.reportId).toBe('rep-42');
    expect(finalizeCalls[0]?.payload).toMatchObject({ conclusion: 'خلاصة', confirmed: true });
    await Promise.resolve();
    expect(controller.current.state).toBe('finalized');
    expect(snapshots.at(-1)?.state).toBe('finalized');
  });

  it('validation gates still run BEFORE any network call on the recovered path', async () => {
    const { controller, finalizeCalls } = harness();
    controller.rehydrate({ id: 'rep-42', version: 2, status: 'DRAFT' });
    controller.submit({ conclusion: '   ', confirmed: true });
    expect(finalizeCalls).toHaveLength(0);
    expect(controller.current.validationError).not.toBeNull();
    controller.submit({ conclusion: 'ok', confirmed: false });
    expect(finalizeCalls).toHaveLength(0);
    expect(controller.current.validationError).not.toBeNull();
  });

  it('a failed finalize on the recovered path lands in draftExistsFinalizeFailed with the preserved id', async () => {
    const failing: ReportFinalizeApi = {
      createDraft: () => Promise.resolve({ id: 'x', version: 1 }),
      finalize: () => Promise.reject(new Error('boom')),
    };
    const snapshots: ReportFinalizeSnapshot[] = [];
    const controller = new ReportFinalizeController(failing, 'ASM-REC', (s) =>
      snapshots.push({ ...s }),
    );
    controller.rehydrate({ id: 'rep-42', version: 2, status: 'DRAFT' });
    controller.submit({ conclusion: 'خلاصة', confirmed: true });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(controller.current.state).toBe('draftExistsFinalizeFailed');
    expect(controller.current.reportId).toBe('rep-42');
    expect(controller.current.version).toBe(2);
    expect(controller.current.errorMessage).toBe('boom');
    // And the retry keeps the same id (finalize-only), never a new draft.
    controller.submit({ conclusion: 'خلاصة', confirmed: true });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(controller.current.state).toBe('draftExistsFinalizeFailed');
  });
});
