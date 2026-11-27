import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { randomBytes, createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { RegisterInitialOwnerDto } from './dto/register-initial-owner.dto.js';
import { LoginDto } from './dto/login.dto.js';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async bootstrapOwner(dto: RegisterInitialOwnerDto) {
    // Idempotency: if already bootstrapped, refuse
    const bootstrap = await this.prisma.bootstrapState.findFirst();
    if (bootstrap?.ownerRegistered) {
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
          accountStatus: 'ACTIVE',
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

      await tx.bootstrapState.upsert({
        where: { id: bootstrap?.id ?? '00000000-0000-0000-0000-000000000001' },
        create: { id: '00000000-0000-0000-0000-000000000001', ownerRegistered: true },
        update: { ownerRegistered: true },
      });

      return { user, clinic, membership };
    });

    return { userId: result.user.id, clinicId: result.clinic.id };
  }

  async login(dto: LoginDto, ip?: string, ua?: string) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (!user) throw new UnauthorizedException('Invalid credentials');
    if (user.accountStatus !== 'ACTIVE')
      throw new UnauthorizedException('Account is not active');

    const valid = await argon2.verify(user.passwordHash, dto.password);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    const session = await this.prisma.userSession.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
        ipAddress: ip,
        userAgent: ua?.slice(0, 512),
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
        accountStatus: true,
        createdAt: true,
        memberships: {
          where: { clinicId, status: 'ACTIVE' },
          include: { clinic: { select: { id: true, name: true, slug: true } } },
          take: 1,
        },
      },
    });
    if (!user) throw new UnauthorizedException('User not found');
    return user;
  }

  async bootstrapStatus() {
    const state = await this.prisma.bootstrapState.findFirst();
    return { bootstrapped: state?.ownerRegistered ?? false };
  }

  private slugify(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);
  }
}
