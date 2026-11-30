/**
 * Public owner self-registration service tests (POST /auth/register-owner).
 *
 * PrismaService is mocked: $transaction runs the callback against a recorded
 * tx double, which lets us assert (a) the exact creation order inside ONE
 * transaction, (b) the assigned role (unconditionally OWNER — no request
 * field can influence it), (c) NO bootstrapState write when one already
 * exists, (d) the bootstrapState write on first-owner self-registration,
 * (e) duplicate-email P2002 → friendly 409 with nothing after it (Prisma
 * rolls the transaction back in production; the exception escapes before
 * any session is issued), and (f) the slug-uniqueness suffix logic.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { AuthService } from './auth.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

vi.mock('argon2', async (importOriginal) => {
  const actual = await importOriginal<typeof import('argon2')>();
  return { ...actual, hash: vi.fn() };
});

import * as argon2 from 'argon2';
const hashMock = vi.mocked(argon2.hash);

const VALID_DTO = {
  email: 'new.owner@example.com',
  password: 'correct-horse-battery-staple',
  firstName: 'Nadia',
  lastName: 'Benali',
  clinicName: 'Cabinet Ortho Speech',
};

/** Recorded tx double + prisma double with a runnable $transaction. */
function makeService(options: { existingSlug?: string | null; bootstrapStateExists?: boolean } = {}) {
  const calls: string[] = [];
  const created: Record<string, unknown[]> = { user: [], clinic: [], clinicMembership: [], bootstrapState: [], auditLog: [] };

  const tx = {
    user: {
      create: vi.fn().mockImplementation((args) => {
        calls.push('user.create');
        created.user.push(args.data);
        return Promise.resolve({ id: 'user-new', email: args.data.email });
      }),
    },
    clinic: {
      findFirst: vi.fn().mockImplementation(({ where }) => {
        calls.push('clinic.findFirst');
        return Promise.resolve(
          where.slug === options.existingSlug ? { id: 'clinic-existing' } : null,
        );
      }),
      create: vi.fn().mockImplementation((args) => {
        calls.push('clinic.create');
        created.clinic.push(args.data);
        return Promise.resolve({ id: 'clinic-new', slug: args.data.slug });
      }),
    },
    clinicMembership: {
      create: vi.fn().mockImplementation((args) => {
        calls.push('membership.create');
        created.clinicMembership.push(args.data);
        return Promise.resolve({ id: 'membership-new', ...args.data });
      }),
    },
    bootstrapState: {
      findFirst: vi.fn().mockImplementation(() => {
        calls.push('bootstrapState.findFirst');
        return Promise.resolve(options.bootstrapStateExists ? { key: 'initial-owner' } : null);
      }),
      create: vi.fn().mockImplementation((args) => {
        calls.push('bootstrapState.create');
        created.bootstrapState.push(args.data);
        return Promise.resolve(args.data);
      }),
    },
    auditLog: {
      create: vi.fn().mockImplementation((args) => {
        calls.push('auditLog.create');
        created.auditLog.push(args.data);
        return Promise.resolve({});
      }),
    },
  };

  const prisma = {
    $transaction: vi.fn().mockImplementation(async (fn) => fn(tx)),
    // bootstrap-owner probes the state on the OUTER prisma (pre-transaction).
    bootstrapState: {
      findFirst: vi.fn().mockResolvedValue({ key: 'initial-owner' }),
    },
    userSession: {
      create: vi.fn().mockImplementation(({ data }) => {
        calls.push('session.create');
        return Promise.resolve({ id: 'session-new', ...data });
      }),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({}),
    },
  } as unknown as PrismaService;

  return { service: new AuthService(prisma), tx, prisma, calls, created };
}

describe('AuthService.registerOwner — public owner self-registration', () => {
  beforeEach(() => {
    hashMock.mockResolvedValue('$argon2id$hashed');
  });
  afterEach(() => hashMock.mockReset());

  it('creates user + clinic + OWNER membership + audit in ONE transaction and issues a session', async () => {
    const { service, calls, created, prisma, tx } = makeService();

    const result = await service.registerOwner(VALID_DTO);

    // Hashed with argon2, never stored in clear.
    expect(hashMock).toHaveBeenCalledWith(VALID_DTO.password);
    const userData = created.user[0] as Record<string, unknown>;
    expect(userData.passwordHash).toBe('$argon2id$hashed');
    expect(userData.email).toBe(VALID_DTO.email);
    expect(userData.status).toBe('ACTIVE');

    // Fresh clinic (slug from the name) + OWNER membership bound to BOTH.
    const clinicData = created.clinic[0] as Record<string, unknown>;
    expect(clinicData.name).toBe(VALID_DTO.clinicName);
    expect(clinicData.slug).toBe('cabinet-ortho-speech');
    const membershipData = created.clinicMembership[0] as Record<string, unknown>;
    expect(membershipData.role).toBe('OWNER'); // unconditionally OWNER
    expect(membershipData.status).toBe('ACTIVE');
    expect(membershipData.clinicId).toBe('clinic-new');
    expect(membershipData.userId).toBe('user-new');

    // Owner-registered audit (distinct action from BOOTSTRAP_OWNER).
    const audit = created.auditLog[0] as Record<string, unknown>;
    expect(audit.action).toBe('OWNER_SELF_REGISTERED');

    // Everything inside a single transaction, in dependency order.
    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(calls).toEqual([
      'user.create',
      'clinic.findFirst',
      'clinic.create',
      'membership.create',
      'bootstrapState.findFirst',
      'bootstrapState.create',
      'auditLog.create',
      'session.create',
    ]);

    // First-owner self-registration marks the deployment bootstrapped.
    expect(created.bootstrapState[0]).toEqual({ key: 'initial-owner', ownerUserId: 'user-new' });

    // Normal session payload (the controller turns this into the cookie).
    const sessionData = (prisma.userSession.create as ReturnType<typeof vi.fn>).mock.calls[0][0].data;
    expect(sessionData).toMatchObject({ userId: 'user-new', activeClinicId: 'clinic-new' });
    expect(result.rawToken).toMatch(/^[0-9a-f]{64}$/);
    expect(result.clinicId).toBe('clinic-new');
    expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 60 * 60 * 1000);
    void tx;
  });

  it('does NOT write bootstrapState when the deployment already has an owner', async () => {
    const { service, calls, tx } = makeService({ bootstrapStateExists: true });

    const result = await service.registerOwner(VALID_DTO);

    expect(result.clinicId).toBe('clinic-new');
    expect(calls).not.toContain('bootstrapState.create');
    void tx;
  });

  it('maps a duplicate-email P2002 to a friendly 409 (session never issued)', async () => {
    const { service, prisma, tx } = makeService();
    (tx.user.create as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['email'] },
      }),
    );

    const failure = await service.registerOwner(VALID_DTO).catch((e) => e);
    expect(failure).toBeInstanceOf(ConflictException);
    expect(failure.message).toContain('already exists');
    expect(failure.message).not.toContain('P2002');
    // Nothing after the user creation: no session, no second tx attempt.
    expect((prisma.userSession.create as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
    expect(prisma.$transaction).toHaveBeenCalledOnce();
  });

  it('maps a clinic-slug P2002 (create race) to a friendly 409', async () => {
    const { service, tx } = makeService();
    (tx.clinic.create as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup slug', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['slug'] },
      }),
    );

    const failure = await service.registerOwner(VALID_DTO).catch((e) => e);
    expect(failure).toBeInstanceOf(ConflictException);
    expect(failure.message).toContain('clinic name');
    expect(failure.message).not.toContain('P2002');
  });

  it('appends a numeric suffix when the desired slug is taken', async () => {
    const { service, created } = makeService({ existingSlug: 'cabinet-ortho-speech' });

    await service.registerOwner(VALID_DTO);

    const clinicData = created.clinic[0] as Record<string, unknown>;
    expect(clinicData.slug).toBe('cabinet-ortho-speech-2');
  });

  it('non-P2002 errors propagate untouched (no masking)', async () => {
    const { service, tx } = makeService();
    (tx.user.create as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('db down'));

    await expect(service.registerOwner(VALID_DTO)).rejects.toThrow('db down');
  });

  it('bootstrap-owner behavior is untouched: still refuses when a bootstrapState exists', async () => {
    const { service, tx } = makeService();
    (tx.bootstrapState.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue({
      key: 'initial-owner',
    });

    const failure = await service.bootstrapOwner(VALID_DTO).catch((e) => e);
    expect(failure).toBeInstanceOf(ConflictException);
    expect(failure.message).toBe('Initial owner already registered');
    expect((tx.user.create as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
  });
});
