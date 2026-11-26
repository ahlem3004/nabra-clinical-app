import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { UpdatePreferencesDto } from './dto/update-preferences.dto.js';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getMe(session: SessionPayload) {
    const user = await this.prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        status: true,
        createdAt: true,
        preference: true,
        memberships: {
          where: { status: 'ACTIVE' },
          include: {
            clinic: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async updatePreferences(session: SessionPayload, dto: UpdatePreferencesDto) {
    const existing = await this.prisma.userPreference.findUnique({
      where: { userId: session.userId },
    });

    const data = {
      ...(dto.locale !== undefined ? { locale: dto.locale } : {}),
      ...(dto.appearance !== undefined ? { appearance: dto.appearance } : {}),
      ...(dto.highContrast !== undefined
        ? { highContrast: dto.highContrast }
        : {}),
      ...(dto.microphoneConsentRequired !== undefined
        ? { microphoneConsentRequired: dto.microphoneConsentRequired }
        : {}),
      ...(dto.exportBackup !== undefined ? { exportBackup: dto.exportBackup } : {}),
      ...(dto.notifications !== undefined
        ? { notifications: dto.notifications }
        : {}),
    };

    if (existing) {
      return this.prisma.userPreference.update({
        where: { userId: session.userId },
        data,
      });
    }
    return this.prisma.userPreference.create({
      data: { userId: session.userId, ...data },
    });
  }
}
