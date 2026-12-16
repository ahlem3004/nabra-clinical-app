import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { patientAccessWhere } from '../common/access.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import {
  CORRESPONDANCES_SIGNES_TYPES,
  CATEGORIES,
  CATEGORY_LABELS,
  CATEGORY_OBSERVATION_KIND,
  REGLES_PROFILAGE,
  SIGNES_CLINIQUES,
  SOURCES_SCIENTIFIQUES,
  TYPES_DYSARTHRIE,
} from './clinical-dictionary.js';
import {
  profileDysarthria,
  type AmrSmrContext,
  type PatientSignObservation,
  type ProfilingSuggestion,
  type StatutClinique,
} from './profiling-engine.js';
import { extractAmrSmr } from './fiche-content.js';
import type {
  DecideResultDto,
  SigneDecisionDto,
  UpsertPatientSigneDto,
} from './dto/profiling.dto.js';

/** The cahier's four mandatory clinical statuses (never conflated). */
export const STATUTS_CLINIQUES: readonly StatutClinique[] = ['PRESENT', 'ABSENT', 'A_CONFIRMER', 'NON_EVALUATED'];

interface PatientSigneRow {
  id: string;
  clinicId: string;
  patientId: string;
  signId: string;
  statutClinique: StatutClinique;
  localisation: string | null;
  lateralite: string | null;
  temporalite: string | null;
  contexte: string | null;
  sourcesObservation: unknown;
  commentaire: string | null;
  dateObservation: Date;
  valideParMembershipId: string | null;
  valideAt: Date | null;
  updatedAt: Date;
}

export interface ResultatRow {
  id: string;
  clinicId: string;
  patientId: string;
  ficheEvaluationId: string | null;
  typePropose: string | null;
  justification: unknown;
  signesSoutenant: unknown;
  signesContradictoires: unknown;
  donneesManquantes: unknown;
  statutProfil: string;
  typeFinal: string | null;
  commentaire: string | null;
  orthophonisteMembershipId: string;
  engineAlgorithmVersion: string | null;
  dateProfilage: Date;
  decidedAt: Date | null;
  updatedAt: Date;
}

@Injectable()
export class ProfilingService {
  private seedPromise?: Promise<void>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---- Dictionary seeding (idempotent, single source of truth) ----

  /** Seeds the reference dictionary from clinical-dictionary.ts exactly once
   *  per process; INSERT … ON CONFLICT DO NOTHING makes it safe under
   *  concurrency and re-runs. Never updates existing rows (validation
   *  statuses chosen by the clinician are never overwritten). */
  async ensureSeeded(): Promise<void> {
    this.seedPromise ??= this.seedInternal();
    await this.seedPromise;
  }

  private async seedInternal(): Promise<void> {
    for (const s of SOURCES_SCIENTIFIQUES) {
      await this.prisma.$executeRaw`
        INSERT INTO "SourceScientifique" ("id", "key", "citation", "url", "annee")
        VALUES (${randomUUID()}, ${s.key}, ${s.citation}, ${s.url}, ${s.annee})
        ON CONFLICT ("key") DO NOTHING`;
    }
    for (const t of TYPES_DYSARTHRIE) {
      await this.prisma.$executeRaw`
        INSERT INTO "TypeDysarthrie" ("id", "typeId", "nomFr", "nomAr", "descriptionFr", "descriptionAr", "deriveDeCombinaisons", "actif")
        VALUES (${randomUUID()}, ${t.typeId}, ${t.nomFr}, ${t.nomAr}, ${t.descriptionFr}, ${t.descriptionAr}, ${t.deriveDeCombinaisons}, ${t.actif})
        ON CONFLICT ("typeId") DO NOTHING`;
    }
    for (const s of SIGNES_CLINIQUES) {
      await this.prisma.$executeRaw`
        INSERT INTO "SigneClinique" ("id", "signId", "categorie", "nomFr", "nomAr", "definitionFr", "definitionAr", "typeObservation", "referenceId", "statutValidation", "actif")
        VALUES (${randomUUID()}, ${s.signId}, ${s.categorie}, ${s.nomFr}, ${s.nomAr}, ${s.definitionFr}, ${s.definitionAr}, ${s.typeObservation}, ${s.referenceId}, ${s.statutValidation}, ${s.actif})
        ON CONFLICT ("signId") DO NOTHING`;
    }
    for (const c of CORRESPONDANCES_SIGNES_TYPES) {
      await this.prisma.$executeRaw`
        INSERT INTO "CorrespondanceSigneType" ("id", "signId", "typeId", "natureAssociation", "justification", "referenceKey", "statutValidation", "version")
        VALUES (${randomUUID()}, ${c.signId}, ${c.typeId}, ${c.natureAssociation}, ${c.justification}, ${c.referenceKey}, ${c.statutValidation}, ${c.version})
        ON CONFLICT ("signId", "typeId") DO NOTHING`;
    }
    for (const r of REGLES_PROFILAGE) {
      await this.prisma.$executeRaw`
        INSERT INTO "RegleProfilage" ("id", "typeId", "signesRequis", "signesCompatibles", "signesContradictoires", "conditionsCliniques", "referenceKey", "statutValidation", "versionRegle")
        VALUES (${randomUUID()}, ${r.typeId}, ${JSON.stringify(r.signesRequis)}::jsonb, ${JSON.stringify(r.signesCompatibles)}::jsonb, ${JSON.stringify(r.signesContradictoires)}::jsonb, ${JSON.stringify(r.conditionsCliniques)}::jsonb, ${r.referenceKey}, ${r.statutValidation}, ${r.versionRegle})
        ON CONFLICT ("typeId", "versionRegle") DO NOTHING`;
    }
  }

  // ---- Dictionary reads ----

  /** Unified signs list grouped by category. Deliberately does NOT include
   *  the sign→type correspondences: the selection interface must never show
   *  the associated dysarthria types (spec Phase 10 A). */
  async getDictionary(_session: SessionPayload) {
    await this.ensureSeeded();
    const signs = await this.prisma.$queryRaw<{
      signId: string;
      categorie: string;
      nomFr: string;
      nomAr: string | null;
      definitionFr: string | null;
      definitionAr: string | null;
      typeObservation: string;
      statutValidation: string;
      actif: boolean;
    }[]>`
      SELECT "signId", "categorie", "nomFr", "nomAr", "definitionFr", "definitionAr",
             "typeObservation", "statutValidation", "actif"
      FROM "SigneClinique" WHERE "actif" = true ORDER BY "signId"`;
    const types = await this.prisma.$queryRaw<{
      typeId: string;
      nomFr: string;
      nomAr: string;
      descriptionFr: string | null;
      descriptionAr: string | null;
      deriveDeCombinaisons: boolean;
    }[]>`
      SELECT "typeId", "nomFr", "nomAr", "descriptionFr", "descriptionAr", "deriveDeCombinaisons"
      FROM "TypeDysarthrie" WHERE "actif" = true ORDER BY "typeId"`;
    const pendingValidation = signs.filter((s) => s.statutValidation === 'PENDING_VALIDATION').length;
    return {
      categories: CATEGORIES.map((c) => ({ code: c, ...CATEGORY_LABELS[c], typeObservation: CATEGORY_OBSERVATION_KIND[c] })),
      signs,
      types,
      pendingArLabels: signs.filter((s) => s.nomAr === null).length,
      pendingValidation,
      note:
        'Dictionnaire unifié (65 signes, 6 catégories). Les noms arabes et les définitions restent en attente du document source client — aucune définition n’est inventée. Statut de validation géré par l’orthophoniste responsable.',
    };
  }

  /** Correspondences with their validation status (activation workflow data). */
  async getCorrespondences(_session: SessionPayload) {
    await this.ensureSeeded();
    const rows = await this.prisma.$queryRaw<{
      id: string;
      signId: string;
      typeId: string;
      natureAssociation: string;
      justification: string | null;
      referenceKey: string;
      statutValidation: string;
      version: number;
      valideAt: Date | null;
      nomFr: string;
      nomAr: string | null;
      categorie: string;
      typeNomFr: string;
      typeNomAr: string;
    }[]>`
      SELECT c."id", c."signId", c."typeId", c."natureAssociation", c."justification",
             c."referenceKey", c."statutValidation", c."version", c."valideAt",
             s."nomFr", s."nomAr", s."categorie", t."nomFr" AS "typeNomFr", t."nomAr" AS "typeNomAr"
      FROM "CorrespondanceSigneType" c
      JOIN "SigneClinique" s ON s."signId" = c."signId"
      JOIN "TypeDysarthrie" t ON t."typeId" = c."typeId"
      ORDER BY c."typeId", c."signId"`;
    return { correspondences: rows };
  }

  /** Activation workflow: the responsible orthophoniste validates or rejects a
   *  documented correspondence. Only VALIDATED correspondences become usable
   *  by the profiling engine (spec scientific-safety rule). */
  async decideCorrespondence(session: SessionPayload, correspondenceId: string, dto: SigneDecisionDto) {
    await this.ensureSeeded();
    const rows = await this.prisma.$queryRaw<{ id: string; signId: string; typeId: string; statutValidation: string }[]>`
      SELECT "id", "signId", "typeId", "statutValidation" FROM "CorrespondanceSigneType"
      WHERE "id" = ${correspondenceId}::uuid LIMIT 1`;
    const row = rows[0];
    if (!row) throw new NotFoundException('Correspondance not found');
    const next = dto.decision;
    if (row.statutValidation === next) return { id: row.id, statutValidation: next, unchanged: true };
    await this.prisma.$executeRaw`
      UPDATE "CorrespondanceSigneType"
      SET "statutValidation" = ${next}, "valideParMembershipId" = ${session.membershipId}, "valideAt" = ${new Date()}::timestamptz
      WHERE "id" = ${row.id}::uuid`;
    await this.prisma.$executeRaw`
      INSERT INTO "HistoriqueValidation" ("id", "clinicId", "entityType", "entityId", "action", "fromStatut", "toStatut", "actorMembershipId", "actorUserId", "commentaire")
      VALUES (${randomUUID()}, ${session.clinicId}, 'CorrespondanceSigneType', ${row.id}, ${dto.decision === 'VALIDATED' ? 'VALIDATION' : 'REJET'}, ${row.statutValidation}, ${next}, ${session.membershipId}, ${session.userId}, ${dto.commentaire ?? null})`;
    await this.audit.recordFor(session, 'CORRESPONDANCE_DECISION', 'CorrespondanceSigneType', row.id, {
      signId: row.signId,
      typeId: row.typeId,
      decision: dto.decision,
    });
    return { id: row.id, signId: row.signId, typeId: row.typeId, statutValidation: next };
  }

  // ---- Patient sign registry (Patient_Signes) ----

  private async assertPatient(session: SessionPayload, patientId: string) {
    const patient = await this.prisma.patient.findFirst({
      where: patientAccessWhere(session, patientId),
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');
    return patient;
  }

  async listPatientSignes(session: SessionPayload, patientId: string) {
    await this.assertPatient(session, patientId);
    const rows = await this.prisma.$queryRaw<PatientSigneRow[]>`
      SELECT * FROM "PatientSigne" WHERE "clinicId" = ${session.clinicId}::uuid AND "patientId" = ${patientId}::uuid ORDER BY "signId"`;
    return rows.map((r) => ({ ...r, sourcesObservation: this.asStringArray(r.sourcesObservation) }));
  }

  /** Upsert with strict dedup: ONE row per (patient, sign) — the same sign
   *  observed from several stages/observations keeps ONE row whose
   *  sourcesObservation array preserves every source verbatim. Changing the
   *  clinical status clears the orthophoniste validation (re-validation
   *  required) — a modified observation is never silently treated as
   *  validated. */
  async upsertPatientSigne(session: SessionPayload, patientId: string, dto: UpsertPatientSigneDto) {
    await this.assertPatient(session, patientId);
    await this.ensureSeeded();
    const known = await this.prisma.$queryRaw<{ signId: string }[]>`
      SELECT "signId" FROM "SigneClinique" WHERE "signId" = ${dto.signId} AND "actif" = true LIMIT 1`;
    if (!known[0]) throw new NotFoundException(`Unknown sign: ${dto.signId}`);

    const existing = await this.prisma.$queryRaw<PatientSigneRow[]>`
      SELECT * FROM "PatientSigne"
      WHERE "clinicId" = ${session.clinicId}::uuid AND "patientId" = ${patientId}::uuid AND "signId" = ${dto.signId}
      LIMIT 1`;
    const prev = existing[0];
    const prevStatut = prev?.statutClinique ?? null;
    const mergedSources = this.mergeSources(
      this.asStringArray(prev?.sourcesObservation),
      dto.sourcesObservation ?? [],
    );

    let row: PatientSigneRow;
    if (prev) {
      const validationKept = prevStatut === dto.statutClinique && prev.valideAt !== null;
      const updated = await this.prisma.$queryRaw<PatientSigneRow[]>`
        UPDATE "PatientSigne"
        SET "statutClinique" = ${dto.statutClinique},
            "localisation" = ${dto.localisation ?? prev.localisation},
            "lateralite" = ${dto.lateralite ?? prev.lateralite},
            "temporalite" = ${dto.temporalite ?? prev.temporalite},
            "contexte" = ${dto.contexte ?? prev.contexte},
            "sourcesObservation" = ${JSON.stringify(mergedSources)}::jsonb,
            "commentaire" = ${dto.commentaire ?? prev.commentaire},
            "dateObservation" = ${new Date()}::timestamptz,
            "valideParMembershipId" = ${validationKept ? prev.valideParMembershipId : null},
            "valideAt" = ${validationKept ? prev.valideAt : null},
            "updatedAt" = now()
        WHERE "id" = ${prev.id}::uuid
        RETURNING *`;
      row = updated[0];
    } else {
      const inserted = await this.prisma.$queryRaw<PatientSigneRow[]>`
        INSERT INTO "PatientSigne"
          ("id", "clinicId", "patientId", "signId", "statutClinique", "localisation", "lateralite", "temporalite", "contexte", "sourcesObservation", "commentaire", "dateObservation")
        VALUES (${randomUUID()}, ${session.clinicId}::uuid, ${patientId}::uuid, ${dto.signId}, ${dto.statutClinique}, ${dto.localisation ?? null}, ${dto.lateralite ?? null}, ${dto.temporalite ?? null}, ${dto.contexte ?? null}, ${JSON.stringify(mergedSources)}::jsonb, ${dto.commentaire ?? null}, ${new Date()}::timestamptz)
        RETURNING *`;
      row = inserted[0];
    }

    await this.prisma.$executeRaw`
      INSERT INTO "HistoriqueValidation" ("id", "clinicId", "entityType", "entityId", "action", "fromStatut", "toStatut", "actorMembershipId", "actorUserId", "commentaire")
      VALUES (${randomUUID()}, ${session.clinicId}, 'PatientSigne', ${row.id}, 'UPSERT', ${prevStatut}, ${dto.statutClinique}, ${session.membershipId}, ${session.userId}, ${dto.commentaire ?? null})`;
    await this.audit.recordFor(session, 'PATIENT_SIGNE_UPSERT', 'PatientSigne', row.id, {
      patientId,
      signId: dto.signId,
      statutClinique: dto.statutClinique,
      sources: mergedSources,
    });
    return { ...row, sourcesObservation: mergedSources, validationCleared: prevStatut !== dto.statutClinique };
  }

  /** Orthophoniste confirmation (Valide_Par_Orthophoniste). Only PRESENT and
   *  ABSENT rows are confirmable — À confirmer must first become an explicit
   *  status decision; Non évalué is never validated. */
  async confirmPatientSigne(session: SessionPayload, patientId: string, signId: string, commentaire?: string) {
    await this.assertPatient(session, patientId);
    const rows = await this.prisma.$queryRaw<PatientSigneRow[]>`
      SELECT * FROM "PatientSigne"
      WHERE "clinicId" = ${session.clinicId}::uuid AND "patientId" = ${patientId}::uuid AND "signId" = ${signId}
      LIMIT 1`;
    const row = rows[0];
    if (!row) throw new NotFoundException('Patient sign not found');
    if (row.statutClinique !== 'PRESENT' && row.statutClinique !== 'ABSENT') {
      throw new ForbiddenException(
        'Seuls les statuts PRESENT et ABSENT peuvent être validés par l’orthophoniste.',
      );
    }
    const updated = await this.prisma.$queryRaw<PatientSigneRow[]>`
      UPDATE "PatientSigne"
      SET "valideParMembershipId" = ${session.membershipId}, "valideAt" = ${new Date()}::timestamptz, "updatedAt" = now()
      WHERE "id" = ${row.id}::uuid
      RETURNING *`;
    await this.prisma.$executeRaw`
      INSERT INTO "HistoriqueValidation" ("id", "clinicId", "entityType", "entityId", "action", "fromStatut", "toStatut", "actorMembershipId", "actorUserId", "commentaire")
      VALUES (${randomUUID()}, ${session.clinicId}, 'PatientSigne', ${row.id}, 'CONFIRMATION', ${row.statutClinique}, ${row.statutClinique}, ${session.membershipId}, ${session.userId}, ${commentaire ?? null})`;
    await this.audit.recordFor(session, 'PATIENT_SIGNE_CONFIRM', 'PatientSigne', row.id, {
      patientId,
      signId,
      statutClinique: row.statutClinique,
    });
    return { ...updated[0], sourcesObservation: this.asStringArray(updated[0].sourcesObservation) };
  }

  // ---- Profiling pipeline (analyze → persist → human decision) ----

  async analyze(session: SessionPayload, patientId: string, ficheEvaluationId?: string) {
    await this.assertPatient(session, patientId);
    await this.ensureSeeded();

    const signRows = await this.prisma.$queryRaw<PatientSigneRow[]>`
      SELECT * FROM "PatientSigne" WHERE "clinicId" = ${session.clinicId}::uuid AND "patientId" = ${patientId}::uuid`;
    const signs: PatientSignObservation[] = signRows.map((r) => ({
      signId: r.signId,
      statutClinique: r.statutClinique,
      valide: r.valideAt !== null,
      sourcesObservation: this.asStringArray(r.sourcesObservation),
      localisation: r.localisation,
      lateralite: r.lateralite,
      temporalite: r.temporalite,
      contexte: r.contexte,
      commentaire: r.commentaire,
    }));

    const correspondences = await this.prisma.$queryRaw<
      { signId: string; typeId: string; statutValidation: string; version: number; referenceKey: string; justification: string | null }[]
    >`
      SELECT "signId", "typeId", "statutValidation", "version", "referenceKey", "justification" FROM "CorrespondanceSigneType"`;
    const rules = await this.prisma.$queryRaw<
      { typeId: string; signesRequis: unknown; signesCompatibles: unknown; signesContradictoires: unknown; conditionsCliniques: unknown; referenceKey: string; statutValidation: string; versionRegle: number }[]
    >`
      SELECT * FROM "RegleProfilage" ORDER BY "typeId", "versionRegle"`;

    let amrSmr: AmrSmrContext | null = null;
    if (ficheEvaluationId) {
      const fiche = await this.prisma.$queryRaw<{ patientId: string }[]>`
        SELECT "patientId" FROM "FicheEvaluation"
        WHERE "id" = ${ficheEvaluationId}::uuid AND "clinicId" = ${session.clinicId}::uuid AND "patientId" = ${patientId}::uuid LIMIT 1`;
      if (!fiche[0]) throw new NotFoundException('Fiche evaluation not found for this patient');
      const stage9 = await this.prisma.$queryRaw<{ responses: unknown }[]>`
        SELECT "responses" FROM "FicheStageReponse"
        WHERE "ficheId" = ${ficheEvaluationId}::uuid AND "stageNo" = 9 LIMIT 1`;
      if (stage9[0]) {
        const responses = (stage9[0].responses ?? {}) as Record<string, unknown>;
        amrSmr = extractAmrSmr(responses);
      }
    }

    const suggestion: ProfilingSuggestion = profileDysarthria({
      signs,
      correspondences: correspondences.map((c) => ({
        signId: c.signId,
        typeId: c.typeId,
        natureAssociation: 'documentee' as const,
        justification: c.justification,
        referenceKey: c.referenceKey,
        statutValidation: c.statutValidation as CorrespondanceStatut,
        version: c.version,
      })),
      rules: rules.map((r) => ({
        typeId: r.typeId,
        signesRequis: this.asStringArray(r.signesRequis),
        signesCompatibles: this.asStringArray(r.signesCompatibles),
        signesContradictoires: this.asStringArray(r.signesContradictoires),
        conditionsCliniques: r.conditionsCliniques as { amrSmr: string | null; note: string },
        referenceKey: r.referenceKey,
        statutValidation: r.statutValidation as CorrespondanceStatut,
        versionRegle: r.versionRegle,
      })),
      amrSmr,
    });

    const inserted = await this.prisma.$queryRaw<ResultatRow[]>`
      INSERT INTO "ResultatProfilage"
        ("id", "clinicId", "patientId", "ficheEvaluationId", "typePropose", "justification",
         "signesSoutenant", "signesContradictoires", "donneesManquantes", "statutProfil",
         "orthophonisteMembershipId", "engineAlgorithmVersion", "dateProfilage")
      VALUES (${randomUUID()}, ${session.clinicId}::uuid, ${patientId}::uuid, ${ficheEvaluationId ?? null},
              ${suggestion.proposals.length === 1 ? suggestion.proposals[0].typeId : null},
              ${JSON.stringify(suggestion)}::jsonb,
              ${JSON.stringify(suggestion.proposals.flatMap((p) => p.signesSoutenant.map((s) => s.signId)))}::jsonb,
              ${JSON.stringify(suggestion.proposals.flatMap((p) => p.signesAbsents.map((s) => s.signId)))}::jsonb,
              ${JSON.stringify(suggestion.donneesManquantes.map((d) => d.signId))}::jsonb,
              ${suggestion.proposals.length > 0 ? 'PROPOSE' : 'INDETERMINE'},
              ${session.membershipId}::uuid, ${suggestion.algorithmVersion}, ${new Date()}::timestamptz)
      RETURNING *`;
    const result = inserted[0];

    await this.prisma.$executeRaw`
      INSERT INTO "HistoriqueValidation" ("id", "clinicId", "entityType", "entityId", "action", "fromStatut", "toStatut", "actorMembershipId", "actorUserId", "commentaire")
      VALUES (${randomUUID()}, ${session.clinicId}, 'ResultatProfilage', ${result.id}, 'ANALYSE', null, ${result.statutProfil}, ${session.membershipId}, ${session.userId}, null)`;
    await this.audit.recordFor(session, 'PROFILING_ANALYZE', 'ResultatProfilage', result.id, {
      patientId,
      ficheEvaluationId: ficheEvaluationId ?? null,
      statutProfil: result.statutProfil,
      engineAlgorithmVersion: suggestion.algorithmVersion,
    });

    return { resultId: result.id, statutProfil: result.statutProfil, suggestion };
  }

  async listResults(session: SessionPayload, patientId: string) {
    await this.assertPatient(session, patientId);
    const rows = await this.prisma.$queryRaw<ResultatRow[]>`
      SELECT "id", "clinicId", "patientId", "ficheEvaluationId", "typePropose", "statutProfil", "typeFinal",
             "commentaire", "orthophonisteMembershipId", "engineAlgorithmVersion", "dateProfilage", "decidedAt"
      FROM "ResultatProfilage"
      WHERE "clinicId" = ${session.clinicId}::uuid AND "patientId" = ${patientId}::uuid
      ORDER BY "dateProfilage" DESC`;
    return rows;
  }

  /** Full result with the frozen engine explanation and the validation
   *  history. The proposal (engine) and the final decision (clinician) stay
   *  separate fields, per the specification. */
  async getResult(session: SessionPayload, resultId: string) {
    const rows = await this.prisma.$queryRaw<ResultatRow[]>`
      SELECT * FROM "ResultatProfilage"
      WHERE "id" = ${resultId}::uuid AND "clinicId" = ${session.clinicId}::uuid LIMIT 1`;
    const row = rows[0];
    if (!row) throw new NotFoundException('Profiling result not found');
    const history = await this.prisma.$queryRaw<{
      action: string;
      fromStatut: string | null;
      toStatut: string | null;
      actorMembershipId: string | null;
      commentaire: string | null;
      createdAt: Date;
    }[]>`
      SELECT "action", "fromStatut", "toStatut", "actorMembershipId", "commentaire", "createdAt"
      FROM "HistoriqueValidation"
      WHERE "entityType" = 'ResultatProfilage' AND "entityId" = ${row.id}
      ORDER BY "createdAt" ASC`;
    // The validation history of the patient's signs that fed this analysis
    // (confirmations, status changes) — required for the audit trail view.
    const signHistory = await this.prisma.$queryRaw<{
      action: string;
      signId: string;
      fromStatut: string | null;
      toStatut: string | null;
      actorMembershipId: string | null;
      createdAt: Date;
    }[]>`
      SELECT h."action", ps."signId", h."fromStatut", h."toStatut", h."actorMembershipId", h."createdAt"
      FROM "HistoriqueValidation" h
      JOIN "PatientSigne" ps ON ps."id" = h."entityId"::uuid
      WHERE h."entityType" = 'PatientSigne' AND ps."patientId" = ${row.patientId}::uuid AND ps."clinicId" = ${row.clinicId}::uuid
      ORDER BY h."createdAt" ASC`;
    return { ...row, justification: row.justification, history, signHistory };
  }

  /** Human validation (Phase 10 D): Valider / Modifier / Refuser + comment.
   *  The stored proposal is never overwritten — the decision fields are
   *  separate and every transition is historized. */
  async decideResult(session: SessionPayload, resultId: string, dto: DecideResultDto) {
    const rows = await this.prisma.$queryRaw<ResultatRow[]>`
      SELECT * FROM "ResultatProfilage"
      WHERE "id" = ${resultId}::uuid AND "clinicId" = ${session.clinicId}::uuid LIMIT 1`;
    const row = rows[0];
    if (!row) throw new NotFoundException('Profiling result not found');
    if (row.statutProfil === 'VALIDE' || row.statutProfil === 'MODIFIE' || row.statutProfil === 'REFUSE') {
      throw new ForbiddenException('Cette proposition a déjà fait l’objet d’une décision de l’orthophoniste.');
    }
    if ((dto.action === 'VALIDATE' || dto.action === 'MODIFY') && !dto.typeFinal) {
      throw new NotFoundException('typeFinal est requis pour valider ou modifier le profil.');
    }
    if (dto.typeFinal) {
      await this.ensureSeeded();
      const type = await this.prisma.$queryRaw<{ typeId: string }[]>`
        SELECT "typeId" FROM "TypeDysarthrie" WHERE "typeId" = ${dto.typeFinal} AND "actif" = true LIMIT 1`;
      if (!type[0]) throw new NotFoundException(`Unknown type: ${dto.typeFinal}`);
    }
    const statutProfil = dto.action === 'VALIDATE' ? 'VALIDE' : dto.action === 'MODIFY' ? 'MODIFIE' : 'REFUSE';
    const updated = await this.prisma.$queryRaw<ResultatRow[]>`
      UPDATE "ResultatProfilage"
      SET "statutProfil" = ${statutProfil},
          "typeFinal" = ${dto.typeFinal ?? null},
          "commentaire" = ${dto.commentaire ?? null},
          "decidedAt" = ${new Date()}::timestamptz,
          "updatedAt" = now()
      WHERE "id" = ${row.id}::uuid
      RETURNING *`;
    await this.prisma.$executeRaw`
      INSERT INTO "HistoriqueValidation" ("id", "clinicId", "entityType", "entityId", "action", "fromStatut", "toStatut", "actorMembershipId", "actorUserId", "commentaire")
      VALUES (${randomUUID()}, ${session.clinicId}, 'ResultatProfilage', ${row.id},
              ${dto.action === 'VALIDATE' ? 'VALIDATION_PROFIL' : dto.action === 'MODIFY' ? 'MODIFICATION_PROFIL' : 'REFUS_PROPOSITION'},
              ${row.statutProfil}, ${statutProfil}, ${session.membershipId}, ${session.userId}, ${dto.commentaire ?? null})`;
    await this.audit.recordFor(session, 'PROFILING_DECISION', 'ResultatProfilage', row.id, {
      patientId: row.patientId,
      action: dto.action,
      typeFinal: dto.typeFinal ?? null,
    });
    return updated[0];
  }

  // ---- helpers ----

  private asStringArray(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.filter((v): v is string => typeof v === 'string');
  }

  private mergeSources(existing: string[], incoming: string[]): string[] {
    const merged = [...existing];
    for (const s of incoming) {
      if (typeof s === 'string' && s.length > 0 && s.length <= 200 && !merged.includes(s)) merged.push(s);
    }
    return merged.slice(0, 32);
  }
}

type CorrespondanceStatut = 'PENDING_VALIDATION' | 'VALIDATED' | 'REJECTED';
