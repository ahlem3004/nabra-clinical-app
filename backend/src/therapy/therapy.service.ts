import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { patientAccessWhere } from '../common/access.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { CreateTherapySessionDto } from './dto/therapy.dto.js';

@Injectable()
export class TherapyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(session: SessionPayload, patientId: string) {
    await this.assertPatient(session, patientId);
    return this.prisma.therapySession.findMany({
      where: { clinicId: session.clinicId, patientId },
      orderBy: { sessionDate: 'desc' },
    });
  }

  async create(session: SessionPayload, patientId: string, dto: CreateTherapySessionDto) {
    await this.assertPatient(session, patientId);

    const sessionRow = await this.prisma.therapySession.create({
      data: {
        clinicId: session.clinicId,
        patientId,
        clinicianMembershipId: session.membershipId,
        sessionDate: new Date(dto.sessionDate),
        durationMinutes: dto.durationMinutes ?? null,
        goals: dto.goals,
        exercise: dto.exercise ?? null,
        repetitions: dto.repetitions ?? null,
        notes: dto.notes ?? null,
        followUpDate: dto.followUpDate ? new Date(dto.followUpDate) : null,
        recordingConsent: dto.recordingConsent ?? false,
      },
    });

    await this.audit.recordFor(
      session,
      'THERAPY_SESSION_CREATE',
      'TherapySession',
      sessionRow.id,
      { patientId },
    );
    return sessionRow;
  }

  private async assertPatient(session: SessionPayload, patientId: string) {
    const patient = await this.prisma.patient.findFirst({
      where: patientAccessWhere(session, patientId),
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');
  }
}
