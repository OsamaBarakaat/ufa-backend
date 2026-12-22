import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CoachCompensationType, Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import {
  buildPaginatedResult,
  PaginationParams,
} from '../../common/utils/pagination.util';

@Injectable()
export class CoachesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query?: string, pagination?: PaginationParams | null) {
    const where: Prisma.CoachWhereInput = query?.trim()
      ? {
          OR: [
            { nameAr: { contains: query.trim(), mode: 'insensitive' } },
            { nameEn: { contains: query.trim(), mode: 'insensitive' } },
            { phone: { contains: query.trim() } },
          ],
        }
      : {};

    const include = {
      _count: { select: { trainees: true, subscriptions: true } },
      user: { select: { id: true, email: true, isActive: true } },
      tracks: { orderBy: { createdAt: 'asc' as const } },
    };

    if (!pagination) {
      return this.prisma.coach.findMany({
        where,
        orderBy: [{ websiteOrder: 'asc' }, { nameEn: 'asc' }],
        include,
      });
    }

    const [items, total] = await Promise.all([
      this.prisma.coach.findMany({
        where,
        orderBy: [{ websiteOrder: 'asc' }, { nameEn: 'asc' }],
        include,
        skip: pagination.skip,
        take: pagination.take,
      }),
      this.prisma.coach.count({ where }),
    ]);

    return buildPaginatedResult(items, total, pagination);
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
      discipline: string;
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
      discipline: string;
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

    if (
      dto.compensationType !== undefined ||
      dto.commissionPercent !== undefined
    ) {
      await this.recalculateUnsettledForTarget({
        coachId: id,
        coachTrackId: null,
        compensationType: updated.compensationType,
        commissionPercent: Number(updated.commissionPercent),
      });
    }

    await this.audit.log({
      userId: actorId,
      action: 'COACH_UPDATED',
      entityType: 'Coach',
      entityId: id,
    });

    return updated;
  }

  private async recalculateUnsettledForTarget(params: {
    coachId: string;
    coachTrackId: string | null;
    compensationType: CoachCompensationType;
    commissionPercent: number;
  }) {
    const effectiveCommission =
      params.compensationType === 'COMMISSION' ||
      params.compensationType === 'BOTH'
        ? Number(params.commissionPercent ?? 0)
        : 0;

    await this.prisma.$transaction(async (tx) => {
      const unsettledPayments = await tx.payment.findMany({
        where: {
          coachId: params.coachId,
          coachTrackId: params.coachTrackId,
          settledAt: null,
        },
        select: { id: true, amountPaid: true },
      });

      for (const p of unsettledPayments) {
        const amount = Number(p.amountPaid);
        const coachShare = Number(
          ((amount * effectiveCommission) / 100).toFixed(2),
        );
        const academyShare = Number((amount - coachShare).toFixed(2));
        await tx.payment.update({
          where: { id: p.id },
          data: {
            coachCommissionAmount: coachShare,
            academyShareAmount: academyShare,
          },
        });
      }

      await tx.subscription.updateMany({
        where: {
          coachId: params.coachId,
          coachTrackId: params.coachTrackId,
          status: { in: ['ACTIVE', 'FROZEN'] },
        },
        data: { commissionPercent: effectiveCommission },
      });

      await tx.subscriptionCoachAllocation.updateMany({
        where: {
          coachId: params.coachId,
          coachTrackId: params.coachTrackId,
          subscription: { status: { in: ['ACTIVE', 'FROZEN'] } },
        },
        data: { commissionPercent: effectiveCommission },
      });
    });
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
    trackId?: string,
  ) {
    if (caller.systemKey === 'COACH' && caller.coachId !== coachId) {
      throw new ForbiddenException('لا يمكنك عرض تسويات مدرب آخر');
    }

    const coach = await this.prisma.coach.findUnique({
      where: { id: coachId },
      include: { tracks: { orderBy: { createdAt: 'asc' } } },
    });
    if (!coach) throw new NotFoundException('المدرب غير موجود');

    const isBaseOnly = trackId === 'base';
    const activeTrack =
      trackId && !isBaseOnly
        ? coach.tracks.find((t) => t.id === trackId)
        : undefined;
    if (trackId && !isBaseOnly && !activeTrack) {
      throw new NotFoundException('البرنامج / الحساب غير موجود لهذا المدرب');
    }

    const [payments, settlements, attendedSessionsCount] = await Promise.all([
      this.prisma.payment.findMany({
        where: {
          coachId,
          ...(isBaseOnly
            ? { coachTrackId: null }
            : trackId
              ? { coachTrackId: trackId }
              : {}),
          paidAt: { gte: from, lte: to },
        },
        include: {
          coachTrack: { select: { id: true, nameAr: true } },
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
        where: {
          coachId,
          ...(isBaseOnly
            ? { coachTrackId: null }
            : trackId
              ? { coachTrackId: trackId }
              : {}),
        },
        orderBy: { settledAt: 'desc' },
        take: 10,
      }),
      this.prisma.checkIn.count({
        where: {
          checkedInAt: { gte: from, lte: to },
          ...(isBaseOnly
            ? { subscription: { coachId, coachTrackId: null } }
            : trackId
              ? { subscription: { coachId, coachTrackId: trackId } }
              : {
                  OR: [
                    { subscription: { coachId } },
                    { trainee: { coachId } },
                  ],
                }),
        },
      }),
    ]);

    const totalCollected = payments.reduce(
      (sum, p) => sum + Number(p.amountPaid),
      0,
    );
    const compType = activeTrack
      ? activeTrack.compensationType
      : coach.compensationType;
    const isPerSession = compType === 'PER_SESSION';
    const isSalaryOnly = compType === 'SALARY';
    const isBoth = compType === 'BOTH';
    const monthlySalary = Number(
      activeTrack ? activeTrack.monthlySalary : coach.monthlySalary,
    );
    const trackSessionsCount = activeTrack
      ? activeTrack.unsettledSessionsCount
      : coach.unsettledSessionsCount;
    const effectiveSessionsCount = isPerSession
      ? trackSessionsCount
      : attendedSessionsCount;
    const sessionRate = Number(
      activeTrack ? activeTrack.sessionRate : coach.sessionRate ?? 0,
    );
    const sessionsEarnings = effectiveSessionsCount * sessionRate;
    const paymentsCoachSum = payments.reduce(
      (sum, p) => sum + Number(p.coachCommissionAmount),
      0,
    );
    const paymentsUnsettledSum = payments
      .filter((p) => !p.settledAt)
      .reduce((sum, p) => sum + Number(p.coachCommissionAmount), 0);

    const coachShareTotal = isPerSession
      ? sessionsEarnings
      : isSalaryOnly
        ? monthlySalary
        : isBoth
          ? monthlySalary + paymentsCoachSum
          : paymentsCoachSum;
    const unsettledShareTotal = isPerSession
      ? sessionsEarnings
      : isSalaryOnly
        ? monthlySalary
        : isBoth
          ? monthlySalary + paymentsUnsettledSum
          : paymentsUnsettledSum;
    const academyShareTotal = isPerSession
      ? Math.max(0, totalCollected - sessionsEarnings)
      : isSalaryOnly
        ? Math.max(0, totalCollected - monthlySalary)
        : payments.reduce((sum, p) => sum + Number(p.academyShareAmount), 0);

    return {
      coach: {
        id: coach.id,
        nameEn: coach.nameEn,
        nameAr: coach.nameAr,
        discipline: coach.discipline,
        compensationType: compType,
        commissionPercent: Number(
          activeTrack ? activeTrack.commissionPercent : coach.commissionPercent,
        ),
        monthlySalary: Number(
          activeTrack ? activeTrack.monthlySalary : coach.monthlySalary,
        ),
        sessionRate,
        unsettledSessionsCount: trackSessionsCount,
      },
      activeTrack: activeTrack
        ? {
            id: activeTrack.id,
            nameAr: activeTrack.nameAr,
            nameEn: activeTrack.nameEn,
            compensationType: activeTrack.compensationType,
          }
        : null,
      tracks: coach.tracks,
      period: { from, to },
      summary: {
        paymentsCount: payments.length,
        unsettledCount: payments.filter((p) => !p.settledAt).length,
        totalCollected,
        coachShareTotal,
        unsettledShareTotal,
        academyShareTotal,
        attendedSessionsCount: effectiveSessionsCount,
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
        trackNameAr: p.coachTrack?.nameAr ?? null,
      })),
    };
  }

  async createTrack(
    coachId: string,
    dto: {
      nameAr: string;
      nameEn?: string;
      discipline?: string;
      compensationType?: CoachCompensationType;
      commissionPercent?: number;
      monthlySalary?: number;
      sessionRate?: number;
    },
    actorId: string,
  ) {
    const coach = await this.prisma.coach.findUnique({ where: { id: coachId } });
    if (!coach) throw new NotFoundException('المدرب غير موجود');

    const track = await this.prisma.coachTrack.create({
      data: {
        coachId,
        nameAr: dto.nameAr.trim(),
        nameEn: dto.nameEn?.trim() || null,
        discipline: dto.discipline ?? coach.discipline,
        compensationType: dto.compensationType ?? 'COMMISSION',
        commissionPercent: dto.commissionPercent ?? 50,
        monthlySalary: dto.monthlySalary ?? 0,
        sessionRate: dto.sessionRate ?? 0,
      },
    });

    await this.audit.log({
      userId: actorId,
      action: 'COACH_TRACK_CREATED',
      entityType: 'CoachTrack',
      entityId: track.id,
      metadata: { coachId, nameAr: track.nameAr, compensationType: track.compensationType },
    });

    return track;
  }

  async updateTrack(
    coachId: string,
    trackId: string,
    dto: {
      nameAr?: string;
      nameEn?: string;
      discipline?: string;
      compensationType?: CoachCompensationType;
      commissionPercent?: number;
      monthlySalary?: number;
      sessionRate?: number;
      isActive?: boolean;
    },
    actorId: string,
  ) {
    const existing = await this.prisma.coachTrack.findFirst({
      where: { id: trackId, coachId },
    });
    if (!existing) throw new NotFoundException('البرنامج غير موجود');

    const updated = await this.prisma.coachTrack.update({
      where: { id: trackId },
      data: {
        ...(dto.nameAr !== undefined ? { nameAr: dto.nameAr.trim() } : {}),
        ...(dto.nameEn !== undefined ? { nameEn: dto.nameEn.trim() || null } : {}),
        ...(dto.discipline !== undefined ? { discipline: dto.discipline } : {}),
        ...(dto.compensationType !== undefined ? { compensationType: dto.compensationType } : {}),
        ...(dto.commissionPercent !== undefined ? { commissionPercent: dto.commissionPercent } : {}),
        ...(dto.monthlySalary !== undefined ? { monthlySalary: dto.monthlySalary } : {}),
        ...(dto.sessionRate !== undefined ? { sessionRate: dto.sessionRate } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    if (
      dto.compensationType !== undefined ||
      dto.commissionPercent !== undefined
    ) {
      await this.recalculateUnsettledForTarget({
        coachId,
        coachTrackId: trackId,
        compensationType: updated.compensationType,
        commissionPercent: Number(updated.commissionPercent),
      });
    }

    await this.audit.log({
      userId: actorId,
      action: 'COACH_TRACK_UPDATED',
      entityType: 'CoachTrack',
      entityId: trackId,
      metadata: { coachId, nameAr: updated.nameAr },
    });

    return updated;
  }

  async deleteTrack(coachId: string, trackId: string, actorId: string) {
    const existing = await this.prisma.coachTrack.findFirst({
      where: { id: trackId, coachId },
    });
    if (!existing) throw new NotFoundException('البرنامج غير موجود');

    await this.prisma.coachTrack.delete({ where: { id: trackId } });

    await this.audit.log({
      userId: actorId,
      action: 'COACH_TRACK_DELETED',
      entityType: 'CoachTrack',
      entityId: trackId,
      metadata: { coachId, nameAr: existing.nameAr },
    });

    return { deleted: true };
  }

  async adjustTrackSessions(
    coachId: string,
    trackId: string,
    delta: number,
    actorId: string,
  ) {
    if (!Number.isInteger(delta) || delta === 0) {
      throw new BadRequestException('قيمة التعديل غير صحيحة');
    }
    const track = await this.prisma.coachTrack.findFirst({
      where: { id: trackId, coachId },
    });
    if (!track) throw new NotFoundException('البرنامج غير موجود');
    if (track.compensationType !== 'PER_SESSION') {
      throw new BadRequestException('هذا البرنامج لا يعمل بنظام السيشن');
    }

    const previousCount = track.unsettledSessionsCount;
    const nextCount = Math.max(0, previousCount + delta);

    const updated = await this.prisma.coachTrack.update({
      where: { id: trackId },
      data: { unsettledSessionsCount: nextCount },
      select: { id: true, unsettledSessionsCount: true },
    });

    await this.audit.log({
      userId: actorId,
      action: 'COACH_TRACK_SESSIONS_ADJUSTED',
      entityType: 'CoachTrack',
      entityId: trackId,
      metadata: { coachId, delta, previousCount, newCount: nextCount },
    });

    return updated;
  }

  async adjustSessions(coachId: string, delta: number, actorId: string) {
    if (!Number.isInteger(delta) || delta === 0) {
      throw new BadRequestException('قيمة التعديل غير صحيحة');
    }
    const coach = await this.prisma.coach.findUnique({ where: { id: coachId } });
    if (!coach) throw new NotFoundException('المدرب غير موجود');
    if (coach.compensationType !== 'PER_SESSION') {
      throw new BadRequestException('هذا المدرب لا يعمل بنظام السيشن');
    }

    const previousCount = coach.unsettledSessionsCount;
    const nextCount = Math.max(0, previousCount + delta);

    const updated = await this.prisma.coach.update({
      where: { id: coachId },
      data: { unsettledSessionsCount: nextCount },
      select: { id: true, unsettledSessionsCount: true },
    });

    await this.audit.log({
      userId: actorId,
      action: 'COACH_SESSIONS_ADJUSTED',
      entityType: 'Coach',
      entityId: coachId,
      metadata: { delta, previousCount, newCount: nextCount },
    });

    return updated;
  }

  /**
   * Marks all unsettled payments up to `to` as settled and records CoachSettlement.
   */
  async settleCoach(
    coachId: string,
    params: {
      from: Date;
      to: Date;
      includeSalary?: boolean;
      notes?: string;
      trackId?: string;
    },
    actorId: string,
  ) {
    const coach = await this.prisma.coach.findUnique({ where: { id: coachId } });
    if (!coach) throw new NotFoundException('المدرب غير موجود');

    const isBaseOnly = params.trackId === 'base';
    const track =
      params.trackId && !isBaseOnly
        ? await this.prisma.coachTrack.findFirst({
            where: { id: params.trackId, coachId },
          })
        : null;
    if (params.trackId && !isBaseOnly && !track) {
      throw new NotFoundException('البرنامج غير موجود لهذا المدرب');
    }

    const unsettledPayments = await this.prisma.payment.findMany({
      where: {
        coachId,
        ...(isBaseOnly
          ? { coachTrackId: null }
          : params.trackId
            ? { coachTrackId: params.trackId }
            : {}),
        settledAt: null,
        paidAt: { lte: params.to },
      },
    });

    const compType = track ? track.compensationType : coach.compensationType;
    const commissionTotal =
      compType === 'SALARY' || compType === 'PER_SESSION'
        ? 0
        : unsettledPayments.reduce(
            (s, p) => s + Number(p.coachCommissionAmount),
            0,
          );
    const salaryTotal =
      params.includeSalary &&
      compType !== 'COMMISSION' &&
      compType !== 'PER_SESSION'
        ? Number(track ? track.monthlySalary : coach.monthlySalary)
        : 0;
    const sessionsCount =
      compType === 'PER_SESSION'
        ? track
          ? track.unsettledSessionsCount
          : coach.unsettledSessionsCount
        : 0;
    const sessionsEarnings =
      compType === 'PER_SESSION'
        ? sessionsCount * Number(track ? track.sessionRate : coach.sessionRate ?? 0)
        : 0;
    const totalPaidToCoach = commissionTotal + salaryTotal + sessionsEarnings;

    if (
      unsettledPayments.length === 0 &&
      salaryTotal === 0 &&
      sessionsCount === 0
    ) {
      throw new BadRequestException('لا توجد مستحقات غير مسواة لهذا المدرب');
    }

    const now = new Date();
    const settlement = await this.prisma.$transaction(async (tx) => {
      const created = await tx.coachSettlement.create({
        data: {
          coachId,
          coachTrackId: isBaseOnly ? null : params.trackId ?? null,
          commissionTotal,
          salaryTotal,
          totalPaidToCoach,
          paymentsCount: unsettledPayments.length,
          sessionsCount,
          periodFrom: params.from,
          periodTo: params.to,
          settledById: actorId,
          settledAt: now,
          notes:
            params.notes ||
            (compType === 'PER_SESSION'
              ? `تسوية ${sessionsCount} سيشن${track ? ` (${track.nameAr})` : ''}`
              : track
                ? `تسوية برنامج: ${track.nameAr}`
                : undefined),
        },
      });

      if (unsettledPayments.length > 0) {
        await tx.payment.updateMany({
          where: { id: { in: unsettledPayments.map((p) => p.id) } },
          data: { settledAt: now, settlementId: created.id },
        });
      }

      if (compType === 'PER_SESSION') {
        if (track) {
          await tx.coachTrack.update({
            where: { id: track.id },
            data: { unsettledSessionsCount: 0 },
          });
        } else {
          await tx.coach.update({
            where: { id: coachId },
            data: { unsettledSessionsCount: 0 },
          });
        }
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

  async undoSettlement(
    coachId: string,
    settlementId: string,
    actorId: string,
  ) {
    const settlement = await this.prisma.coachSettlement.findFirst({
      where: { id: settlementId, coachId },
    });
    if (!settlement) {
      throw new NotFoundException('التسوية غير موجودة');
    }

    let sessionsToRestore = settlement.sessionsCount ?? 0;
    if (sessionsToRestore === 0 && settlement.notes) {
      const match = /^تسوية (\d+) سيشن/.exec(settlement.notes);
      if (match) sessionsToRestore = Number(match[1]);
    }

    const restoredPayments = await this.prisma.$transaction(async (tx) => {
      const updatedPayments = await tx.payment.updateMany({
        where: { settlementId: settlement.id },
        data: { settledAt: null, settlementId: null },
      });

      if (sessionsToRestore > 0) {
        if (settlement.coachTrackId) {
          await tx.coachTrack.update({
            where: { id: settlement.coachTrackId },
            data: { unsettledSessionsCount: { increment: sessionsToRestore } },
          });
        } else {
          await tx.coach.update({
            where: { id: coachId },
            data: { unsettledSessionsCount: { increment: sessionsToRestore } },
          });
        }
      }

      await tx.coachSettlement.delete({ where: { id: settlement.id } });
      return updatedPayments.count;
    });

    await this.audit.log({
      userId: actorId,
      action: 'COACH_SETTLEMENT_UNDONE',
      entityType: 'CoachSettlement',
      entityId: settlement.id,
      metadata: {
        coachId,
        coachTrackId: settlement.coachTrackId,
        totalPaidToCoach: Number(settlement.totalPaidToCoach),
        restoredPaymentsCount: restoredPayments,
        restoredSessionsCount: sessionsToRestore,
      },
    });

    return {
      undone: true,
      settlementId: settlement.id,
      restoredPaymentsCount: restoredPayments,
      restoredSessionsCount: sessionsToRestore,
    };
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
