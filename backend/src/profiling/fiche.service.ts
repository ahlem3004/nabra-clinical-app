import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { patientAccessWhere } from '../common/access.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { FICHES_STAGES, ficheItemIds, ficheStageByNo } from './fiche-content.js';
import type { SaveStageDto, CreateFicheDto } from './dto/fiche.dto.js';

export interface FicheRow {
  id: string;
  clinicId: string;
  patientId: string;
  clinicianMembershipId: string;
  statut: string;
  dateEvaluation: Date;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const MAX_RESPONSES_JSON_BYTES = 65_536;

/**
 * The ORIGINAL 12-stage orthophonie fiche (Cahier des charges V2.0 / the
 * 18-page form). Independent from the existing 8-domain assessment module —
 * both protocols coexist; nothing existing is modified or replaced.
 *
 * Persistence per spec Phase 11: every fiche belongs to exactly one patient
 * (clinic-scoped, assignment-enforced), each stage saves independently and
 * can be resumed, completion is explicit and is NOT treated as clinical
 * validation. Stage responses are stored as validated JSON documents whose
 * keys are constrained to the stage's original item ids.
 */
@Injectable()
export class FicheService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  getContent() {
    return {
      stages: FICHES_STAGES,
      note:
        'Contenu original de la fiche (12 étapes, ordre original). Les listes issues des pages du PDF non fournies (consonnes p.10, voyelles, syllabes p.11, non-mots p.12–14, séquences SMR p.15, images de la parole spontanée) restent en attente du document source — rien n’est inventé.',
    };
  }

  private async assertFiche(session: SessionPayload, ficheId: string): Promise<FicheRow> {
    const rows = await this.prisma.$queryRaw<FicheRow[]>`
      SELECT * FROM "FicheEvaluation" WHERE "id" = ${ficheId}::uuid AND "clinicId" = ${session.clinicId}::uuid LIMIT 1`;
    const fiche = rows[0];
    if (!fiche) throw new NotFoundException('Fiche evaluation not found');
    const patient = await this.prisma.patient.findFirst({
      where: patientAccessWhere(session, fiche.patientId),
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Fiche evaluation not found');
    return fiche;
  }

  async create(session: SessionPayload, dto: CreateFicheDto) {
    const patient = await this.prisma.patient.findFirst({
      where: patientAccessWhere(session, dto.patientId),
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');
    const inserted = await this.prisma.$queryRaw<FicheRow[]>`
      INSERT INTO "FicheEvaluation" ("id", "clinicId", "patientId", "clinicianMembershipId", "statut", "dateEvaluation")
      VALUES (${randomUUID()}, ${session.clinicId}::uuid, ${dto.patientId}::uuid, ${session.membershipId}::uuid, 'BROUILLON', ${new Date()}::timestamptz)
      RETURNING *`;
    await this.audit.recordFor(session, 'FICHE_CREATE', 'FicheEvaluation', inserted[0].id, {
      patientId: dto.patientId,
    });
    return inserted[0];
  }

  async list(session: SessionPayload, patientId: string) {
    const patient = await this.prisma.patient.findFirst({
      where: patientAccessWhere(session, patientId),
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');
    return this.prisma.$queryRaw<FicheRow[]>`
      SELECT "id", "clinicId", "patientId", "clinicianMembershipId", "statut", "dateEvaluation", "completedAt", "updatedAt"
      FROM "FicheEvaluation"
      WHERE "clinicId" = ${session.clinicId}::uuid AND "patientId" = ${patientId}::uuid
      ORDER BY "dateEvaluation" DESC`;
  }

  async get(session: SessionPayload, ficheId: string) {
    const fiche = await this.assertFiche(session, ficheId);
    const stages = await this.prisma.$queryRaw<{
      stageNo: number;
      stageKey: string;
      responses: unknown;
      completed: boolean;
      updatedAt: Date;
    }[]>`
      SELECT "stageNo", "stageKey", "responses", "completed", "updatedAt"
      FROM "FicheStageReponse"
      WHERE "ficheId" = ${ficheId}::uuid AND "clinicId" = ${session.clinicId}::uuid
      ORDER BY "stageNo" ASC`;
    return { ...fiche, stages };
  }

  /** Saves (or re-saves) one stage. Structural validation only: the stage
   *  must exist, response keys must be ORIGINAL item ids of that stage, and
   *  the payload size is bounded. Response VALUES are stored verbatim — the
   *  clinician's words are never rewritten. */
  async saveStage(session: SessionPayload, ficheId: string, stageNo: number, dto: SaveStageDto) {
    const fiche = await this.assertFiche(session, ficheId);
    const stage = ficheStageByNo(stageNo);
    if (!stage) throw new NotFoundException(`Unknown stage: ${stageNo}`);
    if (fiche.statut !== 'BROUILLON') {
      throw new BadRequestException('La fiche est terminée ; démarrez une nouvelle fiche pour modifier les réponses.');
    }
    const responses = dto.responses ?? {};
    if (typeof responses !== 'object' || Array.isArray(responses)) {
      throw new BadRequestException('responses must be a JSON object');
    }
    const allowed = ficheItemIds(stageNo);
    for (const key of Object.keys(responses)) {
      if (!allowed.has(key)) {
        throw new BadRequestException(`Unknown item "${key}" for stage ${stageNo}`);
      }
    }
    const serialized = JSON.stringify(responses);
    if (serialized.length > MAX_RESPONSES_JSON_BYTES) {
      throw new BadRequestException('Stage responses too large');
    }
    if (dto.completed !== undefined && typeof dto.completed !== 'boolean') {
      throw new BadRequestException('completed must be a boolean');
    }
    const saved = await this.prisma.$queryRaw<{ stageNo: number; completed: boolean; updatedAt: Date }[]>`
      INSERT INTO "FicheStageReponse" ("id", "clinicId", "ficheId", "stageNo", "stageKey", "responses", "completed")
      VALUES (${randomUUID()}, ${session.clinicId}::uuid, ${ficheId}::uuid, ${stageNo}, ${stage.key}, ${serialized}::jsonb, ${dto.completed ?? false})
      ON CONFLICT ("ficheId", "stageNo")
      DO UPDATE SET "responses" = EXCLUDED."responses", "completed" = EXCLUDED."completed", "updatedAt" = now()
      RETURNING "stageNo", "completed", "updatedAt"`;
    await this.audit.recordFor(session, 'FICHE_STAGE_SAVE', 'FicheStageReponse', `${ficheId}:${stageNo}`, {
      patientId: fiche.patientId,
      stageNo,
      completed: dto.completed ?? false,
    });
    return { ficheId, ...saved[0] };
  }

  /** Explicit completion — never treated as clinical validation; the fiche
   *  stays editable-free afterwards (start a new fiche to re-assess). */
  async complete(session: SessionPayload, ficheId: string) {
    const fiche = await this.assertFiche(session, ficheId);
    if (fiche.statut !== 'BROUILLON') {
      return { ...fiche, alreadyCompleted: true };
    }
    const updated = await this.prisma.$queryRaw<FicheRow[]>`
      UPDATE "FicheEvaluation" SET "statut" = 'TERMINEE', "completedAt" = ${new Date()}::timestamptz, "updatedAt" = now()
      WHERE "id" = ${ficheId}::uuid
      RETURNING *`;
    await this.audit.recordFor(session, 'FICHE_COMPLETE', 'FicheEvaluation', ficheId, {
      patientId: fiche.patientId,
    });
    return updated[0];
  }
}
