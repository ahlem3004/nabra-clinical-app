/**
 * Phase 2 — RecordDecisionDto validation-pipe behavior.
 *
 * These tests mirror the global ValidationPipe exactly (plainToInstance +
 * validate, the same decorators the HTTP layer runs). They exist because the
 * service-level e2e bypasses the pipe: an earlier version had the ValidateIf
 * predicates INVERTED, so POST /decision with kind=ENGINE_CONFIRMED returned
 * 400 over HTTP while every service-level test stayed green. Pipe behavior
 * must therefore be asserted directly, at DTO level.
 */
import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RecordDecisionDto } from './dto/classification.dto.js';

async function validateBody(body: Record<string, unknown>) {
  const dto = plainToInstance(RecordDecisionDto, body, { exposeDefaultValues: true });
  return validate(dto, { whitelist: true });
}

describe('RecordDecisionDto (HTTP validation pipe parity)', () => {
  it('ENGINE_CONFIRMED without subtypes/justification validates (confirming the engine needs nothing else)', async () => {
    const errors = await validateBody({ kind: 'ENGINE_CONFIRMED' });
    expect(errors).toHaveLength(0);
  });

  it('ENGINE_CONFIRMED with an optional justification validates', async () => {
    const errors = await validateBody({
      kind: 'ENGINE_CONFIRMED',
      justification: 'يتوافق مع فحص الفم الحركي.',
    });
    expect(errors).toHaveLength(0);
  });

  it('ALTERNATE requires a non-empty subtypes array of strings', async () => {
    const errors = await validateBody({ kind: 'ALTERNATE' });
    expect(errors.map((e) => e.property)).toContain('subtypes');
  });

  it('ALTERNATE with valid subtypes + justification validates', async () => {
    const errors = await validateBody({
      kind: 'ALTERNATE',
      subtypes: ['flaccid'],
      justification: 'تأكيد بعد الفحص',
    });
    expect(errors).toHaveLength(0);
  });

  it('ALTERNATE with a non-array subtypes field is rejected', async () => {
    const errors = await validateBody({
      kind: 'ALTERNATE',
      subtypes: 'flaccid',
      justification: 'x',
    });
    expect(errors.map((e) => e.property)).toContain('subtypes');
  });

  it('UNDETERMINED without subtypes validates (justification enforced at service level)', async () => {
    const errors = await validateBody({ kind: 'UNDETERMINED' });
    expect(errors).toHaveLength(0);
  });

  it('REJECTED without subtypes validates (justification enforced at service level)', async () => {
    const errors = await validateBody({ kind: 'REJECTED' });
    expect(errors).toHaveLength(0);
  });

  it('an unknown kind is rejected', async () => {
    const errors = await validateBody({ kind: 'NOT_A_KIND' });
    expect(errors.map((e) => e.property)).toContain('kind');
  });
});
