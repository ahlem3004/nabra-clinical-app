import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { assessmentAccessWhere, assessmentWriteWhere } from '../common/access.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { FinalizeReportDto } from './dto/report.dto.js';

/** Shape of the assessment record loaded by createDraft. */
export type ReportAssessment = {
  assessmentDate: Date;
  generalNotes: string | null;
  conclusion: string | null;
  patient: {
    patientCode: string | null;
    firstName: string;
    lastName: string;
    dateOfBirth: Date | null;
    sex: string;
    consultReason: string | null;
    referralReason: string | null;
    knownDiagnosis: string | null;
    knownLesionLocation: string | null;
  };
  domains: {
    domainCode: string;
    status: string;
    notes: string | null;
    tasks: { taskCode: string; title: string; status: string; attemptCount: number }[];
  }[];
  signs: {
    domainCode: string;
    signCode: string;
    status: string;
    notes: string | null;
  }[];
  observations: { domainCode: string; observation: string; observedAt: Date }[];
  comparison: {
    validationStatus: string;
    selectedProfile: string | null;
    clinicianNotes: string | null;
    confirmed: boolean;
  } | null;
  severity: {
    scaleCode: string | null;
    clinicianNote: string | null;
    intelligibilityNote: string | null;
    functionalImpact: string | null;
  } | null;
};

/**
 * Build the immutable report snapshot. Clinical safety contract: this is a
 * support document only — no autonomous diagnosis, severity score, or profile
 * recommendation is produced, and no DSP measurements are fabricated.
 */
export function buildReportSnapshot(assessment: ReportAssessment) {
  const signsByStatus = {
    OBSERVED: [] as unknown[],
    ABSENT_AFTER_ASSESSMENT: [] as unknown[],
    NOT_EVALUATED: [] as unknown[],
    UNKNOWN: [] as unknown[],
  };
  for (const sign of assessment.signs) {
    (signsByStatus[sign.status as keyof typeof signsByStatus] ??
      signsByStatus.UNKNOWN).push(sign);
  }

  return {
    generatedAt: new Date().toISOString(),
    clinicalSafetyNote:
      'Support document only. No autonomous diagnosis, severity score or profile recommendation is produced. All conclusions are clinician-authored.',
    patient: assessment.patient,
    assessment: {
      date: assessment.assessmentDate,
      generalNotes: assessment.generalNotes,
      conclusion: assessment.conclusion,
    },
    domains: assessment.domains.map((d) => ({
      domainCode: d.domainCode,
      status: d.status,
      notes: d.notes,
      tasks: d.tasks.map((t) => ({
        taskCode: t.taskCode,
        title: t.title,
        status: t.status,
        attemptCount: t.attemptCount,
      })),
    })),
    clinicalSigns: {
      observed: signsByStatus.OBSERVED,
      absentAfterAssessment: signsByStatus.ABSENT_AFTER_ASSESSMENT,
      notEvaluated: signsByStatus.NOT_EVALUATED,
      unknown: signsByStatus.UNKNOWN,
    },
    observations: assessment.observations,
    profileComparison: assessment.comparison
      ? {
          validationStatus: assessment.comparison.validationStatus,
          selectedProfile: assessment.comparison.selectedProfile,
          clinicianNotes: assessment.comparison.clinicianNotes,
          confirmed: assessment.comparison.confirmed,
        }
      : null,
    severity: assessment.severity,
    dsp: {
      available: false,
      caveat:
        'No DSP measurements are stored. A standard microphone cannot measure airflow or nasalance without a validated measurement system.',
    },
  };
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async createDraft(session: SessionPayload, assessmentId: string) {
    const assessment = await this.prisma.assessment.findFirst({
      where: assessmentWriteWhere(session, assessmentId),
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            dateOfBirth: true,
            sex: true,
            consultReason: true,
            referralReason: true,
            knownDiagnosis: true,
            knownLesionLocation: true,
          },
        },
        domains: {
          include: { tasks: true },
        },
        signs: true,
        observations: true,
        comparison: true,
        severity: true,
      },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');

    const snapshot = this.buildSnapshot(assessment);
    const version = await this.nextVersion(assessment.id);

    const report = await this.prisma.clinicalReport.create({
      data: {
        clinicId: session.clinicId,
        assessmentId: assessment.id,
        version,
        status: 'DRAFT',
        snapshot: snapshot as Prisma.InputJsonValue,
      },
    });

    await this.audit.recordFor(
      session,
      'REPORT_DRAFT_CREATE',
      'ClinicalReport',
      report.id,
      { version },
    );
    return report;
  }

  async getReport(session: SessionPayload, reportId: string) {
    const report = await this.prisma.clinicalReport.findFirst({
      where: { id: reportId, clinicId: session.clinicId },
    });
    if (!report) throw new NotFoundException('Report not found');
    await this.assertReportAccess(session, report);
    return report;
  }

  async finalize(
    session: SessionPayload,
    reportId: string,
    dto: FinalizeReportDto,
  ) {
    if (!dto.confirmed) {
      throw new BadRequestException('Report confirmation is required');
    }
    if (!dto.conclusion?.trim()) {
      throw new BadRequestException('A clinician conclusion is required');
    }
    if (
      session.role !== 'ORTHOPHONIST' &&
      session.role !== 'OWNER' &&
      session.role !== 'ADMIN'
    ) {
      throw new ForbiddenException('Only a clinician may finalize a report');
    }

    const report = await this.prisma.clinicalReport.findFirst({
      where: { id: reportId, clinicId: session.clinicId },
    });
    if (!report) throw new NotFoundException('Report not found');
    await this.assertReportAccess(session, report);
    if (report.status === 'FINALIZED') {
      throw new BadRequestException('Report is already finalized');
    }

    const updated = await this.prisma.clinicalReport.update({
      where: { id: report.id },
      data: {
        status: 'FINALIZED',
        finalizedAt: new Date(),
        finalizedByMembershipId: session.membershipId,
        conclusion: dto.conclusion,
        recommendations: dto.recommendations ?? null,
      },
    });

    await this.audit.recordFor(
      session,
      'REPORT_FINALIZE',
      'ClinicalReport',
      updated.id,
      { version: updated.version },
    );
    return updated;
  }

  private buildSnapshot(assessment: ReportAssessment) {
    return buildReportSnapshot(assessment);
  }

  private async nextVersion(assessmentId: string): Promise<number> {
    const aggregate = await this.prisma.clinicalReport.aggregate({
      where: { assessmentId },
      _max: { version: true },
    });
    return (aggregate._max.version ?? 0) + 1;
  }

  private async assertReportAccess(
    session: SessionPayload,
    report: { assessmentId: string },
  ) {
    const assessment = await this.prisma.assessment.findFirst({
      where: assessmentAccessWhere(session, report.assessmentId),
      select: { id: true },
    });
    if (!assessment) throw new NotFoundException('Report not found');
  }
}
