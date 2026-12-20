import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

export const UNIFIED_CATEGORIES = ['RESP', 'PHO', 'REZ', 'ART', 'PRO', 'NEU'] as const;
export type UnifiedCategory = (typeof UNIFIED_CATEGORIES)[number];

export const UNIFIED_TYPE_IDS = ['D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07'] as const;
export type UnifiedTypeId = (typeof UNIFIED_TYPE_IDS)[number];

/**
 * Reads the unified 65-sign / 7-type clinical reference catalogue directly
 * from the production PostgreSQL tables (`SigneClinique`, `TypeDysarthrie`,
 * `CorrespondanceSigneType`, `RegleProfilage`, `SourceScientifique`).
 *
 * Never invents signs or activates PENDING_VALIDATION mappings.
 */
@Injectable()
export class UnifiedReferenceService {
  constructor(private readonly prisma: PrismaService) {}

  async getCatalogue() {
    const [signs, types, correspondences, rules, sources] = await Promise.all([
      this.prisma.signeClinique.findMany({
        where: { actif: true },
        orderBy: [{ categorie: 'asc' }, { signId: 'asc' }],
        select: {
          signId: true,
          categorie: true,
          nomFr: true,
          nomAr: true,
          definitionFr: true,
          definitionAr: true,
          typeObservation: true,
          referenceId: true,
          statutValidation: true,
        },
      }),
      this.prisma.typeDysarthrie.findMany({
        where: { actif: true },
        orderBy: { typeId: 'asc' },
        select: {
          typeId: true,
          nomFr: true,
          nomAr: true,
          descriptionFr: true,
          descriptionAr: true,
          deriveDeCombinaisons: true,
        },
      }),
      this.prisma.correspondanceSigneType.findMany({
        orderBy: [{ typeId: 'asc' }, { signId: 'asc' }],
        select: {
          signId: true,
          typeId: true,
          natureAssociation: true,
          justification: true,
          referenceKey: true,
          statutValidation: true,
          version: true,
        },
      }),
      this.prisma.regleProfilage.findMany({
        orderBy: [{ typeId: 'asc' }, { versionRegle: 'asc' }],
        select: {
          typeId: true,
          signesRequis: true,
          signesCompatibles: true,
          signesContradictoires: true,
          conditionsCliniques: true,
          referenceKey: true,
          statutValidation: true,
          versionRegle: true,
        },
      }),
      this.prisma.sourceScientifique.findMany({
        orderBy: { key: 'asc' },
        select: {
          key: true,
          citation: true,
          url: true,
          annee: true,
        },
      }),
    ]);

    const categoryCounts: Record<string, number> = {};
    for (const cat of UNIFIED_CATEGORIES) categoryCounts[cat] = 0;
    for (const sign of signs) {
      categoryCounts[sign.categorie] = (categoryCounts[sign.categorie] ?? 0) + 1;
    }

    const validatedCorrespondencesCount = correspondences.filter(
      (c) => c.statutValidation === 'VALIDATED',
    ).length;
    const pendingCorrespondencesCount =
      correspondences.length - validatedCorrespondencesCount;

    const validatedRulesCount = rules.filter(
      (r) => r.statutValidation === 'VALIDATED',
    ).length;
    const pendingRulesCount = rules.length - validatedRulesCount;

    return {
      categories: [...UNIFIED_CATEGORIES],
      categoryCounts,
      signs,
      types,
      correspondences,
      rules,
      sources,
      validationSummary: {
        totalCorrespondences: correspondences.length,
        validatedCorrespondences: validatedCorrespondencesCount,
        pendingCorrespondences: pendingCorrespondencesCount,
        totalRules: rules.length,
        validatedRules: validatedRulesCount,
        pendingRules: pendingRulesCount,
      },
    };
  }
}
