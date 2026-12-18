/**
 * Phase 2.2-A e2e — clinical reference catalogue on a REAL PostgreSQL
 * database (fresh DB per file, migrations applied beforehand via psql loop).
 *
 * Proves over the real database:
 *  - the app context boots with the new ReferenceModule wired into
 *    ClinicalModule (legacy clinical workflow untouched);
 *  - seeding creates EXACTLY 1 provenance source, 65 sign definitions,
 *    7 type definitions, 70 proposed correspondences with the expected
 *    category/type distributions;
 *  - D07 has no direct correspondence (derived-only);
 *  - every seeded correspondence and definition is PENDING_CLINICAL_VALIDATION
 *    and the clinic-scoped activation table stays EMPTY (nothing is active
 *    merely by existing);
 *  - re-running the seed is idempotent (no duplicates) and does NOT alter
 *    clinically-owned state (validation status, pending content);
 *  - a mismatch in seed-owned content fails LOUDLY without overwriting;
 *  - global definitions are not duplicated per clinic; clinic-scoped
 *    validation rows are isolated between clinics and unique per
 *    (clinic, correspondence);
 *  - legacy 42-sign classification tables remain present and untouched.
 *
 * Run:
 *   DATABASE_URL=postgresql://postgres@127.0.0.1:54331/<fresh_db> \
 *     npx vitest run --config ./vitest.config.e2e.ts test/reference-catalogue.e2e-spec.ts
 */
import { Test, TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ReferenceCatalogueService } from '../src/clinical/reference/reference-catalogue.service.js';
import {
  ReferenceSeedMismatchError,
  seedReferenceCatalogue,
} from '../src/clinical/reference/reference-catalogue.seed.js';
import { Prisma } from '../src/generated/prisma/client.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

const EXPECTED_SIGN_CATEGORY_DISTRIBUTION = {
  RESP: 6,
  PHO: 16,
  REZ: 4,
  ART: 4,
  PRO: 9,
  NEU: 26,
};
const EXPECTED_CORRESPONDENCE_DISTRIBUTION = {
  D01: 17,
  D02: 7,
  D03: 7,
  D04: 13,
  D05: 19,
  D06: 7,
};

describeDb('Phase 2.2-A reference catalogue (e2e, fresh DB)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let reference: ReferenceCatalogueService;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
    reference = moduleRef.get(ReferenceCatalogueService);
  });

  afterAll(async () => {
    await moduleRef?.close();
  });

  it('seeds exactly 1 source, 65 signs, 7 types, 70 correspondences on first run', async () => {
    const summary = await seedReferenceCatalogue(prisma, { log: () => {} });

    expect(summary.sourcesCreated).toBe(1);
    expect(summary.signsCreated).toBe(65);
    expect(summary.typesCreated).toBe(7);
    expect(summary.correspondencesCreated).toBe(70);
    expect(summary.signsValidated).toBe(0);
    expect(summary.typesValidated).toBe(0);
    expect(summary.correspondencesValidated).toBe(0);

    expect(await prisma.referenceSource.count()).toBe(1);
    expect(await prisma.clinicalSignDefinition.count()).toBe(65);
    expect(await prisma.clinicalTypeDefinition.count()).toBe(7);
    expect(await prisma.clinicalSignTypeCorrespondence.count()).toBe(70);
  });

  it('has the expected sign category distribution in the database', async () => {
    const grouped = await prisma.clinicalSignDefinition.groupBy({
      by: ['category'],
      _count: { _all: true },
    });
    const counts = Object.fromEntries(
      grouped.map((g) => [g.category, g._count._all]),
    );
    expect(counts).toEqual(EXPECTED_SIGN_CATEGORY_DISTRIBUTION);
  });

  it('has the expected correspondence per-type distribution and D07 is derived-only with no direct correspondence', async () => {
    const rows = await prisma.clinicalSignTypeCorrespondence.findMany({
      select: { typeDefinition: { select: { code: true } } },
    });
    const counts: Record<string, number> = {};
    for (const r of rows) {
      counts[r.typeDefinition.code] = (counts[r.typeDefinition.code] ?? 0) + 1;
    }
    expect(counts).toEqual(EXPECTED_CORRESPONDENCE_DISTRIBUTION);

    const d07 = await prisma.clinicalTypeDefinition.findUnique({
      where: { code: 'D07' },
    });
    expect(d07?.derivesFromCombinations).toBe(true);
    const d07Correspondences = await prisma.clinicalSignTypeCorrespondence.count({
      where: { typeDefinition: { code: 'D07' } },
    });
    expect(d07Correspondences).toBe(0);
  });

  it('seeds everything as PENDING_CLINICAL_VALIDATION with an EMPTY activation table (nothing active by existing)', async () => {
    const pendingSigns = await prisma.clinicalSignDefinition.count({
      where: { validationStatus: 'PENDING_CLINICAL_VALIDATION' },
    });
    const pendingTypes = await prisma.clinicalTypeDefinition.count({
      where: { validationStatus: 'PENDING_CLINICAL_VALIDATION' },
    });
    const pendingCorrespondences =
      await prisma.clinicalSignTypeCorrespondence.count({
        where: { validationStatus: 'PENDING_CLINICAL_VALIDATION' },
      });
    expect(pendingSigns).toBe(65);
    expect(pendingTypes).toBe(7);
    expect(pendingCorrespondences).toBe(70);
    expect(await prisma.clinicalTypeCorrespondenceActivation.count()).toBe(0);
    expect((await reference.getCatalogueSummary()).clinicActivationRows).toBe(0);
  });

  it('is idempotent: re-running the seed creates no duplicates', async () => {
    const summary = await seedReferenceCatalogue(prisma, { log: () => {} });
    expect(summary.sourcesCreated).toBe(0);
    expect(summary.signsCreated).toBe(0);
    expect(summary.typesCreated).toBe(0);
    expect(summary.correspondencesCreated).toBe(0);
    expect(summary.signsValidated).toBe(65);
    expect(summary.typesValidated).toBe(7);
    expect(summary.correspondencesValidated).toBe(70);

    expect(await prisma.referenceSource.count()).toBe(1);
    expect(await prisma.clinicalSignDefinition.count()).toBe(65);
    expect(await prisma.clinicalTypeDefinition.count()).toBe(7);
    expect(await prisma.clinicalSignTypeCorrespondence.count()).toBe(70);
  });

  it('does not alter clinically-owned state on re-seed (validated status and pending content preserved)', async () => {
    // Simulate future clinic/content actions on clinically-owned fields.
    await prisma.clinicalSignDefinition.update({
      where: { code: 'RESP001' },
      data: { nomAr: 'عربي-قيد-المراجعة' },
    });
    const corr = await prisma.clinicalSignTypeCorrespondence.findFirstOrThrow({
      where: { signDefinition: { code: 'RESP001' }, typeDefinition: { code: 'D01' } },
    });
    await prisma.clinicalSignTypeCorrespondence.update({
      where: { id: corr.id },
      data: { validationStatus: 'VALIDATED' },
    });

    const summary = await seedReferenceCatalogue(prisma, { log: () => {} });
    expect(summary.correspondencesCreated).toBe(0);

    const sign = await prisma.clinicalSignDefinition.findUniqueOrThrow({
      where: { code: 'RESP001' },
    });
    expect(sign.nomAr).toBe('عربي-قيد-المراجعة'); // pending content untouched by seed
    const after = await prisma.clinicalSignTypeCorrespondence.findUniqueOrThrow({
      where: { id: corr.id },
    });
    expect(after.validationStatus).toBe('VALIDATED'); // validated record untouched by seed

    // Restore clinical state for subsequent assertions (fresh-DB run anyway).
    await prisma.clinicalSignDefinition.update({
      where: { code: 'RESP001' },
      data: { nomAr: null },
    });
    await prisma.clinicalSignTypeCorrespondence.update({
      where: { id: corr.id },
      data: { validationStatus: 'PENDING_CLINICAL_VALIDATION' },
    });
  });

  it('fails loudly on seed-owned content mismatch without overwriting the database', async () => {
    const original = (
      await prisma.clinicalSignDefinition.findUniqueOrThrow({
        where: { code: 'PHO001' },
      })
    ).nomFr;
    const drifted = `${original} [drifted]`;
    await prisma.clinicalSignDefinition.update({
      where: { code: 'PHO001' },
      data: { nomFr: drifted },
    });

    await expect(seedReferenceCatalogue(prisma, { log: () => {} })).rejects.toThrowError(
      ReferenceSeedMismatchError,
    );

    // Fail-loud means: the seeder did NOT overwrite the drifted row.
    const after = await prisma.clinicalSignDefinition.findUniqueOrThrow({
      where: { code: 'PHO001' },
    });
    expect(after.nomFr).toBe(drifted);

    // Restore and prove the seed is healthy again.
    await prisma.clinicalSignDefinition.update({
      where: { code: 'PHO001' },
      data: { nomFr: original },
    });
    await expect(seedReferenceCatalogue(prisma, { log: () => {} })).resolves.toBeDefined();
  });

  it('keeps global definitions non-duplicated per clinic and isolates clinic-scoped validation rows', async () => {
    const clinicA = await prisma.clinic.create({ data: { name: 'RefCat Clinic A' } });
    const clinicB = await prisma.clinic.create({ data: { name: 'RefCat Clinic B' } });

    // Global definitions are never duplicated per clinic.
    expect(await prisma.clinicalSignDefinition.count()).toBe(65);
    expect(await prisma.clinicalTypeDefinition.count()).toBe(7);
    expect(await prisma.clinicalSignTypeCorrespondence.count()).toBe(70);

    const corrA = await prisma.clinicalSignTypeCorrespondence.findFirstOrThrow({
      where: { signDefinition: { code: 'RESP001' }, typeDefinition: { code: 'D01' } },
    });

    // Clinic A performs a (simulated) clinical validation/activation act.
    await prisma.clinicalTypeCorrespondenceActivation.create({
      data: {
        clinicId: clinicA.id,
        correspondenceId: corrA.id,
        status: 'VALIDATED',
        activatedAt: new Date(),
        note: 'e2e simulated clinical act',
      },
    });

    // Clinic A sees its decision; clinic B sees none (isolation).
    const seenByA = await reference.getCorrespondences({
      clinicId: clinicA.id,
      typeCode: 'D01',
    });
    const rowA = seenByA.find((c) => c.signDefinition.code === 'RESP001');
    expect(rowA?.activations).toHaveLength(1);

    const seenByB = await reference.getCorrespondences({
      clinicId: clinicB.id,
      typeCode: 'D01',
    });
    const rowB = seenByB.find((c) => c.signDefinition.code === 'RESP001');
    expect(rowB?.activations).toHaveLength(0);

    // One decision per (clinic, correspondence): duplicate is rejected.
    await expect(
      prisma.clinicalTypeCorrespondenceActivation.create({
        data: { clinicId: clinicA.id, correspondenceId: corrA.id, status: 'VALIDATED' },
      }),
    ).rejects.toThrowError(Prisma.PrismaClientKnownRequestError);

    // Activation rows never change global validation state.
    const globalCorr = await prisma.clinicalSignTypeCorrespondence.findUniqueOrThrow({
      where: { id: corrA.id },
    });
    expect(globalCorr.validationStatus).toBe('PENDING_CLINICAL_VALIDATION');
    expect(await prisma.clinicalTypeCorrespondenceActivation.count()).toBe(1);
  });

  it('leaves the legacy 42-sign classification storage present and untouched', async () => {
    // The legacy classification module keeps its own storage tables; the
    // additive migration must not have altered them (full behaviour proof in
    // the heritage dysarthria-classification e2e spec).
    const legacySigns = await prisma.$queryRaw<{ count: bigint }[]>(
      Prisma.sql`SELECT count(*) AS count FROM "ClinicalSign"`,
    );
    expect(Number(legacySigns[0].count)).toBe(0); // empty on a fresh DB — table exists and is queryable
    const legacyClasses = await prisma.$queryRaw<{ count: bigint }[]>(
      Prisma.sql`SELECT count(*) AS count FROM "DysarthriaClassification"`,
    );
    expect(Number(legacyClasses[0].count)).toBe(0);
  });
});
