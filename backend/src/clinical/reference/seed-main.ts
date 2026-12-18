/**
 * NABRA — Standalone clinical reference catalogue seeding entry point
 * (Phase 2.2-A).
 *
 * Runs the deterministic, idempotent reference seed against the database
 * pointed to by DATABASE_URL, then validates the stored catalogue and exits:
 *   - exit 0: seed applied / re-applied cleanly, integrity validation passed;
 *   - exit 1: seed mismatch, integrity failure or database error (fail loudly,
 *     never silently overwrite).
 *
 * Compiled output is runnable without Nest runtime wiring:
 *   node dist/clinical/reference/seed-main.js
 *
 * Safe to re-run at any time: existing rows are validated against the
 * reference source (mismatch = hard failure) and clinically-owned state is
 * never touched.
 */

import { PrismaService } from '../../prisma/prisma.service.js';
import { seedReferenceCatalogue } from './reference-catalogue.seed.js';

async function main(): Promise<number> {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not configured — refusing to seed.');
    return 1;
  }

  const prisma = new PrismaService();
  try {
    await prisma.$connect();
    const summary = await seedReferenceCatalogue(prisma, {
      log: (message) => console.log(`[reference-seed] ${message}`),
    });
    console.log(
      `[reference-seed] done: +${summary.sourcesCreated} source, +${summary.signsCreated} signs, +${summary.typesCreated} types, +${summary.correspondencesCreated} correspondences created ` +
        `(existing validated: ${summary.signsValidated} signs, ${summary.typesValidated} types, ${summary.correspondencesValidated} correspondences).`,
    );
    return 0;
  } catch (error) {
    console.error(
      `[reference-seed] FAILED: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 1;
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error('[reference-seed] unexpected failure:', error);
    process.exit(1);
  });
