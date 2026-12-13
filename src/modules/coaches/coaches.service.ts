import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CoachCompensationType, Discipline, Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';

@Injectable()
export class CoachesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  findAll() {
    return this.prisma.coach.findMany({
      orderBy: [{ websiteOrder: 'asc' }, { nameEn: 'asc' }],
      include: {
        _count: { select: { trainees: true, subscriptions: true } },
        user: { select: { id: true, email: true, isActive: true } },
      },
    });
  }

  async findOne(id: string) {
    const coach = await this.prisma.coach.findUnique({
      where: { id },
      include: {
        trainees: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!coach) throw new NotFoundException('المدرب غير موجود');
    return coach;
  }

  async create(
    dto: {
      slug: string;
      nameEn: string;
      nameAr: string;
      phone?: string;
      email: string;
      password: string;
      discipline: Discipline;
      compensationType?: CoachCompensationType;
      commissionPercent?: number;
      monthlySalary?: number;
      sessionRate?: number;
      showOnWebsite?: boolean;
      websiteOrder?: number;
      isFounder?: boolean;
      websiteTitleEn: string;
      websiteTitleAr: string;
      bioEn?: string;
      bioAr?: string;
      imageUrl?: string;
      videoUrl?: string;
      galleryJson?: unknown;
    },
    actorId: string,
  ) {
    const email = dto.email.trim().toLowerCase();
    const existingUser = await this.prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw new BadRequestException('البريد الإلكتروني مستخدم بالفعل لحساب آخر');
    }

    const coachRole = await this.prisma.role.findUnique({ where: { key: 'COACH' } });
    if (!coachRole) {
      throw new BadRequestException('دور المدرب غير معرف في النظام');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const coach = await this.prisma.$transaction(async (tx) => {
      const createdCoach = await tx.coach.create({
        data: {
          slug: dto.slug,
          nameEn: dto.nameEn,
          nameAr: dto.nameAr,
          phone: dto.phone,
          discipline: dto.discipline,
          compensationType: dto.compensationType ?? 'COMMISSION',
          commissionPercent: dto.commissionPercent ?? 50,
          monthlySalary: dto.monthlySalary ?? 0,
          sessionRate: dto.sessionRate ?? 0,
          showOnWebsite: dto.showOnWebsite ?? true,
          websiteOrder: dto.websiteOrder ?? 0,
          isFounder: dto.isFounder ?? false,
          websiteTitleEn: dto.websiteTitleEn,
          websiteTitleAr: dto.websiteTitleAr,
          bioEn: dto.bioEn,
          bioAr: dto.bioAr,
          imageUrl: dto.imageUrl,
          videoUrl: dto.videoUrl,
          galleryJson: dto.galleryJson as Prisma.InputJsonValue | undefined,
        },
      });

      const createdUser = await tx.user.create({
        data: {
          email,
          phone: dto.phone?.trim() || null,
          passwordHash,
          fullName: dto.nameEn || dto.nameAr,
          fullNameAr: dto.nameAr,
          roleId: coachRole.id,
          coachId: createdCoach.id,
          isActive: true,
        },
        select: { id: true, email: true, isActive: true },
      });

      return { ...createdCoach, user: createdUser };
    });

    await this.audit.log({
      userId: actorId,
      action: 'COACH_CREATED',
      entityType: 'Coach',
      entityId: coach.id,
      metadata: {
        nameEn: coach.nameEn,
        email,
        compensationType: coach.compensationType,
      },
    });

    return coach;
  }

  async update(
    id: string,
    dto: Partial<{
      nameEn: string;
      nameAr: string;
      phone: string;
      email: string;
      password: string;
      discipline: Discipline;
      compensationType: CoachCompensationType;
      commissionPercent: number;
      monthlySalary: number;
      sessionRate: number;
      isActive: boolean;
      showOnWebsite: boolean;
      websiteOrder: number;
      isFounder: boolean;
      websiteTitleEn: string;
      websiteTitleAr: string;
      bioEn: string;
      bioAr: string;
      imageUrl: string;
      videoUrl: string;
      galleryJson: unknown;
      specialtiesJson: Record<string, unknown>;
      credentialsJson: Record<string, unknown>;
    }>,
    actorId: string,
  ) {
    const existing = await this.prisma.coach.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!existing) throw new NotFoundException('المدرب غير موجود');

    const { email, password, ...coachData } = dto;
    const normalizedEmail = email?.trim().toLowerCase();

    if (normalizedEmail && normalizedEmail !== existing.user?.email) {
      const taken = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });
      if (taken) {
        throw new BadRequestException('البريد الإلكتروني مستخدم بالفعل لحساب آخر');
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const updatedCoach = await tx.coach.update({
        where: { id },
        data: {
          ...coachData,
          galleryJson: coachData.galleryJson as Prisma.InputJsonValue | undefined,
          specialtiesJson: coachData.specialtiesJson as Prisma.InputJsonValue | undefined,
          credentialsJson: coachData.credentialsJson as Prisma.InputJsonValue | undefined,
        },
      });

      if (existing.user) {
        const userUpdate: Prisma.UserUpdateInput = {};
        if (normalizedEmail) userUpdate.email = normalizedEmail;
        if (password && password.trim().length >= 6) {
          userUpdate.passwordHash = await bcrypt.hash(password.trim(), 10);
        }
        if (coachData.nameEn || coachData.nameAr) {
          userUpdate.fullName = coachData.nameEn ?? updatedCoach.nameEn;
          userUpdate.fullNameAr = coachData.nameAr ?? updatedCoach.nameAr;
        }
        if (Object.keys(userUpdate).length > 0) {
          await tx.user.update({
            where: { id: existing.user.id },
            data: userUpdate,
          });
        }
      } else if (normalizedEmail && password && password.trim().length >= 6) {
        const coachRole = await tx.role.findUnique({ where: { key: 'COACH' } });
        if (coachRole) {
          await tx.user.create({
            data: {
              email: normalizedEmail,
              phone: updatedCoach.phone || null,
              passwordHash: await bcrypt.hash(password.trim(), 10),
              fullName: updatedCoach.nameEn || updatedCoach.nameAr,
              fullNameAr: updatedCoach.nameAr,
              roleId: coachRole.id,
              coachId: updatedCoach.id,
              isActive: updatedCoach.isActive,
            },
          });
        }
      }

      return updatedCoach;
    });

    await this.audit.log({
      userId: actorId,
      action: 'COACH_UPDATED',
      entityType: 'Coach',
      entityId: id,
    });

    return updated;
  }

  async toggleActive(id: string, isActive: boolean, actorId: string) {
    const existing = await this.prisma.coach.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!existing) throw new NotFoundException('المدرب غير موجود');

    await this.prisma.$transaction([
      this.prisma.coach.update({
        where: { id },
        data: { isActive },
      }),
      ...(existing.user
        ? [
            this.prisma.user.update({
              where: { id: existing.user.id },
              data: { isActive },
            }),
          ]
        : []),
    ]);

    await this.audit.log({
      userId: actorId,
      action: isActive ? 'COACH_ACTIVATED' : 'COACH_DEACTIVATED',
      entityType: 'Coach',
      entityId: id,
    });

    return { id, isActive };
  }

  async remove(
    id: string,
    mode: 'transfer_coach' | 'transfer_agamy' | 'unassigned',
    targetCoachId: string | undefined,
    actorId: string,
  ) {
    const existing = await this.prisma.coach.findUnique({
      where: { id },
      include: {
        user: true,
        _count: { select: { trainees: true, subscriptions: true } },
      },
    });
    if (!existing) throw new NotFoundException('المدرب غير موجود');
    if (existing.isFounder) {
      throw new BadRequestException('لا يمكن حذف حساب الشريك المؤسس');
    }

    let resolvedTargetCoachId: string | null = null;
    if (mode === 'transfer_agamy') {
      const agamy = await this.prisma.coach.findFirst({
        where: {
          id: { not: id },
          OR: [{ isFounder: true }, { slug: 'agamy' }],
        },
      });
      if (!agamy) {
        throw new BadRequestException('لم يتم العثور على حساب كابتن عجمي للتحويل');
      }
      resolvedTargetCoachId = agamy.id;
    } else if (mode === 'transfer_coach') {
      if (!targetCoachId || targetCoachId === id) {
        throw new BadRequestException('يرجى اختيار المدرب البديل');
      }
      const target = await this.prisma.coach.findUnique({
        where: { id: targetCoachId },
      });
      if (!target) {
        throw new BadRequestException('المدرب البديل غير موجود');
      }
      resolvedTargetCoachId = target.id;
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.trainee.updateMany({
        where: { coachId: id },
        data: { coachId: resolvedTargetCoachId },
      });
      await tx.subscription.updateMany({
        where: { coachId: id },
        data: { coachId: resolvedTargetCoachId },
      });
      await tx.program.updateMany({
        where: { leadCoachId: id },
        data: { leadCoachId: resolvedTargetCoachId },
      });
      await tx.payment.updateMany({
        where: { coachId: id },
        data: { coachId: null },
      });
      await tx.coachSettlement.deleteMany({
        where: { coachId: id },
      });
      if (existing.user) {
        await tx.user.update({
          where: { id: existing.user.id },
          data: { coachId: null, isActive: false },
        });
      }
      await tx.coach.delete({ where: { id } });
    });

    await this.audit.log({
      userId: actorId,
      action: 'COACH_DELETED',
      entityType: 'Coach',
      entityId: id,
      metadata: {
        nameEn: existing.nameEn,
        mode,
        targetCoachId: resolvedTargetCoachId,
        affectedTrainees: existing._count.trainees,
      },
    });

    return {
      deleted: true,
      id,
      mode,
      targetCoachId: resolvedTargetCoachId,
      affectedTrainees: existing._count.trainees,
    };
  }

  async getSettlement(
    coachId: string,
    from: Date,
    to: Date,
    caller: AuthenticatedUser,
  ) {
    if (caller.systemKey === 'COACH' && caller.coachId !== coachId) {
      throw new ForbiddenException('لا يمكنك عرض تسويات مدرب آخر');
    }

    const coach = await this.prisma.coach.findUnique({ where: { id: coachId } });
    if (!coach) throw new NotFoundException('المدرب غير موجود');

    const [payments, settlements, attendedSessionsCount] = await Promise.all([
      this.prisma.payment.findMany({
        where: {
          coachId,
          paidAt: { gte: from, lte: to },
        },
        include: {
          subscription: {
            include: {
              trainee: { select: { id: true, code: true, fullName: true, phone: true } },
              package: { select: { nameEn: true, nameAr: true } },
            },
          },
        },
        orderBy: { paidAt: 'desc' },
      }),
      this.prisma.coachSettlement.findMany({
        where: { coachId },
        orderBy: { settledAt: 'desc' },
        take: 10,
      }),
      this.prisma.checkIn.count({
        where: {
          checkedInAt: { gte: from, lte: to },
          OR: [
            { subscription: { coachId } },
            { trainee: { coachId } },
          ],
        },
      }),
    ]);

    const totalCollected = payments.reduce(
      (sum, p) => sum + Number(p.amountPaid),
      0,
    );
    const sessionRate = Number(coach.sessionRate ?? 0);
    const sessionsEarnings = attendedSessionsCount * sessionRate;
    const isPerSession = coach.compensationType === 'PER_SESSION';
    const coachShareTotal = isPerSession
      ? sessionsEarnings
      : payments.reduce((sum, p) => sum + Number(p.coachCommissionAmount), 0);
    const unsettledShareTotal = isPerSession
      ? sessionsEarnings
      : payments
          .filter((p) => !p.settledAt)
          .reduce((sum, p) => sum + Number(p.coachCommissionAmount), 0);
    const academyShareTotal = isPerSession
      ? Math.max(0, totalCollected - sessionsEarnings)
      : payments.reduce((sum, p) => sum + Number(p.academyShareAmount), 0);

    return {
      coach: {
        id: coach.id,
        nameEn: coach.nameEn,
        nameAr: coach.nameAr,
        discipline: coach.discipline,
        compensationType: coach.compensationType,
        commissionPercent: Number(coach.commissionPercent),
        monthlySalary: Number(coach.monthlySalary),
        sessionRate,
      },
      period: { from, to },
      summary: {
        paymentsCount: payments.length,
        unsettledCount: payments.filter((p) => !p.settledAt).length,
        totalCollected,
        coachShareTotal,
        unsettledShareTotal,
        academyShareTotal,
        attendedSessionsCount,
        sessionRate,
        sessionsEarnings,
      },
      settlements,
      payments: payments.map((p) => ({
        id: p.id,
        receiptNumber: p.receiptNumber,
        paidAt: p.paidAt,
        settledAt: p.settledAt,
        paymentMethod: p.paymentMethod,
        amountPaid: Number(p.amountPaid),
        coachCommissionAmount: Number(p.coachCommissionAmount),
        academyShareAmount: Number(p.academyShareAmount),
        trainee: p.subscription.trainee,
        packageNameAr: p.subscription.package?.nameAr ?? 'اشتراك خاص',
      })),
    };
  }

  /**
   * Marks all unsettled payments up to `to` as settled and records CoachSettlement.
   */
  async settleCoach(
    coachId: string,
    params: { from: Date; to: Date; includeSalary?: boolean; notes?: string },
    actorId: string,
  ) {
    const coach = await this.prisma.coach.findUnique({ where: { id: coachId } });
    if (!coach) throw new NotFoundException('المدرب غير موجود');

    const unsettledPayments = await this.prisma.payment.findMany({
      where: {
        coachId,
        settledAt: null,
        paidAt: { lte: params.to },
      },
    });

    const commissionTotal = unsettledPayments.reduce(
      (s, p) => s + Number(p.coachCommissionAmount),
      0,
    );
    const salaryTotal =
      params.includeSalary && coach.compensationType !== 'COMMISSION'
        ? Number(coach.monthlySalary)
        : 0;
    const totalPaidToCoach = commissionTotal + salaryTotal;

    if (unsettledPayments.length === 0 && salaryTotal === 0) {
      throw new BadRequestException('لا توجد مستحقات غير مسواة لهذا المدرب');
    }

    const now = new Date();
    const settlement = await this.prisma.$transaction(async (tx) => {
      const created = await tx.coachSettlement.create({
        data: {
          coachId,
          commissionTotal,
          salaryTotal,
          totalPaidToCoach,
          paymentsCount: unsettledPayments.length,
          periodFrom: params.from,
          periodTo: params.to,
          settledById: actorId,
          settledAt: now,
          notes: params.notes,
        },
      });

      if (unsettledPayments.length > 0) {
        await tx.payment.updateMany({
          where: { id: { in: unsettledPayments.map((p) => p.id) } },
          data: { settledAt: now, settlementId: created.id },
        });
      }

      return created;
    });

    await this.audit.log({
      userId: actorId,
      action: 'COACH_SETTLED',
      entityType: 'CoachSettlement',
      entityId: settlement.id,
      metadata: {
        coachId,
        paymentsCount: unsettledPayments.length,
        totalPaidToCoach,
      },
    });

    return settlement;
  }

  async getMyPortal(caller: AuthenticatedUser, month?: number, year?: number) {
    if (!caller.coachId) {
      throw new ForbiddenException('هذا الحساب غير مرتبط بملف مدرب');
    }

    const now = new Date();
    const targetYear = year ?? now.getFullYear();
    const targetMonth = month ?? now.getMonth() + 1;
    const from = new Date(targetYear, targetMonth - 1, 1, 0, 0, 0);
    const to = new Date(targetYear, targetMonth, 0, 23, 59, 59, 999);

    const [settlement, trainees, recentCheckIns] = await Promise.all([
      this.getSettlement(caller.coachId, from, to, caller),
      this.prisma.trainee.findMany({
        where: {
          isActive: true,
          OR: [
            { coachId: caller.coachId },
            { subscriptions: { some: { coachId: caller.coachId } } },
          ],
        },
        include: {
          subscriptions: {
            where: {
              coachId: caller.coachId,
              status: { in: ['ACTIVE', 'FROZEN'] },
            },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.checkIn.findMany({
        where: {
          subscription: { coachId: caller.coachId },
          checkedInAt: { gte: from, lte: to },
        },
        include: {
          trainee: { select: { id: true, fullName: true, code: true } },
        },
        orderBy: { checkedInAt: 'desc' },
        take: 30,
      }),
    ]);

    return {
      ...settlement,
      activeTraineesCount: trainees.length,
      trainees,
      recentCheckIns,
    };
  }
}
