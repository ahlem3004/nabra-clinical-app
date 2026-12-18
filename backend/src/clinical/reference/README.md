# Clinical reference catalogue (Phase 2.2-A)

Database-backed reference data foundation for the future unified clinical
system: **65 sign definitions, 7 clinical type definitions (D01–D07), 70
proposed sign→type correspondences**.

## Provenance

Content is transcribed **verbatim from the client specification (Cahier des
charges V2.0)** as preserved in the historical V2 reference commit `2aaa14c`
(`backend/src/profiling/clinical-dictionary.ts`). Only the reference *content*
(stable identifiers, categories, French labels, the client's own Arabic type
labels, correspondence pairs, the client's ASHA/Duffy 2020 attribution) was
imported — the V2 *implementation* was not reused. Provenance is stored in the
`ReferenceSource` table (`asha-duffy-2020`) and linked from every row.

## Clinical safety rules

- Arabic sign names, clinical definitions, type descriptions and per-
  correspondence justifications are **not** in the validated source material:
  they stay `NULL` = *pending client source document* — never fabricated.
- Every correspondence seeds as `PENDING_CLINICAL_VALIDATION` and **nothing is
  clinically active merely by existing in the database**. Clinic-scoped
  validation/activation (`ClinicalTypeCorrespondenceActivation`) is a separate
  clinical act of a later phase; no rows are seeded.
- D07 (*Dysarthrie mixte*) is derived-only: no direct sign correspondence.
- The seeder validates seed-owned fields and **fails loudly** on any mismatch
  (`ReferenceSeedMismatchError`) — it never silently overwrites database
  content, and it never touches clinically-owned state (`validationStatus`,
  activation rows, pending content).

## Files

| File | Purpose |
| --- | --- |
| `reference-catalogue.data.ts` | Generated catalogue content (do not edit rows by hand; regenerate from a clinically validated source) |
| `reference-catalogue.integrity.ts` | Pure structural validation (counts, distributions, identifiers, pending-null rules) |
| `reference-catalogue.seed.ts` | Idempotent, non-destructive seeder + post-seed database validation |
| `reference-catalogue.service.ts` | Read-only access for future phases (no HTTP endpoints in this phase) |
| `seed-main.ts` | Standalone runner (`node dist/clinical/reference/seed-main.js` after `nest build`) |

## Scope boundary (Phase 2.2-A)

Reference data **only**. No patient-level registry, no profiling engine, no
12-stage fiche, no new clinical UI, no legacy (42-sign) workflow change, no
automatic legacy-data migration. The unified workflow cutover is Phase 2.2-B
and requires separate authorization.

## Environment note (sandbox)

In this sandbox the Prisma CLI cannot reach `binaries.prisma.sh` (TLS blocked).
Client generation works offline because Prisma 7's `prisma-client` generator
runs on the bundled WASM — set a resolver-satisfying stub:
`PRISMA_SCHEMA_ENGINE_BINARY=/bin/true npx prisma generate`.
Migrations are applied with the repository's psql loop convention
(`psql -v ON_ERROR_STOP=1 -f prisma/migrations/<name>/migration.sql` per
migration, in name order), never by destructive commands.
