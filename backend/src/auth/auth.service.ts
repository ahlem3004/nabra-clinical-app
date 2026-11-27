import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { RegisterInitialOwnerDto } from './dto/register-initial-owner.dto.js';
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

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    const session = await this.prisma.userSession.create({
      data: {
        userId: user.id,
        activeClinicId: membership.clinicId,
        tokenHash,
        expiresAt,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        clinicId: membership.clinicId,
        actorUserId: user.id,
        actorMembershipId: membership.id,
        action: 'LOGIN',
        resourceType: 'UserSession',
        resourceId: session.id,
        metadata: {},
      },
    });

    return { rawToken, sessionId: session.id, expiresAt, user };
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
