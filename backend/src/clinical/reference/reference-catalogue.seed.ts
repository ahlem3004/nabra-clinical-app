/**
 * NABRA — Clinical reference catalogue seeder (Phase 2.2-A).
 *
 * Deterministic, idempotent, non-destructive seeding of the GLOBAL reference
 * data (1 provenance source, 65 sign definitions, 7 type definitions, 70
 * proposed correspondences) into the database.
 *
 * Ownership rules (clinical safety):
 *  - The seeder OWNS only the fields imported from the reference source:
 *    identifiers, category, French labels, Arabic TYPE labels (verbatim from
 *    the client table), the derived-only flag, observation kind, correspondence
 *    nature/version/reference key and the provenance link.
 *  - The seeder NEVER touches clinically-owned state: `validationStatus`
 *    (clinic validation decisions), clinic-scoped activation rows, and any
 *    pending content (`nomAr`, `definitionFr/Ar`, `descriptionFr/Ar`,
 *    `justification`) that a future, clinically validated source document may
 *    fill in. Re-running the seed therefore cannot create duplicates and
 *    cannot alter validated records.
 *  - If a seed-owned field of an existing row differs from the reference
 *    source, the seeder FAILS LOUDLY (ReferenceSeedMismatchError) instead of
 *    silently overwriting database content.
 *  - Seeding does not activate anything: every correspondence row is created
 *    with the database default PENDING_CLINICAL_VALIDATION and
 *    ClinicalTypeCorrespondenceActivation stays empty. Activation is a
 *    clinic-scoped clinical act of a later phase.
 */

import type { PrismaService } from '../../prisma/prisma.service.js';
import {
  EXPECTED_CORRESPONDENCE_COUNT,
  EXPECTED_CORRESPONDENCE_DISTRIBUTION,
  EXPECTED_SIGN_CATEGORY_DISTRIBUTION,
  EXPECTED_SIGN_COUNT,
  EXPECTED_TYPE_COUNT,
  validateReferenceCatalogueData,
} from './reference-catalogue.integrity.js';
import {
  REFERENCE_SOURCE,
  SIGN_DEFINITIONS,
  SIGN_TYPE_CORRESPONDENCES,
  TYPE_DEFINITIONS,
} from './reference-catalogue.data.js';

export class ReferenceSeedMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReferenceSeedMismatchError';
  }
}

export interface ReferenceCatalogueSeedSummary {
  sourcesCreated: number;
  signsCreated: number;
  typesCreated: number;
  correspondencesCreated: number;
  signsValidated: number;
  typesValidated: number;
  correspondencesValidated: number;
}

export interface SeedLogSink {
  log(message: string): void;
}

/**
 * Asserts that a seed-owned string field matches the reference value.
 * Throws ReferenceSeedMismatchError on any difference (fail loudly — never
 * silently overwrite database content).
 */
function assertSeedOwnedField(
  entity: string,
  code: string,
  field: string,
  expected: string | number | boolean | null,
  actual: string | number | boolean | null,
): void {
  if (expected !== actual) {
    throw new ReferenceSeedMismatchError(
      `${entity} ${code}: seed-owned field "${field}" differs from the reference source ` +
        `(expected ${JSON.stringify(expected)}, found ${JSON.stringify(actual)}). ` +
        'The database content was NOT modified. Resolve the discrepancy explicitly before seeding.',
    );
  }
}

export async function seedReferenceCatalogue(
  prisma: PrismaService,
  log?: SeedLogSink,
): Promise<ReferenceCatalogueSeedSummary> {
  // 0. Validate the imported data module itself before writing anything.
  const integrity = validateReferenceCatalogueData();
  if (!integrity.ok) {
    throw new ReferenceSeedMismatchError(
      `Reference catalogue data module failed integrity validation:\n- ${integrity.errors.join('\n- ')}`,
    );
  }

  const summary: ReferenceCatalogueSeedSummary = {
    sourcesCreated: 0,
    signsCreated: 0,
    typesCreated: 0,
    correspondencesCreated: 0,
    signsValidated: 0,
    typesValidated: 0,
    correspondencesValidated: 0,
  };

  await prisma.$transaction(async (tx) => {
    // 1. Provenance source (client's own attribution).
    const existingSource = await tx.referenceSource.findUnique({
      where: { key: REFERENCE_SOURCE.key },
    });
    if (existingSource) {
      assertSeedOwnedField('source', REFERENCE_SOURCE.key, 'citation', REFERENCE_SOURCE.citation, existingSource.citation);
      if ((REFERENCE_SOURCE.url ?? null) !== (existingSource.url ?? null)) {
        assertSeedOwnedField('source', REFERENCE_SOURCE.key, 'url', REFERENCE_SOURCE.url, existingSource.url);
      }
      if ((REFERENCE_SOURCE.annee ?? null) !== (existingSource.annee ?? null)) {
        assertSeedOwnedField('source', REFERENCE_SOURCE.key, 'annee', REFERENCE_SOURCE.annee, existingSource.annee);
      }
    } else {
      await tx.referenceSource.create({
        data: {
          key: REFERENCE_SOURCE.key,
          citation: REFERENCE_SOURCE.citation,
          url: REFERENCE_SOURCE.url,
          annee: REFERENCE_SOURCE.annee,
        },
      });
      summary.sourcesCreated += 1;
    }

    // 2. Clinical type definitions (D01–D07), deterministic order.
    for (const t of TYPE_DEFINITIONS) {
      const existing = await tx.clinicalTypeDefinition.findUnique({
        where: { code: t.code },
      });
      if (existing) {
        assertSeedOwnedField('type', t.code, 'nomFr', t.nomFr, existing.nomFr);
        if (t.nomAr !== null) {
          assertSeedOwnedField('type', t.code, 'nomAr', t.nomAr, existing.nomAr);
        }
        assertSeedOwnedField('type', t.code, 'derivesFromCombinations', t.derivesFromCombinations, existing.derivesFromCombinations);
        assertSeedOwnedField('type', t.code, 'sourceKey', REFERENCE_SOURCE.key, existing.sourceKey);
        summary.typesValidated += 1;
      } else {
        await tx.clinicalTypeDefinition.create({
          data: {
            code: t.code,
            nomFr: t.nomFr,
            nomAr: t.nomAr,
            descriptionFr: t.descriptionFr,
            descriptionAr: t.descriptionAr,
            derivesFromCombinations: t.derivesFromCombinations,
            sourceKey: REFERENCE_SOURCE.key,
            // validationStatus: database default PENDING_CLINICAL_VALIDATION
          },
        });
        summary.typesCreated += 1;
      }
    }

    // 3. Clinical sign definitions (65), deterministic order.
    for (const s of SIGN_DEFINITIONS) {
      const existing = await tx.clinicalSignDefinition.findUnique({
        where: { code: s.code },
      });
      if (existing) {
        assertSeedOwnedField('sign', s.code, 'category', s.category, existing.category);
        assertSeedOwnedField('sign', s.code, 'nomFr', s.nomFr, existing.nomFr);
        assertSeedOwnedField('sign', s.code, 'observationType', s.observationType, existing.observationType);
        assertSeedOwnedField('sign', s.code, 'sourceKey', REFERENCE_SOURCE.key, existing.sourceKey);
        summary.signsValidated += 1;
      } else {
        await tx.clinicalSignDefinition.create({
          data: {
            code: s.code,
            category: s.category,
            nomFr: s.nomFr,
            nomAr: s.nomAr, // null = pending client source document
            definitionFr: s.definitionFr,
            definitionAr: s.definitionAr,
            observationType: s.observationType,
            sourceKey: REFERENCE_SOURCE.key,
            // validationStatus: database default PENDING_CLINICAL_VALIDATION
          },
        });
        summary.signsCreated += 1;
      }
    }

    // 4. Proposed sign→type correspondences (70), deterministic order.
    const signIdByCode = new Map<string, string>();
    const typeIdByCode = new Map<string, string>();
    const signRows = await tx.clinicalSignDefinition.findMany({
      select: { id: true, code: true },
    });
    for (const row of signRows) {
      signIdByCode.set(row.code, row.id);
    }
    const typeRows = await tx.clinicalTypeDefinition.findMany({
      select: { id: true, code: true },
    });
    for (const row of typeRows) {
      typeIdByCode.set(row.code, row.id);
    }

    for (const c of SIGN_TYPE_CORRESPONDENCES) {
      const signId = signIdByCode.get(c.signCode);
      const typeId = typeIdByCode.get(c.typeCode);
      if (!signId || !typeId) {
        throw new ReferenceSeedMismatchError(
          `correspondence ${c.signCode}->${c.typeCode}: referenced definition missing after seeding`,
        );
      }
      const existing = await tx.clinicalSignTypeCorrespondence.findUnique({
        where: {
          signDefinitionId_typeDefinitionId: { signDefinitionId: signId, typeDefinitionId: typeId },
        },
      });
      if (existing) {
        assertSeedOwnedField('correspondence', `${c.signCode}->${c.typeCode}`, 'nature', c.nature, existing.nature);
        assertSeedOwnedField('correspondence', `${c.signCode}->${c.typeCode}`, 'version', c.version, existing.version);
        assertSeedOwnedField('correspondence', `${c.signCode}->${c.typeCode}`, 'sourceKey', REFERENCE_SOURCE.key, existing.sourceKey);
        summary.correspondencesValidated += 1;
      } else {
        await tx.clinicalSignTypeCorrespondence.create({
          data: {
            signDefinitionId: signId,
            typeDefinitionId: typeId,
            nature: c.nature,
            justification: c.justification, // null — never fabricated
            version: c.version,
            sourceKey: REFERENCE_SOURCE.key,
            // validationStatus: database default PENDING_CLINICAL_VALIDATION
          },
        });
        summary.correspondencesCreated += 1;
      }
    }
  });

  // 5. Post-seed database integrity validation (fail loudly on any drift).
  const dbIntegrity = await validateReferenceCatalogueDatabase(prisma);
  if (!dbIntegrity.ok) {
    throw new ReferenceSeedMismatchError(
      `Post-seed database integrity validation failed:\n- ${dbIntegrity.errors.join('\n- ')}`,
    );
  }

  log?.log(
    `Reference catalogue seed complete: ` +
      `${summary.sourcesCreated} source(s) created, ` +
      `${summary.signsCreated} sign(s) created / ${summary.signsValidated} validated existing, ` +
      `${summary.typesCreated} type(s) created / ${summary.typesValidated} validated existing, ` +
      `${summary.correspondencesCreated} correspondence(s) created / ${summary.correspondencesValidated} validated existing.`,
  );

  return summary;
}

/**
 * Database-level integrity validation after seeding: SEED-OWNED STRUCTURE
 * only — exact counts, category/correspondence distributions, the D07
 * derived-only rule, identifier/category coherence and non-empty French
 * labels.
 *
 * Deliberately NOT checked here (clinically-owned state, may legitimately
 * change after seeding): `validationStatus` values, clinic-scoped activation
 * rows, and pending content (`nomAr`, `definitionFr/Ar`, `descriptionFr/Ar`,
 * `justification`) that a clinically validated source may fill in later.
 * First-seed purity (everything PENDING, activation table empty) is asserted
 * by the e2e suite on a fresh database, not by the seeder.
 */
export async function validateReferenceCatalogueDatabase(
  prisma: PrismaService,
): Promise<{ ok: boolean; errors: string[] }> {
  const errors: string[] = [];

  const [signs, types, correspondences] = await Promise.all([
    prisma.clinicalSignDefinition.findMany(),
    prisma.clinicalTypeDefinition.findMany(),
    prisma.clinicalSignTypeCorrespondence.findMany({
      include: { signDefinition: true, typeDefinition: true },
    }),
  ]);

  if (signs.length !== EXPECTED_SIGN_COUNT) {
    errors.push(`sign definitions in database: expected ${EXPECTED_SIGN_COUNT}, found ${signs.length}`);
  }
  if (types.length !== EXPECTED_TYPE_COUNT) {
    errors.push(`type definitions in database: expected ${EXPECTED_TYPE_COUNT}, found ${types.length}`);
  }
  if (correspondences.length !== EXPECTED_CORRESPONDENCE_COUNT) {
    errors.push(`correspondences in database: expected ${EXPECTED_CORRESPONDENCE_COUNT}, found ${correspondences.length}`);
  }

  const categoryCounts: Record<string, number> = {};
  for (const s of signs) {
    categoryCounts[s.category] = (categoryCounts[s.category] ?? 0) + 1;
    if (!s.code.startsWith(s.category)) {
      errors.push(`sign ${s.code}: identifier prefix does not match category ${s.category}`);
    }
    const expectedObservation = s.category === 'NEU' ? 'PHYSIQUE_NEUROMOTEUR' : 'PERCEPTUEL';
    if (s.observationType !== expectedObservation) {
      errors.push(`sign ${s.code}: observationType inconsistent with category ${s.category}`);
    }
    if (!s.nomFr || s.nomFr.trim().length === 0) {
      errors.push(`sign ${s.code}: nomFr must be non-empty`);
    }
  }
  for (const [category, expected] of Object.entries(EXPECTED_SIGN_CATEGORY_DISTRIBUTION)) {
    const found = categoryCounts[category] ?? 0;
    if (found !== expected) {
      errors.push(`category ${category}: expected ${expected} signs, found ${found}`);
    }
  }

  const correspondenceCounts: Record<string, number> = {};
  for (const c of correspondences) {
    correspondenceCounts[c.typeDefinition.code] =
      (correspondenceCounts[c.typeDefinition.code] ?? 0) + 1;
    if (c.typeDefinition.code === 'D07') {
      errors.push('correspondence targets D07: D07 is derived-only and must have no direct correspondence');
    }
  }
  for (const [typeCode, expected] of Object.entries(EXPECTED_CORRESPONDENCE_DISTRIBUTION)) {
    const found = correspondenceCounts[typeCode] ?? 0;
    if (found !== expected) {
      errors.push(`type ${typeCode}: expected ${expected} correspondences, found ${found}`);
    }
  }

  return { ok: errors.length === 0, errors };
}
