import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'crypto';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RegisterInitialOwnerDto } from './dto/register-initial-owner.dto.js';
import { RegisterOwnerDto } from './dto/register-owner.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { DUMMY_LOGIN_HASH } from './dummy-hash.js';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const BOOTSTRAP_KEY = 'initial-owner';

/**
 * The single generic login failure. Every failure path — unknown email,
 * inactive account, wrong password — throws this exact exception, so the
 * response (401, message) is byte-identical and reveals nothing about
 * whether an account exists or is inactive.
 */
function invalidCredentials(): UnauthorizedException {
  return new UnauthorizedException('Invalid credentials');
}

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async bootstrapOwner(dto: RegisterInitialOwnerDto) {
    // Idempotency: if already bootstrapped, refuse.
    const existing = await this.prisma.bootstrapState.findFirst({
      where: { key: BOOTSTRAP_KEY },
    });
    if (existing) {
      throw new ConflictException('Initial owner already registered');
    }

    const passwordHash = await argon2.hash(dto.password);

    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: dto.email,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          status: 'ACTIVE',
        },
      });

      const clinic = await tx.clinic.create({
        data: {
          name: dto.clinicName,
          slug: this.slugify(dto.clinicName),
          status: 'ACTIVE',
        },
      });

      const membership = await tx.clinicMembership.create({
        data: {
          clinicId: clinic.id,
          userId: user.id,
          role: 'OWNER',
          status: 'ACTIVE',
        },
      });

      await tx.bootstrapState.create({
        data: { key: BOOTSTRAP_KEY, ownerUserId: user.id },
      });

      await tx.auditLog.create({
        data: {
          clinicId: clinic.id,
          actorUserId: user.id,
          actorMembershipId: membership.id,
          action: 'BOOTSTRAP_OWNER',
          resourceType: 'Clinic',
          resourceId: clinic.id,
          metadata: {},
        },
      });

      return { user, clinic, membership };
    });

    return { userId: result.user.id, clinicId: result.clinic.id };
  }

  /**
   * PUBLIC owner self-registration. Creates an independent User + Clinic +
   * active OWNER ClinicMembership in ONE transaction, then issues a normal
   * authenticated session so the new owner lands in their own clinic.
   *
   * Safety properties:
   *  - The role is ALWAYS OWNER, chosen here — the request cannot influence
   *    it (the DTO has no role/membership/clinic field, and the global pipe
   *    rejects unknown properties outright).
   *  - No membership is ever created in an existing clinic: the clinic is
   *    created fresh in the same transaction as the user.
   *  - The one-time bootstrap endpoint and its BOOTSTRAP_TOKEN gate are NOT
   *    touched. When self-registration creates the FIRST owner of the
   *    deployment, the bootstrapState row is written in the SAME transaction
   *    (so /auth/status reports bootstrapped and the gate shows the login
   *    screen — consistent with "an owner already exists", which also makes
   *    the one-shot bootstrap endpoint refuse afterwards, exactly as after
   *    an operator bootstrap). If an operator already bootstrapped, the
   *    state row is left untouched.
   *  - Duplicate emails and clinic-slug collisions map to friendly 409s
   *    thrown INSIDE the transaction, so Prisma rolls back every partial
   *    write (no user without clinic, no clinic without owner) and no
   *    database internals are exposed.
   */
  async registerOwner(dto: RegisterOwnerDto) {
    const passwordHash = await argon2.hash(dto.password);

    const result = await this.prisma.$transaction(async (tx) => {
      let user;
      try {
        user = await tx.user.create({
          data: {
            email: dto.email,
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
            status: 'ACTIVE',
          },
        });
      } catch (error) {
        // User has exactly ONE non-PK unique constraint (email), so any
        // P2002 here is a duplicate-email registration. The transaction
        // rolls back — nothing persisted — and the database internals stay
        // unexposed. (meta.target is engine-dependent — e.g. User_email_key
        // — so matching on it would be brittle.)
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException(
            'An account with this email already exists. Please log in instead.',
          );
        }
        throw error;
      }

      const slug = await this.uniqueClinicSlug(tx, dto.clinicName);
      let clinic;
      try {
        clinic = await tx.clinic.create({
          data: {
            name: dto.clinicName,
            slug,
            status: 'ACTIVE',
          },
        });
      } catch (error) {
        // Clinic has exactly ONE nullable unique constraint (slug), so any
        // P2002 here is a slug collision (pre-check race). Rolls back the
        // transaction, including the user created above.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException(
            'A clinic with a similar name already exists. Please choose a different clinic name.',
          );
        }
        throw error;
      }

      const membership = await tx.clinicMembership.create({
        data: {
          clinicId: clinic.id,
          userId: user.id,
          role: 'OWNER',
          status: 'ACTIVE',
        },
      });

      // First-owner consistency: mark the deployment as having an owner so
      // /auth/status no longer advertises the one-shot bootstrap. No-op when
      // an operator already bootstrapped. Unique-key P2002 on `key` (a race
      // with bootstrap-owner) maps to the same friendly conflict.
      const existingState = await tx.bootstrapState.findFirst({
        where: { key: BOOTSTRAP_KEY },
      });
      if (!existingState) {
        try {
          await tx.bootstrapState.create({
            data: { key: BOOTSTRAP_KEY, ownerUserId: user.id },
          });
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw new ConflictException('An owner is already registered for this deployment.');
          }
          throw error;
        }
      }

      await tx.auditLog.create({
        data: {
          clinicId: clinic.id,
          actorUserId: user.id,
          actorMembershipId: membership.id,
          action: 'OWNER_SELF_REGISTERED',
          resourceType: 'Clinic',
          resourceId: clinic.id,
          metadata: {},
        },
      });

      return { user, clinic, membership };
    });

    // Log the new owner in immediately: a normal cookie session bound to
    // their own clinic (same session mechanism as login, LOGIN audit).
    const session = await this.issueSession(result.user.id, result.clinic.id, result.membership.id);

    return {
      rawToken: session.rawToken,
      sessionId: session.sessionId,
      expiresAt: session.expiresAt,
      user: result.user,
      clinicId: result.clinic.id,
    };
  }

  /**
   * Resolves a unique clinic slug for the given name: the base slug when
   * free, otherwise a `-2`, `-3`, … suffix. Runs INSIDE the registration
   * transaction; the clinic.create P2002 catch above covers the race.
   */
  private async uniqueClinicSlug(
    tx: Prisma.TransactionClient,
    name: string,
  ): Promise<string> {
    const base = this.slugify(name) || 'clinic';
    let candidate = base;
    let suffix = 2;
    // Bounded loop: slugs are ≤60 chars and each check is an indexed lookup.
    for (;;) {
      const clash = await tx.clinic.findFirst({ where: { slug: candidate }, select: { id: true } });
      if (!clash) return candidate;
      const suffixation = `-${suffix}`;
      candidate = `${base.slice(0, 60 - suffixation.length)}${suffixation}`;
      suffix += 1;
      if (suffix > 100) {
        // Practically unreachable; fail safely rather than loop forever.
        throw new ConflictException(
          'A clinic with a similar name already exists. Please choose a different clinic name.',
        );
      }
    }
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user) {
      // Timing equalization: burn one argon2 verification against the fixed
      // dummy hash so unknown-email failures cost the same as wrong-password
      // failures. The verification result (and any internal error) is
      // discarded — it carries no information and must never be exposed.
      try {
        await argon2.verify(DUMMY_LOGIN_HASH, dto.password);
      } catch {
        // Internal verification errors must not leak; fall through to the
        // identical generic response.
      }
      throw invalidCredentials();
    }

    // Every failure path performs exactly one verification before the generic
    // response, including inactive accounts (no behavior distinguishes them).
    const valid = await argon2.verify(user.passwordHash, dto.password);
    if (!valid || user.status !== 'ACTIVE') {
      throw invalidCredentials();
    }

    // P2b: login requires an ACTIVE membership in an ACTIVE clinic — the
    // session's selected clinic is that membership's clinic. Without one,
    // NO session is created and NO successful login is audited: the same
    // byte-identical generic failure as every other login rejection (no
    // dead sessions with a null clinic context).
    const membership = await this.prisma.clinicMembership.findFirst({
      where: {
        userId: user.id,
        status: 'ACTIVE',
        clinic: { status: 'ACTIVE' },
      },
      orderBy: { createdAt: 'asc' },
    });
    if (!membership) throw invalidCredentials();

    const session = await this.issueSession(user.id, membership.clinicId, membership.id);
    return { rawToken: session.rawToken, sessionId: session.sessionId, expiresAt: session.expiresAt, user };
  }

  /**
   * Issues the standard 7-day cookie session for a user in their selected
   * clinic, with the LOGIN audit record. Shared by login() and the public
   * owner self-registration (which logs the new owner in immediately).
   */
  private async issueSession(
    userId: string,
    clinicId: string,
    membershipId: string,
  ): Promise<{ rawToken: string; sessionId: string; expiresAt: Date }> {
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    const session = await this.prisma.userSession.create({
      data: {
        userId,
        activeClinicId: clinicId,
        tokenHash,
        expiresAt,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        clinicId,
        actorUserId: userId,
        actorMembershipId: membershipId,
        action: 'LOGIN',
        resourceType: 'UserSession',
        resourceId: session.id,
        metadata: {},
      },
    });

    return { rawToken, sessionId: session.id, expiresAt };
  }

  async logout(sessionId: string) {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Authentication-only profile read (P2b): works without a clinic context
   *  and lists ALL of the user's ACTIVE memberships with their clinics, so a
   *  client can pick a target for POST /api/users/me/active-clinic. */
  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        status: true,
        createdAt: true,
        memberships: {
          where: { status: 'ACTIVE' },
          include: {
            clinic: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
    if (!user) throw new UnauthorizedException('User not found');
    return user;
  }

  async bootstrapStatus() {
    const state = await this.prisma.bootstrapState.findFirst({
      where: { key: BOOTSTRAP_KEY },
    });
    return { bootstrapped: Boolean(state) };
  }

  private slugify(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);
  }
}
