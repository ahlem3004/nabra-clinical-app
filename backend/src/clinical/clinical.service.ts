import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { assessmentAccessWhere, assessmentWriteWhere } from '../common/access.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { UpdateComparisonDto, UpdateSeverityDto } from './dto/clinical.dto.js';

const PENDING_VALIDATION = 'PENDING_VALIDATION';

@Injectable()
export class ClinicalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getComparison(session: SessionPayload, assessmentId: string) {
    const assessment = await this.assertAssessment(session, assessmentId, false);
    const comparison = await this.prisma.clinicalComparison.findFirst({
      where: { clinicId: session.clinicId, assessmentId: assessment.id },
    });
    if (!comparison) {
      return {
        validationStatus: PENDING_VALIDATION,
        selectedProfile: null,
        evidence: {},
        clinicianNotes: null,
        confirmed: false,
      };
    }
    return comparison;
  }

  async saveComparison(
    session: SessionPayload,
    assessmentId: string,
    dto: UpdateComparisonDto,
  ) {
    const assessment = await this.assertAssessment(session, assessmentId, true);
    const data: Record<string, unknown> = {};
    if (dto.selectedProfile !== undefined)
      data.selectedProfile = dto.selectedProfile;
    if (dto.evidence !== undefined)
      data.evidence = dto.evidence as Prisma.InputJsonValue;
    if (dto.clinicianNotes !== undefined)
      data.clinicianNotes = dto.clinicianNotes;
    if (dto.confirmed !== undefined) data.confirmed = dto.confirmed;

    const existing = await this.prisma.clinicalComparison.findFirst({
      where: { clinicId: session.clinicId, assessmentId: assessment.id },
      select: { id: true },
    });

    const comparison = existing
      ? await this.prisma.clinicalComparison.update({
          where: { id: existing.id },
          data: data as Prisma.ClinicalComparisonUpdateInput,
        })
      : await this.prisma.clinicalComparison.create({
          data: {
            clinicId: session.clinicId,
            assessmentId: assessment.id,
            validationStatus: PENDING_VALIDATION,
            ...data,
          } as unknown as Prisma.ClinicalComparisonCreateInput,
        });

    await this.audit.recordFor(
      session,
      'CLINICAL_COMPARISON_SAVE',
      'ClinicalComparison',
      comparison.id,
      { confirmed: dto.confirmed },
    );
    return comparison;
  }

  async getSeverity(session: SessionPayload, assessmentId: string) {
    const assessment = await this.assertAssessment(session, assessmentId, false);
    const severity = await this.prisma.severityAssessment.findFirst({
      where: { clinicId: session.clinicId, assessmentId: assessment.id },
    });
    return severity ?? null;
  }

  async saveSeverity(
    session: SessionPayload,
    assessmentId: string,
    dto: UpdateSeverityDto,
  ) {
    const assessment = await this.assertAssessment(session, assessmentId, true);
    const data: Record<string, unknown> = {};
    if (dto.scaleCode !== undefined) data.scaleCode = dto.scaleCode;
    if (dto.clinicianNote !== undefined) data.clinicianNote = dto.clinicianNote;
    if (dto.intelligibilityNote !== undefined)
      data.intelligibilityNote = dto.intelligibilityNote;
    if (dto.functionalImpact !== undefined)
      data.functionalImpact = dto.functionalImpact;

    const existing = await this.prisma.severityAssessment.findFirst({
      where: { clinicId: session.clinicId, assessmentId: assessment.id },
      select: { id: true },
    });

    const severity = existing
      ? await this.prisma.severityAssessment.update({
          where: { id: existing.id },
          data: data as Prisma.SeverityAssessmentUpdateInput,
        })
      : await this.prisma.severityAssessment.create({
          data: {
            clinicId: session.clinicId,
            assessmentId: assessment.id,
            ...data,
          } as unknown as Prisma.SeverityAssessmentCreateInput,
        });

    await this.audit.recordFor(
      session,
      'SEVERITY_ASSESSMENT_SAVE',
      'SeverityAssessment',
      severity.id,
      { scaleCode: dto.scaleCode },
    );
    return severity;
  }

  private async assertAssessment(
    session: SessionPayload,
    assessmentId: string,
    write: boolean,
  ) {
    const where = write
      ? assessmentWriteWhere(session, assessmentId)
      : assessmentAccessWhere(session, assessmentId);
    const assessment = await this.prisma.assessment.findFirst({
      where,
      select: { id: true, clinicId: true },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');
    return assessment;
  }
}
