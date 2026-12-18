/**
 * NABRA — Clinical reference catalogue read-only service (Phase 2.2-A).
 *
 * Read-only access to the global reference data for future phases and for
 * integrity reporting. This phase deliberately exposes NO HTTP endpoints:
 * the catalogue is not part of any active clinical workflow yet (Phase
 * 2.2-B decides the unified workflow surface). Clinic-scoped validation /
 * activation state is exposed per clinicId so later phases can consume it
 * without re-reading raw Prisma models.
 */

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { SignCategory } from '../../generated/prisma/enums.js';

@Injectable()
export class ReferenceCatalogueService {
  constructor(private readonly prisma: PrismaService) {}

  /** Global sign definitions (65), deterministic order, optional category filter. */
  getSignDefinitions(category?: SignCategory) {
    return this.prisma.clinicalSignDefinition.findMany({
      where: category ? { category } : undefined,
      orderBy: { code: 'asc' },
    });
  }

  /** Global type definitions (D01–D07), deterministic order. */
  getTypeDefinitions() {
    return this.prisma.clinicalTypeDefinition.findMany({
      orderBy: { code: 'asc' },
    });
  }

  /**
   * Proposed sign→type correspondences (70), each with its clinic-scoped
   * validation/activation state for the given clinic (if any). Rows without
   * a clinic decision carry none: absence of an activation row means the
   * correspondence has never been reviewed by that clinic.
   */
  getCorrespondences(options: { clinicId?: string; typeCode?: string } = {}) {
    return this.prisma.clinicalSignTypeCorrespondence.findMany({
      where: options.typeCode
        ? { typeDefinition: { code: options.typeCode } }
        : undefined,
      orderBy: [{ typeDefinition: { code: 'asc' } }, { signDefinition: { code: 'asc' } }],
      include: {
        signDefinition: { select: { code: true, category: true, nomFr: true } },
        typeDefinition: { select: { code: true, nomFr: true } },
        activations: options.clinicId
          ? { where: { clinicId: options.clinicId } }
          : false,
      },
    });
  }

  /** Structural integrity summary of the stored catalogue (for reporting). */
  async getCatalogueSummary() {
    const [signs, types, correspondences, activations] = await Promise.all([
      this.prisma.clinicalSignDefinition.findMany({ select: { category: true } }),
      this.prisma.clinicalTypeDefinition.findMany({ select: { code: true } }),
      this.prisma.clinicalSignTypeCorrespondence.findMany({
        select: { typeDefinition: { select: { code: true } } },
      }),
      this.prisma.clinicalTypeCorrespondenceActivation.count(),
    ]);

    const byCategory: Record<string, number> = {};
    for (const s of signs) {
      byCategory[s.category] = (byCategory[s.category] ?? 0) + 1;
    }
    const byType: Record<string, number> = {};
    for (const c of correspondences) {
      byType[c.typeDefinition.code] = (byType[c.typeDefinition.code] ?? 0) + 1;
    }

    return {
      signs: signs.length,
      types: types.length,
      correspondences: correspondences.length,
      byCategory,
      correspondencesByType: byType,
      clinicActivationRows: activations,
    };
  }
}
