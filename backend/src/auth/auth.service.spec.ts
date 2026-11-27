import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { DUMMY_LOGIN_HASH } from './dummy-hash.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/**
 * Auth service login-security tests (synthetic data only).
 *
 * argon2.verify is mocked (native module — not spyable under ESM), which lets
 * us assert exactly WHICH hash string each login path verifies against:
 * the dummy hash for unknown emails, the stored hash for existing accounts.
 */

const STORED_HASH = '$argon2id$stored-hash-for-dr-example';

vi.mock('argon2', async (importOriginal) => {
  const actual = await importOriginal<typeof import('argon2')>();
  return { ...actual, verify: vi.fn() };
});

import * as argon2 from 'argon2';
const verifyMock = vi.mocked(argon2.verify);

function makeService(
  user: Record<string, unknown> | null,
  membership: Record<string, unknown> | null = { id: 'membership-1', clinicId: 'clinic-1' },
) {
  const sessionCreate = vi
    .fn()
    .mockImplementation(({ data }) => Promise.resolve({ id: 'session-1', ...data }));
  const auditCreate = vi.fn().mockResolvedValue({});
  const membershipFindFirst = vi.fn().mockResolvedValue(membership);
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue(user) },
    clinicMembership: { findFirst: membershipFindFirst },
    userSession: { create: sessionCreate },
    auditLog: { create: auditCreate },
  } as unknown as PrismaService;
  return { service: new AuthService(prisma), sessionCreate, auditCreate, membershipFindFirst };
}

async function failureOf(promise: Promise<unknown>): Promise<{ status: number; body: unknown }> {
  try {
    await promise;
    throw new Error('expected login to fail');
  } catch (error) {
    if (error instanceof Error && error.message === 'expected login to fail') throw error;
    const httpError = error as UnauthorizedException;
    return {
      status: httpError.getStatus(),
      body: JSON.parse(JSON.stringify(httpError.getResponse())),
    };
  }
}

describe('AuthService.login — account-enumeration protection', () => {
  beforeEach(() => {
    // Default: the real stored hash verifies only with the correct password;
    // the dummy hash verifies (result discarded by the service anyway).
    verifyMock.mockImplementation(async (hash, password) =>
      hash === DUMMY_LOGIN_HASH ? true : password === 'correct-horse-battery-staple',
    );
  });

  afterEach(() => {
    verifyMock.mockReset();
  });

  it('returns the identical generic 401 for unknown email, inactive account, and wrong password', async () => {
    const unknownEmail = await failureOf(
      makeService(null).service.login({
        email: 'ghost@example.com',
        password: 'correct-horse-battery-staple',
      }),
    );
    const inactive = await failureOf(
      makeService({
        id: 'user-1',
        email: 'dr@example.com',
        passwordHash: STORED_HASH,
        status: 'SUSPENDED',
      }).service.login({ email: 'dr@example.com', password: 'correct-horse-battery-staple' }),
    );
    const wrongPassword = await failureOf(
      makeService({
        id: 'user-1',
        email: 'dr@example.com',
        passwordHash: STORED_HASH,
        status: 'ACTIVE',
      }).service.login({ email: 'dr@example.com', password: 'definitely-wrong' }),
    );

    for (const failure of [unknownEmail, inactive, wrongPassword]) {
      expect(failure.status).toBe(401);
    }
    // Byte-identical response bodies across ALL three failure modes.
    expect(inactive.body).toEqual(unknownEmail.body);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(unknownEmail.body).toMatchObject({ message: 'Invalid credentials' });
  });

  it('verifies against the dummy hash exactly once when the email is unknown (timing equalization)', async () => {
    const { service } = makeService(null);

    await failureOf(
      service.login({ email: 'ghost@example.com', password: 'correct-horse-battery-staple' }),
    );

    expect(verifyMock).toHaveBeenCalledTimes(1);
    expect(verifyMock.mock.calls[0][0]).toBe(DUMMY_LOGIN_HASH);
    expect(verifyMock.mock.calls[0][1]).toBe('correct-horse-battery-staple');
  });

  it('inactive accounts follow the password-verification path before the generic error', async () => {
    const { service } = makeService({
      id: 'user-1',
      email: 'dr@example.com',
      passwordHash: STORED_HASH,
      status: 'SUSPENDED',
    });

    await failureOf(
      service.login({ email: 'dr@example.com', password: 'correct-horse-battery-staple' }),
    );

    expect(verifyMock).toHaveBeenCalledTimes(1);
    expect(verifyMock.mock.calls[0][0]).toBe(STORED_HASH);
  });

  it('verifies the stored hash (never the dummy) for known accounts', async () => {
    const { service } = makeService({
      id: 'user-1',
      email: 'dr@example.com',
      passwordHash: STORED_HASH,
      status: 'ACTIVE',
    });

    await failureOf(service.login({ email: 'dr@example.com', password: 'nope' }));

    expect(verifyMock).toHaveBeenCalledTimes(1);
    expect(verifyMock.mock.calls[0][0]).toBe(STORED_HASH);
    expect(verifyMock.mock.calls[0][0]).not.toBe(DUMMY_LOGIN_HASH);
  });

  it('successful login behavior is unchanged (session + LOGIN audit created)', async () => {
    const { service, sessionCreate, auditCreate, membershipFindFirst } = makeService({
      id: 'user-1',
      email: 'dr@example.com',
      passwordHash: STORED_HASH,
      status: 'ACTIVE',
    });

    const result = await service.login({
      email: 'dr@example.com',
      password: 'correct-horse-battery-staple',
    });

    expect(result.rawToken).toMatch(/^[0-9a-f]{64}$/);
    expect(result.user).toMatchObject({ id: 'user-1', status: 'ACTIVE' });
    expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 60 * 60 * 1000);
    expect(sessionCreate).toHaveBeenCalledOnce();
    expect(auditCreate).toHaveBeenCalledOnce();
    const audit = auditCreate.mock.calls[0][0] as { data: { action: string } };
    expect(audit.data.action).toBe('LOGIN');
    // Successful logins never touch the dummy hash.
    expect(verifyMock.mock.calls[0][0]).toBe(STORED_HASH);
    // P2b: the session's selected clinic is the eligible membership's clinic.
    expect(sessionCreate.mock.calls[0][0]).toMatchObject({
      data: { userId: 'user-1', activeClinicId: 'clinic-1' },
    });
    // P2b: membership selection requires ACTIVE membership in an ACTIVE clinic.
    expect(membershipFindFirst.mock.calls[0][0]).toMatchObject({
      where: { userId: 'user-1', status: 'ACTIVE', clinic: { status: 'ACTIVE' } },
    });
  });

  it('P2b: no ACTIVE membership in an ACTIVE clinic → generic 401, NO session, NO login audit', async () => {
    // The eligibility query resolves to null (no eligible membership exists —
    // whether because the membership is missing/suspended or the clinic is
    // suspended; the where-filter asserted in the success test covers that).
    const { service, sessionCreate, auditCreate } = makeService(
      {
        id: 'user-1',
        email: 'dr@example.com',
        passwordHash: STORED_HASH,
        status: 'ACTIVE',
      },
      null,
    );

    const failure = await failureOf(
      service.login({ email: 'dr@example.com', password: 'correct-horse-battery-staple' }),
    );

    // Identical generic failure — no dead session, no success audit.
    expect(failure.status).toBe(401);
    expect(failure.body).toMatchObject({ message: 'Invalid credentials' });
    expect(sessionCreate).not.toHaveBeenCalled();
    expect(auditCreate).not.toHaveBeenCalled();
  });
});
