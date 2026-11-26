import { describe, expect, it, vi } from 'vitest';
import { QuestionnaireService } from './questionnaire.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

function mockPrisma() {
  const questionnaireResponse = {
    findMany: vi.fn(),
    upsert: vi.fn(),
  };
  const assessment = {
    findFirst: vi.fn(),
  };
  const prisma = { assessment, questionnaireResponse } as unknown as PrismaService;
  return { prisma, assessment, questionnaireResponse };
}

const session = {
  userId: 'user-1',
  membershipId: 'membership-1',
  clinicId: 'clinic-1',
  role: 'ORTHOPHONIST',
  sessionId: 'session-1',
};

const audit = { recordFor: vi.fn().mockResolvedValue(undefined) };

describe('QuestionnaireService', () => {
  it('returns saved responses and a null next question (branching client-side)', async () => {
    const { prisma, assessment, questionnaireResponse } = mockPrisma();
    const service = new QuestionnaireService(prisma, audit as never);
    assessment.findFirst.mockResolvedValue({ id: 'assessment-1' });
    questionnaireResponse.findMany.mockResolvedValue([
      { id: 'r1', questionId: 'q1', answerValue: 'yes', responseState: 'ANSWERED' },
    ]);

    const result = await service.next(session, 'assessment-1');

    expect(result.question).toBeNull();
    expect(result.isComplete).toBe(false);
    expect(result.savedResponses).toHaveLength(1);
    const calledWhere = assessment.findFirst.mock.calls[0][0].where;
    expect(calledWhere.id).toBe('assessment-1');
    expect(calledWhere.clinicId).toBe('clinic-1');
  });

  it('preserves UNKNOWN responseState verbatim on save (no coercion)', async () => {
    const { prisma, assessment, questionnaireResponse } = mockPrisma();
    const service = new QuestionnaireService(prisma, audit as never);
    assessment.findFirst.mockResolvedValue({ id: 'assessment-1' });
    questionnaireResponse.upsert.mockResolvedValue({
      id: 'r2',
      questionId: 'q2',
      responseState: 'UNKNOWN',
      answerValue: null,
    });

    const result = await service.saveResponse(
      session,
      'assessment-1',
      { questionId: 'q2', responseState: 'UNKNOWN' } as never,
    );

    const upsertArg = questionnaireResponse.upsert.mock.calls[0][0];
    expect(upsertArg.create.responseState).toBe('UNKNOWN');
    expect(upsertArg.create.answerValue).toBeNull();
    expect(result.saved.responseState).toBe('UNKNOWN');
  });

  it('preserves NOT_EVALUATED responseState verbatim on save', async () => {
    const { prisma, assessment, questionnaireResponse } = mockPrisma();
    const service = new QuestionnaireService(prisma, audit as never);
    assessment.findFirst.mockResolvedValue({ id: 'assessment-1' });
    questionnaireResponse.upsert.mockResolvedValue({
      id: 'r3',
      questionId: 'q3',
      responseState: 'NOT_EVALUATED',
      answerValue: null,
    });

    await service.saveResponse(
      session,
      'assessment-1',
      { questionId: 'q3', responseState: 'NOT_EVALUATED' } as never,
    );

    const upsertArg = questionnaireResponse.upsert.mock.calls[0][0];
    expect(upsertArg.create.responseState).toBe('NOT_EVALUATED');
  });
});
