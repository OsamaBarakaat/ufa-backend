import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';

@Injectable()
export class RbacService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  listPermissions() {
    return this.prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { code: 'asc' }],
    });
  }

  listRoles() {
    return this.prisma.role.findMany({
      include: {
        permissions: { include: { permission: true } },
        _count: { select: { users: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createRole(
    dto: {
      key: string;
      nameEn: string;
      nameAr: string;
      description?: string;
      permissionIds: string[];
    },
    actorId: string,
  ) {
    const role = await this.prisma.role.create({
      data: {
        key: dto.key.toUpperCase().replace(/\s+/g, '_'),
        systemKey: 'CUSTOM',
        nameEn: dto.nameEn,
        nameAr: dto.nameAr,
        description: dto.description,
        permissions: {
          create: dto.permissionIds.map((permissionId) => ({ permissionId })),
        },
      },
      include: { permissions: { include: { permission: true } } },
    });

    await this.audit.log({
      userId: actorId,
      action: 'ROLE_CREATED',
      entityType: 'Role',
      entityId: role.id,
      metadata: { key: role.key, permissionCount: dto.permissionIds.length },
    });

    return role;
  }

  async updateRole(
    roleId: string,
    dto: { nameEn?: string; nameAr?: string; description?: string; permissionIds: string[] },
    actorId: string,
  ) {
    const role = await this.prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw new NotFoundException('الدور غير موجود');
    if (role.systemKey === 'SUPER_ADMIN') {
      throw new BadRequestException('لا يمكن تعديل صلاحيات السوبر أدمن');
    }

    await this.prisma.$transaction([
      this.prisma.role.update({
        where: { id: roleId },
        data: {
          nameEn: dto.nameEn ?? role.nameEn,
          nameAr: dto.nameAr ?? role.nameAr,
          description: dto.description ?? role.description,
        },
      }),
      this.prisma.rolePermission.deleteMany({ where: { roleId } }),
      this.prisma.rolePermission.createMany({
        data: dto.permissionIds.map((permissionId) => ({ roleId, permissionId })),
      }),
    ]);

    await this.audit.log({
      userId: actorId,
      action: 'ROLE_UPDATED',
      entityType: 'Role',
      entityId: roleId,
      metadata: { permissionCount: dto.permissionIds.length },
    });

    return this.prisma.role.findUnique({
      where: { id: roleId },
      include: { permissions: { include: { permission: true } } },
    });
  }

  async updateRolePermissions(
    roleId: string,
    permissionIds: string[],
    actorId: string,
  ) {
    const role = await this.prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw new NotFoundException('الدور غير موجود');
    if (role.systemKey === 'SUPER_ADMIN') {
      throw new BadRequestException('لا يمكن تعديل صلاحيات السوبر أدمن');
    }

    await this.prisma.$transaction([
      this.prisma.rolePermission.deleteMany({ where: { roleId } }),
      this.prisma.rolePermission.createMany({
        data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
      }),
    ]);

    await this.audit.log({
      userId: actorId,
      action: 'ROLE_PERMISSIONS_UPDATED',
      entityType: 'Role',
      entityId: roleId,
      metadata: { permissionCount: permissionIds.length },
    });

    return this.prisma.role.findUnique({
      where: { id: roleId },
      include: { permissions: { include: { permission: true } } },
    });
  }

  listUsers() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        fullNameAr: true,
        isActive: true,
        roleId: true,
        role: {
          select: {
            id: true,
            key: true,
            systemKey: true,
            nameEn: true,
            nameAr: true,
            permissions: { include: { permission: true } },
          },
        },
        userOverrides: { include: { permission: true } },
        coachId: true,
        coach: { select: { id: true, nameEn: true, nameAr: true } },
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createUser(
    dto: {
      email: string;
      phone?: string;
      password: string;
      fullName: string;
      fullNameAr?: string;
      roleId: string;
      coachId?: string;
    },
    actorId: string,
  ) {
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email.toLowerCase().trim(),
        phone: dto.phone,
        passwordHash,
        fullName: dto.fullName,
        fullNameAr: dto.fullNameAr,
        roleId: dto.roleId,
        coachId: dto.coachId || null,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        fullNameAr: true,
        roleId: true,
        coachId: true,
        isActive: true,
      },
    });

    await this.audit.log({
      userId: actorId,
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: user.id,
      metadata: { email: user.email, roleId: dto.roleId, coachId: dto.coachId },
    });

    return user;
  }

  async toggleUserActive(userId: string, isActive: boolean, actorId: string) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { isActive },
      select: { id: true, email: true, isActive: true },
    });
    await this.audit.log({
      userId: actorId,
      action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      entityType: 'User',
      entityId: userId,
    });
    return user;
  }

  async updateUserPermissions(
    userId: string,
    grantedIds: string[],
    revokedIds: string[],
    actorId: string,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('المستخدم غير موجود');

    const rows = [
      ...grantedIds.map((permissionId) => ({ userId, permissionId, granted: true })),
      ...revokedIds
        .filter((id) => !grantedIds.includes(id))
        .map((permissionId) => ({ userId, permissionId, granted: false })),
    ];

    await this.prisma.$transaction([
      this.prisma.userPermission.deleteMany({ where: { userId } }),
      ...(rows.length > 0
        ? [this.prisma.userPermission.createMany({ data: rows })]
        : []),
    ]);

    await this.audit.log({
      userId: actorId,
      action: 'USER_PERMISSIONS_UPDATED',
      entityType: 'User',
      entityId: userId,
      metadata: { grantedCount: grantedIds.length, revokedCount: revokedIds.length },
    });

    return this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        userOverrides: { include: { permission: true } },
      },
    });
  }

  async deleteUser(userId: string, actorId: string) {
    if (userId === actorId) {
      throw new BadRequestException('لا يمكنك حذف حسابك الحالي');
    }
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!existing) throw new NotFoundException('المستخدم غير موجود');
    if (existing.role.systemKey === 'SUPER_ADMIN') {
      throw new BadRequestException('لا يمكن حذف حساب السوبر أدمن');
    }
    await this.prisma.user.delete({ where: { id: userId } });
    await this.audit.log({
      userId: actorId,
      action: 'USER_DELETED',
      entityType: 'User',
      entityId: userId,
      metadata: { email: existing.email },
    });
    return { deleted: true, id: userId };
  }
}
