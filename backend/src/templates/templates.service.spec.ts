import { describe, expect, it, vi } from 'vitest';
import { TemplatesService } from './templates.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/**
 * P2b (decision A) templates tests: routes are clinic-context guarded
 * (SessionGuard — see session.guard.spec), but template DATA remains the
 * existing GLOBAL SHARED LIBRARY by design. These tests pin that behavior:
 * the service performs NO clinic filtering (none is possible — the schema
 * has no clinic ownership on AssessmentTemplate). Clinic-level template
 * isolation is deferred to a separately approved migration.
 */

const session = {
  userId: 'user-1',
  membershipId: 'membership-1',
  clinicId: 'clinic-1',
  role: 'ADMIN',
  sessionId: 'session-1',
};

function makeService() {
  const queryRaw = vi.fn().mockResolvedValue([{ id: 'tpl-1' }]);
  const audit = { recordFor: vi.fn().mockResolvedValue(undefined) };
  const prisma = { $queryRaw: queryRaw } as unknown as PrismaService;
  return { service: new TemplatesService(prisma, audit as never), queryRaw, audit };
}

/** Joins the SQL text of a Prisma.sql-tagged call so assertions can check
 *  which columns/filters the query actually uses. */
function sqlText(callArgs: unknown[]): string {
  const query = callArgs[0] as { strings: string[] };
  return query.strings.join('?');
}

describe('TemplatesService — global shared library preserved (P2b decision A)', () => {
  it('createTemplate inserts WITHOUT any clinic column (global by design) and audits with the caller context', async () => {
    const { service, queryRaw, audit } = makeService();
    queryRaw
      .mockResolvedValueOnce([]) // code uniqueness check → free
      .mockResolvedValueOnce([{ id: 'tpl-1' }]); // INSERT ... RETURNING

    const result = await service.createTemplate(session as never, {
      code: 'OT-001',
      name: 'Articulation Screen',
    } as never);

    // The service generates its own UUID id (the RETURNING value is unused).
    expect(result.code).toBe('OT-001');
    expect(result.id).toMatch(/^[0-9a-f-]{36}$/);
    const insertSql = sqlText(queryRaw.mock.calls[1]).toUpperCase();
    expect(insertSql).toContain('INSERT INTO "ASSESSMENTTEMPLATE"');
    expect(insertSql).not.toContain('CLINIC'); // no clinic scoping exists
    expect(audit.recordFor).toHaveBeenCalledWith(
      session,
      'TEMPLATE_CREATE',
      'AssessmentTemplate',
      result.id,
      { code: 'OT-001' },
    );
  });

  it('listTemplates returns ALL templates regardless of clinic (global library)', async () => {
    const { service, queryRaw } = makeService();
    queryRaw.mockResolvedValueOnce([
      { id: 'tpl-1', code: 'A' },
      { id: 'tpl-2', code: 'B' },
    ]);

    const rows = await service.listTemplates();

    expect(rows).toHaveLength(2); // both "clinics'" templates are returned
    const sql = sqlText(queryRaw.mock.calls[0]);
    expect(sql).toContain('FROM "AssessmentTemplate"');
    expect(sql).not.toContain('clinicId'); // no clinic filter exists
    expect(sql).not.toContain('WHERE'); // an unfiltered SELECT over all rows
  });

  it('createVersion resolves the template globally (no clinic predicate) as before', async () => {
    const { service, queryRaw, audit } = makeService();
    queryRaw
      .mockResolvedValueOnce([{ id: 'tpl-1' }]) // template lookup (global)
      .mockResolvedValueOnce([{ id: 'ver-1', templateId: 'tpl-1', version: 2 }]);

    const version = await service.createVersion(session as never, 'tpl-1', {
      version: 2,
      definition: { tasks: [] },
    } as never);

    expect(version).toMatchObject({ id: 'ver-1' });
    const lookupSql = sqlText(queryRaw.mock.calls[0]);
    expect(lookupSql).toContain('FROM "AssessmentTemplate"');
    expect(lookupSql).not.toContain('clinicId');
    expect(audit.recordFor).toHaveBeenCalledOnce();
  });

  it('listVersions reads versions of the given template id without clinic scoping', async () => {
    const { service, queryRaw } = makeService();
    queryRaw.mockResolvedValueOnce([{ id: 'ver-1', version: 1 }]);

    const rows = await service.listVersions('tpl-1');

    expect(rows).toHaveLength(1);
    const sql = sqlText(queryRaw.mock.calls[0]);
    expect(sql).toContain('"templateId" = ?');
    expect(sql).not.toContain('clinicId');
  });

  it('Prisma.sql is used with bound parameters (no string interpolation)', () => {
    // Sanity: the service must keep using parameterized raw SQL.
    const { service, queryRaw } = makeService();
    queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'tpl-9' }]);
    const codeWithInjectionAttempt = `x'); DROP TABLE "AssessmentTemplate";--`;
    return service
      .createTemplate(session as never, {
        code: codeWithInjectionAttempt,
        name: 'n',
      } as never)
      .then(() => {
        const values = (queryRaw.mock.calls[0][0] as { values: unknown[] }).values;
        expect(values).toContain(codeWithInjectionAttempt); // bound, not interpolated
      });
  });
});
