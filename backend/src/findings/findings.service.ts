import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { assessmentAccessWhere, assessmentWriteWhere } from '../common/access.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import {
  CreateObservationDto,
  CreateSignDto,
  UpdateObservationDto,
  UpdateSignDto,
} from './dto/findings.dto.js';

@Injectable()
export class FindingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---- Clinical signs ----

  async listSigns(session: SessionPayload, assessmentId: string) {
    const assessment = await this.assertAssessment(session, assessmentId, false);
    return this.prisma.clinicalSign.findMany({
      where: { clinicId: session.clinicId, assessmentId: assessment.id },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createSign(
    session: SessionPayload,
    assessmentId: string,
    dto: CreateSignDto,
  ) {
    const assessment = await this.assertAssessment(session, assessmentId, true);
    if (dto.taskId) await this.assertTask(assessment.id, dto.taskId);

    const sign = await this.prisma.clinicalSign.create({
      data: {
        clinicId: session.clinicId,
        assessmentId: assessment.id,
        domainCode: dto.domainCode,
        signCode: dto.signCode,
        status: dto.status,
        taskId: dto.taskId ?? null,
        notes: dto.notes ?? null,
      },
    });
    await this.audit.recordFor(
      session,
      'CLINICAL_SIGN_CREATE',
      'ClinicalSign',
      sign.id,
      { domainCode: dto.domainCode, signCode: dto.signCode, status: dto.status },
    );
    return sign;
  }

  async updateSign(
    session: SessionPayload,
    assessmentId: string,
    signId: string,
    dto: UpdateSignDto,
  ) {
    const assessment = await this.assertAssessment(session, assessmentId, true);
    const sign = await this.prisma.clinicalSign.findFirst({
      where: { id: signId, clinicId: session.clinicId, assessmentId: assessment.id },
    });
    if (!sign) throw new NotFoundException('Sign not found');

    const data: Record<string, unknown> = {};
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.notes !== undefined) data.notes = dto.notes;

    const updated = await this.prisma.clinicalSign.update({
      where: { id: sign.id },
      data,
    });
    await this.audit.recordFor(session, 'CLINICAL_SIGN_UPDATE', 'ClinicalSign', updated.id, data);
    return updated;
  }

  async deleteSign(session: SessionPayload, assessmentId: string, signId: string) {
    const assessment = await this.assertAssessment(session, assessmentId, true);
    const sign = await this.prisma.clinicalSign.findFirst({
      where: { id: signId, clinicId: session.clinicId, assessmentId: assessment.id },
    });
    if (!sign) throw new NotFoundException('Sign not found');
    await this.prisma.clinicalSign.delete({ where: { id: sign.id } });
    await this.audit.recordFor(session, 'CLINICAL_SIGN_DELETE', 'ClinicalSign', sign.id);
    return { ok: true };
  }

  // ---- Clinical observations ----

  async listObservations(session: SessionPayload, assessmentId: string) {
    const assessment = await this.assertAssessment(session, assessmentId, false);
    return this.prisma.clinicalObservation.findMany({
      where: { clinicId: session.clinicId, assessmentId: assessment.id },
      orderBy: { observedAt: 'asc' },
    });
  }

  async createObservation(
    session: SessionPayload,
    assessmentId: string,
    dto: CreateObservationDto,
  ) {
    const assessment = await this.assertAssessment(session, assessmentId, true);
    if (dto.taskId) await this.assertTask(assessment.id, dto.taskId);

    const observation = await this.prisma.clinicalObservation.create({
      data: {
        clinicId: session.clinicId,
        assessmentId: assessment.id,
        domainCode: dto.domainCode,
        taskId: dto.taskId ?? null,
        observation: dto.observation,
      },
    });
    await this.audit.recordFor(
      session,
      'CLINICAL_OBSERVATION_CREATE',
      'ClinicalObservation',
      observation.id,
      { domainCode: dto.domainCode },
    );
    return observation;
  }

  async updateObservation(
    session: SessionPayload,
    assessmentId: string,
    observationId: string,
    dto: UpdateObservationDto,
  ) {
    const assessment = await this.assertAssessment(session, assessmentId, true);
    const observation = await this.prisma.clinicalObservation.findFirst({
      where: {
        id: observationId,
        clinicId: session.clinicId,
        assessmentId: assessment.id,
      },
    });
    if (!observation) throw new NotFoundException('Observation not found');

    const updated = await this.prisma.clinicalObservation.update({
      where: { id: observation.id },
      data: { observation: dto.observation },
    });
    await this.audit.recordFor(
      session,
      'CLINICAL_OBSERVATION_UPDATE',
      'ClinicalObservation',
      updated.id,
    );
    return updated;
  }

  async deleteObservation(
    session: SessionPayload,
    assessmentId: string,
    observationId: string,
  ) {
    const assessment = await this.assertAssessment(session, assessmentId, true);
    const observation = await this.prisma.clinicalObservation.findFirst({
      where: {
        id: observationId,
        clinicId: session.clinicId,
        assessmentId: assessment.id,
      },
    });
    if (!observation) throw new NotFoundException('Observation not found');
    await this.prisma.clinicalObservation.delete({ where: { id: observation.id } });
    await this.audit.recordFor(
      session,
      'CLINICAL_OBSERVATION_DELETE',
      'ClinicalObservation',
      observation.id,
    );
    return { ok: true };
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

  private async assertTask(assessmentId: string, taskId: string) {
    const task = await this.prisma.assessmentTask.findFirst({
      where: { id: taskId, domain: { assessmentId } },
      select: { id: true },
    });
    if (!task) throw new NotFoundException('Task not found for assessment');
  }
}
