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

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const BOOTSTRAP_KEY = 'initial-owner';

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
    if (!user) throw new UnauthorizedException('Invalid credentials');
    if (user.status !== 'ACTIVE')
      throw new UnauthorizedException('Account is not active');

    const valid = await argon2.verify(user.passwordHash, dto.password);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    // Resolve the user's first active clinic membership for the default scope.
    const membership = await this.prisma.clinicMembership.findFirst({
      where: { userId: user.id, status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
    });

    const session = await this.prisma.userSession.create({
      data: {
        userId: user.id,
        activeClinicId: membership?.clinicId ?? null,
        tokenHash,
        expiresAt,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        clinicId: membership?.clinicId ?? null,
        actorUserId: user.id,
        actorMembershipId: membership?.id ?? null,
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

  async me(userId: string, clinicId: string) {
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
          where: { clinicId, status: 'ACTIVE' },
          include: {
            clinic: { select: { id: true, name: true, slug: true } },
          },
          take: 1,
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
