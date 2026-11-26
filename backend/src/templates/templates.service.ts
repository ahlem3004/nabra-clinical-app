import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { CreateTemplateDto, CreateTemplateVersionDto } from './dto/template.dto.js';

@Injectable()
export class TemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async createTemplate(session: SessionPayload, dto: CreateTemplateDto) {
    const exists = await this.prisma.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT "id" FROM "AssessmentTemplate" WHERE "code" = ${dto.code}`,
    );
    if (exists.length) throw new ConflictException('Template code already exists');

    // id (@default(uuid())) and updatedAt (@updatedAt) have no database
    // default, so raw INSERTs must supply them explicitly.
    const id = randomUUID();
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(
      Prisma.sql`
        INSERT INTO "AssessmentTemplate" ("id", "code", "name", "description", "updatedAt")
        VALUES (${id}, ${dto.code}, ${dto.name}, ${dto.description ?? null}, NOW())
        RETURNING "id"
      `,
    );
    await this.audit.recordFor(session, 'TEMPLATE_CREATE', 'AssessmentTemplate', id, { code: dto.code });
    return { id, code: dto.code, name: dto.name, description: dto.description ?? null };
  }

  async listTemplates() {
    return this.prisma.$queryRaw<
      { id: string; code: string; name: string; description: string | null; createdAt: Date }[]
    >(
      Prisma.sql`
        SELECT "id", "code", "name", "description", "createdAt"
        FROM "AssessmentTemplate" ORDER BY "createdAt" DESC
      `,
    );
  }

  async createVersion(
    session: SessionPayload,
    templateId: string,
    dto: CreateTemplateVersionDto,
  ) {
    const template = await this.prisma.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT "id" FROM "AssessmentTemplate" WHERE "id" = ${templateId}`,
    );
    if (!template.length) throw new NotFoundException('Template not found');

    const versionId = randomUUID();
    const rows = await this.prisma.$queryRaw<
      { id: string; templateId: string; version: number }[]
    >(
      Prisma.sql`
        INSERT INTO "AssessmentTemplateVersion"
          ("id", "templateId", "version", "definition", "published", "updatedAt")
        VALUES (
          ${versionId}, ${templateId}, ${dto.version},
          ${JSON.stringify(dto.definition)}::jsonb,
          ${dto.published ?? false}, NOW()
        )
        RETURNING "id", "templateId", "version"
      `,
    );
    const version = rows[0];
    await this.audit.recordFor(
      session,
      'TEMPLATE_VERSION_CREATE',
      'AssessmentTemplateVersion',
      version.id,
      { templateId, version: dto.version },
    );
    return version;
  }

  async listVersions(templateId: string) {
    return this.prisma.$queryRaw<
      {
        id: string;
        templateId: string;
        version: number;
        definition: unknown;
        published: boolean;
        createdAt: Date;
      }[]
    >(
      Prisma.sql`
        SELECT "id", "templateId", "version", "definition", "published", "createdAt"
        FROM "AssessmentTemplateVersion"
        WHERE "templateId" = ${templateId}
        ORDER BY "version" DESC
      `,
    );
  }
}
