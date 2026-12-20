import 'reflect-metadata';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { ClinicRoleGuard } from '../../common/guards/clinic-role.guard.js';
import { ClassificationController } from './classification.controller.js';
import { ClassificationService } from './classification.service.js';
import type { SessionPayload } from '../../common/decorators/current-user.decorator.js';

function makeSession(overrides: Partial<SessionPayload> = {}): SessionPayload {
  return {
    userId: 'user-1',
    clinicId: 'clinic-1',
    membershipId: 'mem-1',
    role: 'ORTHOPHONIST',
    email: 'ortho@nabra.test',
    ...overrides,
  };
}

describe('ClassificationController role authorization', () => {
  const guard = new ClinicRoleGuard(new Reflector());

  function checkHandler(methodName: 'getState' | 'saveFindings' | 'analyze' | 'recordDecision', role: SessionPayload['role']) {
    const handler = ClassificationController.prototype[methodName];
    const ctx = {
      getHandler: () => handler,
      getClass: () => ClassificationController,
      switchToHttp: () => ({
        getRequest: () => ({ session: makeSession({ role }) }),
      }),
    };
    return guard.canActivate(ctx as never);
  }

  it('allows ASSISTANT to read classification state, but blocks ASSISTANT from all write endpoints', () => {
    expect(checkHandler('getState', 'ASSISTANT')).toBe(true);
    expect(() => checkHandler('saveFindings', 'ASSISTANT')).toThrow(ForbiddenException);
    expect(() => checkHandler('analyze', 'ASSISTANT')).toThrow(ForbiddenException);
    expect(() => checkHandler('recordDecision', 'ASSISTANT')).toThrow(ForbiddenException);
  });

  it('allows ORTHOPHONIST, ADMIN, and OWNER on all classification write endpoints', () => {
    for (const role of ['ORTHOPHONIST', 'ADMIN', 'OWNER'] as const) {
      expect(checkHandler('saveFindings', role)).toBe(true);
      expect(checkHandler('analyze', role)).toBe(true);
      expect(checkHandler('recordDecision', role)).toBe(true);
    }
  });
});

describe('ClassificationService security, isolation & historical preservation', () => {
  it('enforces clinic isolation and assessment ownership on getState and writes', async () => {
    const prisma = {
      assessment: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    const audit = { recordFor: vi.fn() };
    const service = new ClassificationService(prisma as never, audit as never);

    await expect(service.getState(makeSession({ clinicId: 'clinic-other' }), 'asm-1')).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.assessment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'asm-1',
          clinicId: 'clinic-other',
        }),
      }),
    );
  });

  it('preserves historical CONFIRMED DysarthriaClassification and blocks overwrites', async () => {
    const historicalRow = {
      id: 'cls-1',
      clinicId: 'clinic-1',
      assessmentId: 'asm-hist',
      findings: { signs: [{ domainCode: 'articulation', signCode: 'art-distorted-vowels', status: 'OBSERVED', notes: null }] },
      engineSuggestion: { primary: { kind: 'SPECIFIC', type: 'ataxic' }, algorithmVersion: 'nabra-classification-1.0.0' },
      engineAlgorithmVersion: 'nabra-classification-1.0.0',
      clinicianDecision: { kind: 'SPECIFIC', subtypes: ['ataxic'], justification: 'Confirmed historically' },
      decisionStatus: 'CONFIRMED' as const,
      confirmedByMembershipId: 'mem-1',
      confirmedAt: new Date('2026-12-07T09:16:44.999Z'),
      createdAt: new Date('2026-12-07T09:00:00.000Z'),
      updatedAt: new Date('2026-12-07T09:16:44.999Z'),
    };
    const prisma = {
      assessment: { findFirst: vi.fn().mockResolvedValue({ id: 'asm-hist', clinicId: 'clinic-1' }) },
      $queryRaw: vi.fn().mockResolvedValue([historicalRow]),
    };
    const audit = { recordFor: vi.fn() };
    const service = new ClassificationService(prisma as never, audit as never);

    const state = await service.getState(makeSession(), 'asm-hist');
    expect(state.decisionStatus).toBe('CONFIRMED');
    expect(state.clinicianDecision).toEqual(historicalRow.clinicianDecision);

    await expect(
      service.saveFindings(makeSession(), 'asm-hist', { signs: [] }),
    ).rejects.toThrow(BadRequestException);
    await expect(service.analyze(makeSession(), 'asm-hist')).rejects.toThrow(BadRequestException);
    await expect(
      service.recordDecision(makeSession(), 'asm-hist', {
        kind: 'ALTERNATE',
        subtypes: ['D01'],
        justification: 'attempt override',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects unknown sign codes or category mismatches in saveFindings', async () => {
    const prisma = {
      assessment: { findFirst: vi.fn().mockResolvedValue({ id: 'asm-1', clinicId: 'clinic-1' }) },
      $queryRaw: vi.fn().mockResolvedValue([]),
      signeClinique: {
        findMany: vi.fn().mockResolvedValue([{ signId: 'RESP001', categorie: 'RESP' }]),
      },
    };
    const audit = { recordFor: vi.fn() };
    const service = new ClassificationService(prisma as never, audit as never);

    await expect(
      service.saveFindings(makeSession(), 'asm-1', {
        signs: [{ domainCode: 'PHO', signCode: 'RESP001', status: 'OBSERVED' }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('validates recordDecision subtypes against DB D01-D07 and rejects legacy/unknown types', async () => {
    const prisma = {
      assessment: { findFirst: vi.fn().mockResolvedValue({ id: 'asm-1', clinicId: 'clinic-1' }) },
      $queryRaw: vi.fn().mockResolvedValue([]),
      typeDysarthrie: {
        findMany: vi.fn().mockResolvedValue([
          { typeId: 'D01' },
          { typeId: 'D02' },
          { typeId: 'D03' },
          { typeId: 'D04' },
          { typeId: 'D05' },
          { typeId: 'D06' },
          { typeId: 'D07' },
        ]),
      },
    };
    const audit = { recordFor: vi.fn() };
    const service = new ClassificationService(prisma as never, audit as never);

    await expect(
      service.recordDecision(makeSession(), 'asm-1', {
        kind: 'ALTERNATE',
        subtypes: ['undetermined'],
        justification: 'invalid 8th type',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
