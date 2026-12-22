import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentMethod, OwnershipType, SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import {
  buildPaginatedResult,
  PaginationParams,
} from '../../common/utils/pagination.util';
import {
  ResolvedAllocation,
  resolveSplitAllocations,
  splitAmountByAllocations,
  SplitAllocationInput,
} from '../../common/utils/allocations.util';

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  listPackages() {
    return this.prisma.package.findMany({
      include: { program: { select: { id: true, nameEn: true, nameAr: true } } },
      orderBy: { priceEgp: 'asc' },
    });
  }

  createPackage(dto: {
    nameEn: string;
    nameAr: string;
    programId?: string;
    sessionCount: number;
    durationDays: number;
    priceEgp: number;
  }) {
    return this.prisma.package.create({ data: dto });
  }

  async createSubscription(
    dto: {
      traineeId: string;
      packageId?: string;
      ownershipType?: OwnershipType;
      coachId?: string;
      coachTrackId?: string;
      allocations?: SplitAllocationInput[];
      totalSessions: number;
      durationDays?: number;
      startDate?: string;
      expiresAt?: string;
      packagePrice: number;
      discountAmount?: number;
      initialPaidAmount?: number;
      paymentMethod?: PaymentMethod;
      notes?: string;
    },
    actorId: string,
  ) {
    const trainee = await this.prisma.trainee.findUnique({
      where: { id: dto.traineeId },
      include: { coach: true },
    });
    if (!trainee) throw new NotFoundException('المتدرب غير موجود');

    const hasSplit = Boolean(dto.allocations && dto.allocations.length > 0);
    let resolvedAllocations: ResolvedAllocation[] = [];
    let effectiveOwnership = dto.ownershipType ?? trainee.ownershipType;
    let effectiveCoachId: string | null = null;
    let effectiveTrackId: string | null = null;
    let commissionPercent = 0;

    if (hasSplit) {
      resolvedAllocations = await resolveSplitAllocations(
        this.prisma,
        dto.allocations!,
        dto.totalSessions,
      );
      effectiveOwnership = OwnershipType.COACH_AFFILIATED;
      effectiveCoachId = resolvedAllocations[0]?.coachId ?? null;
      effectiveTrackId = resolvedAllocations[0]?.coachTrackId ?? null;
    } else {
      effectiveCoachId =
        effectiveOwnership === 'COACH_AFFILIATED'
          ? dto.coachId ?? trainee.coachId
          : null;

      if (effectiveOwnership === 'COACH_AFFILIATED' && !effectiveCoachId) {
        throw new BadRequestException('يجب اختيار الكابتن لهذا الاشتراك');
      }

      const effectiveCoach = effectiveCoachId
        ? await this.prisma.coach.findUnique({ where: { id: effectiveCoachId } })
        : null;
      const effectiveTrack =
        effectiveOwnership === 'COACH_AFFILIATED' && dto.coachTrackId
          ? await this.prisma.coachTrack.findFirst({
              where: { id: dto.coachTrackId, coachId: effectiveCoachId ?? undefined },
            })
          : null;
      effectiveTrackId = effectiveTrack?.id ?? null;

      const compType = effectiveTrack
        ? effectiveTrack.compensationType
        : effectiveCoach?.compensationType;
      const rawCommission = effectiveTrack
        ? Number(effectiveTrack.commissionPercent)
        : Number(effectiveCoach?.commissionPercent ?? 0);
      commissionPercent =
        effectiveOwnership === 'COACH_AFFILIATED' &&
        effectiveCoach &&
        compType !== 'SALARY' &&
        compType !== 'PER_SESSION'
          ? rawCommission
          : 0;
    }

    const discount = dto.discountAmount ?? 0;
    const netTotal = Math.max(0, dto.packagePrice - discount);
    const initialPaid = Math.min(netTotal, Math.max(0, dto.initialPaidAmount ?? 0));
    const remainingBalance = Math.max(0, netTotal - initialPaid);

    const startDate = dto.startDate ? new Date(dto.startDate) : new Date();
    const expiresAt = dto.expiresAt
      ? new Date(dto.expiresAt)
      : (() => {
          const d = new Date(startDate);
          d.setDate(d.getDate() + (dto.durationDays ?? 30));
          return d;
        })();
    if (expiresAt < startDate) {
      throw new BadRequestException('تاريخ نهاية الاشتراك يجب أن يكون بعد أو يساوي تاريخ البداية');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const subscription = await tx.subscription.create({
        data: {
          traineeId: trainee.id,
          packageId: dto.packageId,
          ownershipType: effectiveOwnership,
          coachId: effectiveCoachId,
          coachTrackId: effectiveTrackId,
          commissionPercent,
          totalSessions: dto.totalSessions,
          remainingSessions: dto.totalSessions,
          startDate,
          expiresAt,
          status: SubscriptionStatus.ACTIVE,
          packagePrice: dto.packagePrice,
          discountAmount: discount,
          netTotal,
          totalPaid: initialPaid,
          remainingBalance,
          ...(resolvedAllocations.length > 0
            ? {
                allocations: {
                  create: resolvedAllocations.map((a) => ({
                    coachId: a.coachId,
                    coachTrackId: a.coachTrackId,
                    allocatedSessions: a.allocatedSessions,
                    remainingSessions: a.remainingSessions,
                    commissionPercent: a.commissionPercent,
                  })),
                },
              }
            : {}),
        },
      });

      if (initialPaid > 0) {
        if (resolvedAllocations.length > 0) {
          const parts = splitAmountByAllocations(initialPaid, resolvedAllocations);
          const baseReceipt = `REC-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
          for (let i = 0; i < resolvedAllocations.length; i++) {
            const alloc = resolvedAllocations[i];
            const partAmount = parts[i];
            if (partAmount <= 0) continue;
            const coachShare = Number(
              ((partAmount * alloc.commissionPercent) / 100).toFixed(2),
            );
            const academyShare = Number((partAmount - coachShare).toFixed(2));
            await tx.payment.create({
              data: {
                receiptNumber: `${baseReceipt}-${i + 1}`,
                subscriptionId: subscription.id,
                coachId: alloc.coachId,
                coachTrackId: alloc.coachTrackId,
                amountPaid: partAmount,
                paymentMethod: dto.paymentMethod ?? PaymentMethod.CASH,
                coachCommissionAmount: coachShare,
                academyShareAmount: academyShare,
                recordedById: actorId,
                notes: dto.notes?.trim() || 'دفعة اشتراك مقسمة مبدئية',
              },
            });
          }
        } else {
          const coachShare = Number(
            ((initialPaid * commissionPercent) / 100).toFixed(2),
          );
          const academyShare = Number((initialPaid - coachShare).toFixed(2));
          await tx.payment.create({
            data: {
              receiptNumber: `REC-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
              subscriptionId: subscription.id,
              coachId: effectiveCoachId,
              coachTrackId: effectiveTrackId,
              amountPaid: initialPaid,
              paymentMethod: dto.paymentMethod ?? PaymentMethod.CASH,
              coachCommissionAmount: coachShare,
              academyShareAmount: academyShare,
              recordedById: actorId,
              notes: dto.notes?.trim() || 'دفعة اشتراك مبدئية',
            },
          });
        }
      }

      return subscription;
    });

    await this.audit.log({
      userId: actorId,
      action: 'SUBSCRIPTION_CREATED',
      entityType: 'Subscription',
      entityId: result.id,
      metadata: { traineeId: trainee.id, netTotal, initialPaid },
    });

    return result;
  }

  async freezeSubscription(
    subscriptionId: string,
    days: number,
    reason: string | undefined,
    actorId: string,
  ) {
    if (days <= 0) throw new BadRequestException('عدد أيام التجميد غير صحيح');
    const sub = await this.prisma.subscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!sub) throw new NotFoundException('الاشتراك غير موجود');
    if (sub.status !== 'ACTIVE') {
      throw new BadRequestException('يمكن تجميد الاشتراكات النشطة فقط');
    }

    const newExpiresAt = new Date(sub.expiresAt);
    newExpiresAt.setDate(newExpiresAt.getDate() + days);

    const updated = await this.prisma.$transaction([
      this.prisma.subscriptionFreeze.create({
        data: {
          subscriptionId,
          days,
          reason,
          createdById: actorId,
        },
      }),
      this.prisma.subscription.update({
        where: { id: subscriptionId },
        data: {
          status: 'FROZEN',
          frozenDaysTotal: sub.frozenDaysTotal + days,
          expiresAt: newExpiresAt,
        },
      }),
    ]);

    await this.audit.log({
      userId: actorId,
      action: 'SUBSCRIPTION_FROZEN',
      entityType: 'Subscription',
      entityId: subscriptionId,
      metadata: { days, reason },
    });

    return updated[1];
  }

  async resumeSubscription(subscriptionId: string, actorId: string) {
    const sub = await this.prisma.subscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!sub) throw new NotFoundException('الاشتراك غير موجود');
    if (sub.status !== 'FROZEN') {
      throw new BadRequestException('الاشتراك غير مجمد');
    }

    const updated = await this.prisma.subscription.update({
      where: { id: subscriptionId },
      data: { status: 'ACTIVE' },
    });

    await this.audit.log({
      userId: actorId,
      action: 'SUBSCRIPTION_RESUMED',
      entityType: 'Subscription',
      entityId: subscriptionId,
    });

    return updated;
  }

  /**
   * Expiring Soon: <= 3 days remaining OR <= 2 sessions remaining
   */
  async getExpiringSoon(
    caller: AuthenticatedUser,
    query?: string,
    pagination?: PaginationParams | null,
  ) {
    const threeDaysFromNow = new Date();
    threeDaysFromNow.setDate(threeDaysFromNow.getDate() + 3);

    const andConditions: Record<string, unknown>[] = [
      { status: 'ACTIVE' },
      {
        OR: [
          { expiresAt: { lte: threeDaysFromNow } },
          { remainingSessions: { lte: 2 } },
        ],
      },
    ];

    if (caller.systemKey === 'COACH') {
      if (!caller.coachId) throw new ForbiddenException();
      andConditions.push({ coachId: caller.coachId });
    }

    if (query?.trim()) {
      const q = query.trim();
      andConditions.push({
        trainee: {
          OR: [
            { fullName: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q } },
            { whatsappPhone: { contains: q } },
          ],
        },
      });
    }

    const where = { AND: andConditions };
    const include = {
      trainee: {
        select: {
          id: true,
          code: true,
          fullName: true,
          phone: true,
          whatsappPhone: true,
          discipline: true,
        },
      },
      coach: { select: { id: true, nameEn: true, nameAr: true } },
      package: { select: { nameEn: true, nameAr: true } },
    };

    if (!pagination) {
      return this.prisma.subscription.findMany({
        where,
        include,
        orderBy: { expiresAt: 'asc' },
      });
    }

    const [items, total] = await Promise.all([
      this.prisma.subscription.findMany({
        where,
        include,
        orderBy: { expiresAt: 'asc' },
        skip: pagination.skip,
        take: pagination.take,
      }),
      this.prisma.subscription.count({ where }),
    ]);

    return buildPaginatedResult(items, total, pagination);
  }

  /**
   * Ended / Completed / Expired subscriptions where the trainee has no ACTIVE subscription
   */
  async getEndedSubscriptions(
    caller: AuthenticatedUser,
    query?: string,
    pagination?: PaginationParams | null,
  ) {
    const andConditions: Record<string, unknown>[] = [
      { status: { in: [SubscriptionStatus.COMPLETED, SubscriptionStatus.EXPIRED] } },
      {
        trainee: {
          subscriptions: {
            none: { status: SubscriptionStatus.ACTIVE },
          },
        },
      },
    ];

    if (caller.systemKey === 'COACH') {
      if (!caller.coachId) throw new ForbiddenException();
      andConditions.push({ coachId: caller.coachId });
    }

    if (query?.trim()) {
      const q = query.trim();
      andConditions.push({
        trainee: {
          OR: [
            { fullName: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q } },
            { whatsappPhone: { contains: q } },
          ],
        },
      });
    }

    const rows = await this.prisma.subscription.findMany({
      where: { AND: andConditions },
      include: {
        trainee: {
          select: {
            id: true,
            code: true,
            fullName: true,
            phone: true,
            whatsappPhone: true,
            discipline: true,
          },
        },
        coach: { select: { id: true, nameEn: true, nameAr: true } },
        package: { select: { nameEn: true, nameAr: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    // Deduplicate by traineeId so each trainee appears once (their most recently updated ended sub)
    const seen = new Set<string>();
    const deduped = rows.filter((r) => {
      if (seen.has(r.traineeId)) return false;
      seen.add(r.traineeId);
      return true;
    });

    if (!pagination) return deduped;
    const sliced = deduped.slice(pagination.skip, pagination.skip + pagination.take);
    return buildPaginatedResult(sliced, deduped.length, pagination);
  }

  async adjustRemainingSessions(
    subscriptionId: string,
    delta: number,
    allocationId: string | undefined,
    reason: string | undefined,
    actorId: string,
  ) {
    if (!Number.isInteger(delta) || delta === 0) {
      throw new BadRequestException('قيمة التعديل يجب أن تكون رقماً صحيحاً غير صفري');
    }

    const sub = await this.prisma.subscription.findUnique({
      where: { id: subscriptionId },
      include: {
        trainee: { select: { id: true, fullName: true, code: true } },
        allocations: {
          include: {
            coach: { select: { id: true, nameAr: true } },
          },
        },
      },
    });
    if (!sub) throw new NotFoundException('الاشتراك غير موجود');

    let targetAllocation = allocationId
      ? sub.allocations.find((a) => a.id === allocationId)
      : undefined;

    if (sub.allocations.length > 0 && !targetAllocation) {
      if (sub.allocations.length === 1) {
        targetAllocation = sub.allocations[0];
      } else {
        throw new BadRequestException(
          'هذا الاشتراك مقسم بين أكثر من مدرب — يرجى تحديد الكابتن المراد تعديل حصصه',
        );
      }
    }

    if (allocationId && !targetAllocation) {
      throw new BadRequestException('حصة الكابتن المختارة غير موجودة في هذا الاشتراك');
    }

    if (targetAllocation) {
      const nextAllocRemaining = targetAllocation.remainingSessions + delta;
      if (nextAllocRemaining < 0) {
        throw new BadRequestException(
          `لا يمكن أن يكون رصيد حصص كابتن ${targetAllocation.coach.nameAr} أقل من صفر`,
        );
      }
    }

    const nextRemaining = sub.remainingSessions + delta;
    if (nextRemaining < 0) {
      throw new BadRequestException('لا يمكن أن يكون عدد الحصص المتبقية أقل من صفر');
    }

    const now = new Date();
    let nextStatus = sub.status;
    if (sub.status === SubscriptionStatus.COMPLETED && nextRemaining > 0 && sub.expiresAt >= now) {
      nextStatus = SubscriptionStatus.ACTIVE;
    } else if (sub.status === SubscriptionStatus.ACTIVE && nextRemaining === 0) {
      nextStatus = SubscriptionStatus.COMPLETED;
    }

    const updatedSub = await this.prisma.$transaction(async (tx) => {
      if (targetAllocation) {
        await tx.subscriptionCoachAllocation.update({
          where: { id: targetAllocation.id },
          data: { remainingSessions: targetAllocation.remainingSessions + delta },
        });
      }

      return tx.subscription.update({
        where: { id: sub.id },
        data: {
          remainingSessions: nextRemaining,
          status: nextStatus,
        },
        include: {
          allocations: {
            include: {
              coach: { select: { id: true, nameAr: true, nameEn: true } },
            },
          },
        },
      });
    });

    await this.audit.log({
      userId: actorId,
      action: 'SUBSCRIPTION_SESSIONS_ADJUSTED',
      entityType: 'Subscription',
      entityId: sub.id,
      metadata: {
        traineeId: sub.trainee.id,
        traineeName: sub.trainee.fullName,
        previousRemaining: sub.remainingSessions,
        newRemaining: nextRemaining,
        delta,
        allocationId: targetAllocation?.id ?? null,
        coachName: targetAllocation?.coach.nameAr ?? null,
        reason: reason?.trim() || null,
      },
    });

    return updatedSub;
  }
}
