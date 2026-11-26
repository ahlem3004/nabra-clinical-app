import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { assessmentAccessWhere, assessmentWriteWhere } from '../common/access.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { SaveQuestionnaireResponseDto } from './dto/assessment.dto.js';

@Injectable()
export class QuestionnaireService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Returns saved responses for the assessment. Adaptive branching is driven
   * by the assessment template definition, which is PENDING CLINICAL
   * VALIDATION (CV-01/CV-02) and not yet generated in this environment, so the
   * next-question computation is performed client-side. This endpoint always
   * preserves UNKNOWN / NOT_EVALUATED exactly as stored.
   */
  async next(session: SessionPayload, assessmentId: string) {
    const assessment = await this.prisma.assessment.findFirst({
      where: assessmentAccessWhere(session, assessmentId),
      select: { id: true },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');

    const savedResponses = await this.prisma.questionnaireResponse.findMany({
      where: { clinicId: session.clinicId, assessmentId: assessment.id },
      orderBy: { answeredAt: 'asc' },
    });

    return {
      question: null,
      savedResponses,
      isComplete: false,
    };
  }

  async saveResponse(
    session: SessionPayload,
    assessmentId: string,
    dto: SaveQuestionnaireResponseDto,
  ) {
    const assessment = await this.prisma.assessment.findFirst({
      where: assessmentWriteWhere(session, assessmentId),
      select: { id: true },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');

    // Upsert so re-answering a question updates it; UNKNOWN/NOT_EVALUATED are
    // never coerced to a normal answer.
    const saved = await this.prisma.questionnaireResponse.upsert({
      where: {
        assessmentId_questionId: {
          assessmentId: assessment.id,
          questionId: dto.questionId,
        },
      },
      create: {
        clinicId: session.clinicId,
        assessmentId: assessment.id,
        questionId: dto.questionId,
        answerValue: dto.answerValue ?? null,
        responseState: dto.responseState,
      },
      update: {
        answerValue: dto.answerValue ?? null,
        responseState: dto.responseState,
        answeredAt: new Date(),
      },
    });

    await this.audit.recordFor(
      session,
      'QUESTIONNAIRE_RESPONSE_SAVE',
      'QuestionnaireResponse',
      saved.id,
      { questionId: dto.questionId, responseState: dto.responseState },
    );

    return { saved, nextQuestion: null };
  }

  async listResponses(session: SessionPayload, assessmentId: string) {
    const assessment = await this.prisma.assessment.findFirst({
      where: assessmentAccessWhere(session, assessmentId),
      select: { id: true },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');
    return this.prisma.questionnaireResponse.findMany({
      where: { clinicId: session.clinicId, assessmentId: assessment.id },
      orderBy: { answeredAt: 'asc' },
    });
  }
}
