import { describe, expect, it, vi } from 'vitest';
import { ClinicsService } from './clinics.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

const session = {
  userId: 'user-1',
  membershipId: 'membership-1',
  clinicId: 'clinic-1',
  role: 'OWNER',
  sessionId: 'session-1',
};

function mockPrisma() {
  const clinicMembership = {
    findUnique: vi.fn(),
    count: vi.fn(),
    update: vi.fn(),
    findMany: vi.fn(),
  };
  const clinic = { findUnique: vi.fn(), update: vi.fn() };
  const prisma = { clinicMembership, clinic } as unknown as PrismaService;
  return { prisma, clinicMembership, clinic };
}

const audit = { recordFor: vi.fn().mockResolvedValue(undefined) };

describe('ClinicsService.updateMembership (last-owner guard)', () => {
  it('blocks demoting the last active OWNER', async () => {
    const { prisma, clinicMembership } = mockPrisma();
    const service = new ClinicsService(prisma, audit as never);
    clinicMembership.findUnique.mockResolvedValue({
      id: 'membership-2',
      clinicId: 'clinic-1',
      role: 'OWNER',
      status: 'ACTIVE',
    });
    clinicMembership.count.mockResolvedValue(1); // only one owner

    await expect(
      service.updateMembership(session, 'membership-2', { role: 'ASSISTANT' } as never),
    ).rejects.toThrow('Cannot demote or suspend the last active owner');
    expect(clinicMembership.update).not.toHaveBeenCalled();
  });

  it('allows demoting an OWNER when another active OWNER remains', async () => {
    const { prisma, clinicMembership } = mockPrisma();
    const service = new ClinicsService(prisma, audit as never);
    clinicMembership.findUnique.mockResolvedValue({
      id: 'membership-2',
      clinicId: 'clinic-1',
      role: 'OWNER',
      status: 'ACTIVE',
    });
    clinicMembership.count.mockResolvedValue(2); // another owner remains
    clinicMembership.update.mockResolvedValue({
      id: 'membership-2',
      role: 'ASSISTANT',
      status: 'ACTIVE',
    });

    const result = await service.updateMembership(
      session,
      'membership-2',
      { role: 'ASSISTANT' } as never,
    );
    expect(result.role).toBe('ASSISTANT');
    expect(clinicMembership.update).toHaveBeenCalled();
  });
});
