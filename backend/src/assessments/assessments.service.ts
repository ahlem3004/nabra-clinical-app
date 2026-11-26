import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import {
  assessmentAccessWhere,
  assessmentWriteWhere,
  assignedPatientsWhere,
  isClinicwideRole,
} from '../common/access.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { DOMAIN_DEFS } from './domains.js';
import {
  CompleteAssessmentDto,
  CreateAssessmentDto,
  UpdateDomainDto,
  UpdateTaskDto,
} from './dto/assessment.dto.js';

@Injectable()
export class AssessmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(session: SessionPayload, patientId?: string, status?: string) {
    const where: Prisma.AssessmentWhereInput = {
      clinicId: session.clinicId,
      patient: assignedPatientsWhere(session),
    };
    if (patientId) where.patientId = patientId;
    if (status)
      where.status = status as 'DRAFT' | 'IN_PROGRESS' | 'COMPLETED' | 'ARCHIVED';

    const items = await this.prisma.assessment.findMany({
      where,
      orderBy: { assessmentDate: 'desc' },
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            status: true,
          },
        },
        _count: { select: { domains: true, reports: true } },
      },
    });

    const stats = {
      total: items.length,
      DRAFT: items.filter((a) => a.status === 'DRAFT').length,
      IN_PROGRESS: items.filter((a) => a.status === 'IN_PROGRESS').length,
      COMPLETED: items.filter((a) => a.status === 'COMPLETED').length,
      ARCHIVED: items.filter((a) => a.status === 'ARCHIVED').length,
    };
    return { items, stats };
  }

  async create(session: SessionPayload, dto: CreateAssessmentDto) {
    // Enforce patient access (clinic isolation + assignment).
    const patient = await this.prisma.patient.findFirst({
      where: {
        id: dto.patientId,
        clinicId: session.clinicId,
        ...(isClinicwideRole(session.role)
          ? {}
          : {
              assignments: {
                some: {
                  assigneeMembershipId: session.membershipId,
                  status: 'ACTIVE',
                },
              },
            }),
      },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found or not assigned');

    const assessment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.assessment.create({
        data: {
          clinicId: session.clinicId,
          patientId: patient.id,
          clinicianMembershipId: session.membershipId,
          status: 'IN_PROGRESS',
          ...(dto.templateVersionId
            ? { templateVersionId: dto.templateVersionId }
            : {}),
        },
      });

      for (const domain of DOMAIN_DEFS) {
        const domainRow = await tx.assessmentDomain.create({
          data: {
            clinicId: session.clinicId,
            assessmentId: created.id,
            domainCode: domain.code,
            status: 'DRAFT',
          },
        });
        // Structural default task. Instructions/protocols are PENDING
        // CLINICAL VALIDATION (CV-01/CV-02) and are intentionally not invented.
        await tx.assessmentTask.create({
          data: {
            clinicId: session.clinicId,
            domainId: domainRow.id,
            taskCode: `${domain.code}-task-1`,
            title: domain.title,
            instructions: null,
            status: 'NOT_STARTED',
            attemptCount: 0,
            measurements: {},
          },
        });
      }

      return created;
    });

    await this.audit.recordFor(
      session,
      'ASSESSMENT_CREATE',
      'Assessment',
      assessment.id,
      { patientId: patient.id },
    );

    return this.get(session, assessment.id);
  }

  async get(session: SessionPayload, assessmentId: string) {
    const assessment = await this.prisma.assessment.findFirst({
      where: assessmentAccessWhere(session, assessmentId),
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            dateOfBirth: true,
            status: true,
          },
        },
        domains: {
          orderBy: { domainCode: 'asc' },
          include: {
            tasks: { orderBy: { taskCode: 'asc' } },
          },
        },
        questionnaireResponses: true,
        signs: true,
        observations: true,
        comparison: true,
        severity: true,
        reports: { orderBy: { version: 'desc' } },
      },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');
    return assessment;
  }

  async updateDomain(
    session: SessionPayload,
    assessmentId: string,
    domainCode: string,
    dto: UpdateDomainDto,
  ) {
    const assessment = await this.assertAssessment(
      session,
      assessmentId,
      assessmentWriteWhere,
    );
    const domain = await this.prisma.assessmentDomain.findFirst({
      where: { assessmentId: assessment.id, domainCode },
    });
    if (!domain) throw new NotFoundException('Domain not found');

    const data: Prisma.AssessmentDomainUpdateInput = {};
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.notes !== undefined) data.notes = dto.notes;

    const updated = await this.prisma.assessmentDomain.update({
      where: { id: domain.id },
      data,
    });
    await this.audit.recordFor(
      session,
      'ASSESSMENT_DOMAIN_UPDATE',
      'AssessmentDomain',
      updated.id,
      { domainCode, status: dto.status },
    );
    return updated;
  }

  async updateTask(
    session: SessionPayload,
    assessmentId: string,
    taskId: string,
    dto: UpdateTaskDto,
  ) {
    const assessment = await this.assertAssessment(
      session,
      assessmentId,
      assessmentWriteWhere,
    );
    const task = await this.prisma.assessmentTask.findFirst({
      where: {
        id: taskId,
        domain: { assessmentId: assessment.id },
      },
    });
    if (!task) throw new NotFoundException('Task not found');

    const data: Prisma.AssessmentTaskUpdateInput = { status: dto.status };
    if (dto.notes !== undefined) data.notes = dto.notes;
    if (dto.measurements !== undefined)
      data.measurements = dto.measurements as Prisma.InputJsonValue;
    if (dto.status === 'COMPLETED' && !task.performedAt) {
      data.performedAt = new Date();
    }

    const updated = await this.prisma.assessmentTask.update({
      where: { id: task.id },
      data,
    });
    await this.audit.recordFor(
      session,
      'ASSESSMENT_TASK_UPDATE',
      'AssessmentTask',
      updated.id,
      { status: dto.status },
    );
    return updated;
  }

  async complete(
    session: SessionPayload,
    assessmentId: string,
    dto: CompleteAssessmentDto,
  ) {
    const assessment = await this.assertAssessment(
      session,
      assessmentId,
      assessmentWriteWhere,
    );
    const updated = await this.prisma.assessment.update({
      where: { id: assessment.id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        ...(dto.conclusion !== undefined ? { conclusion: dto.conclusion } : {}),
      },
    });
    await this.audit.recordFor(
      session,
      'ASSESSMENT_COMPLETE',
      'Assessment',
      updated.id,
    );
    return updated;
  }

  private async assertAssessment(
    session: SessionPayload,
    assessmentId: string,
    whereFn: (s: SessionPayload, id: string) => Prisma.AssessmentWhereInput,
  ) {
    const assessment = await this.prisma.assessment.findFirst({
      where: whereFn(session, assessmentId),
      select: { id: true, clinicId: true },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');
    return assessment;
  }
}
