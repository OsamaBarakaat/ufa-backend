import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { resolveEffectivePermissions } from '../../common/utils/permissions.util';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: {
        role: {
          include: {
            permissions: { include: { permission: true } },
          },
        },
        userOverrides: {
          include: { permission: true },
        },
        coach: {
          select: { id: true, nameEn: true, nameAr: true, discipline: true },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('بيانات الدخول غير صحيحة');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('بيانات الدخول غير صحيحة');
    }

    const permissions = resolveEffectivePermissions(
      user.role.permissions,
      user.userOverrides,
    );
    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      role: user.role.key,
    });

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        fullNameAr: user.fullNameAr,
        role: {
          id: user.role.id,
          key: user.role.key,
          systemKey: user.role.systemKey,
          nameEn: user.role.nameEn,
          nameAr: user.role.nameAr,
        },
        permissions,
        coachId: user.coachId,
        coach: user.coach,
      },
    };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        role: {
          include: {
            permissions: { include: { permission: true } },
          },
        },
        userOverrides: {
          include: { permission: true },
        },
        coach: {
          select: { id: true, nameEn: true, nameAr: true, discipline: true },
        },
      },
    });
    if (!user) throw new UnauthorizedException();

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      fullNameAr: user.fullNameAr,
      role: {
        id: user.role.id,
        key: user.role.key,
        systemKey: user.role.systemKey,
        nameEn: user.role.nameEn,
        nameAr: user.role.nameAr,
      },
      permissions: resolveEffectivePermissions(
        user.role.permissions,
        user.userOverrides,
      ),
      coachId: user.coachId,
      coach: user.coach,
    };
  }
}
