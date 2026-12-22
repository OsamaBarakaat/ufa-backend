import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import {
  getCairoDayBounds,
  getCairoTodayYmd,
  isSameCairoDay,
} from '../../common/utils/cairo-time.util';
import {
  buildPaginatedResult,
  PaginationParams,
} from '../../common/utils/pagination.util';

const YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const CHECKIN_ITEM_INCLUDE = {
  allocation: {
    include: {
      coach: { select: { id: true, nameAr: true, nameEn: true } },
      coachTrack: { select: { id: true, nameAr: true, nameEn: true } },
    },
  },
  trainee: {
    select: {
      id: true,
      code: true,
      fullName: true,
      phone: true,
      discipline: true,
      coach: { select: { id: true, nameAr: true, nameEn: true } },
    },
  },
  subscription: {
    select: {
      id: true,
      remainingSessions: true,
      totalSessions: true,
      remainingBalance: true,
    },
  },
  recordedBy: {
    select: { id: true, fullName: true, fullNameAr: true },
  },
};

@Injectable()
export class CheckInsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async searchForCheckIn(q: string) {
    const query = q.trim();
    if (!query) return [];
    return this.prisma.trainee.findMany({
      where: {
        OR: [
          { code: { equals: query, mode: 'insensitive' } },
          { phone: { contains: query } },
          { fullName: { contains: query, mode: 'insensitive' } },
        ],
      },
      include: {
        coach: { select: { id: true, nameEn: true, nameAr: true } },
        subscriptions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            package: { select: { nameEn: true, nameAr: true } },
            allocations: {
              include: {
                coach: { select: { id: true, nameEn: true, nameAr: true } },
                coachTrack: { select: { id: true, nameAr: true, nameEn: true } },
              },
            },
          },
        },
      },
      take: 10,
    });
  }

  async checkIn(
    identifier: string,
    actorId: string,
    notes?: string,
    allocationId?: string,
  ) {
    const trainee = await this.prisma.trainee.findFirst({
      where: {
        OR: [
          { id: identifier },
          { code: { equals: identifier.trim(), mode: 'insensitive' } },
          { phone: identifier.trim() },
        ],
      },
      include: {
        coach: { select: { id: true, nameEn: true, nameAr: true } },
        subscriptions: {
          where: { status: { in: ['ACTIVE', 'FROZEN'] } },
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            allocations: {
              include: {
                coach: { select: { id: true, nameAr: true, nameEn: true } },
                coachTrack: { select: { id: true, nameAr: true } },
              },
            },
          },
        },
      },
    });

    if (!trainee) throw new NotFoundException('المتدرب غير موجود');

    const sub = trainee.subscriptions[0];
    if (!sub) {
      throw new BadRequestException('لا يوجد اشتراك نشط لهذا المتدرب');
    }
    if (sub.status === 'FROZEN') {
      throw new BadRequestException('الاشتراك مجمد حالياً — يرجى فك التجميد أولاً');
    }

    const now = new Date();
    if (sub.expiresAt < now) {
      await this.prisma.subscription.update({
        where: { id: sub.id },
        data: { status: 'EXPIRED' },
      });
      throw new BadRequestException('انتهت مدة الاشتراك');
    }

    if (sub.remainingSessions <= 0) {
      await this.prisma.subscription.update({
        where: { id: sub.id },
        data: { status: 'COMPLETED' },
      });
      throw new BadRequestException('تم استهلاك جميع حصص الاشتراك');
    }

    let targetAllocation = allocationId
      ? sub.allocations.find((a) => a.id === allocationId)
      : undefined;

    if (allocationId && !targetAllocation) {
      throw new BadRequestException('حصة الكابتن المختارة غير موجودة في هذا الاشتراك');
    }

    if (sub.allocations.length > 0 && !targetAllocation) {
      const available = sub.allocations.filter((a) => a.remainingSessions > 0);
      if (available.length === 1) {
        targetAllocation = available[0];
      } else if (available.length > 1) {
        throw new BadRequestException(
          'هذا الاشتراك مقسم بين أكثر من مدرب — يرجى تحديد الكابتن الذي سيتم خصم الحصة من رصيده',
        );
      } else {
        throw new BadRequestException('تم استهلاك جميع حصص المدربين في هذا الاشتراك');
      }
    }

    if (targetAllocation && targetAllocation.remainingSessions <= 0) {
      throw new BadRequestException(
        `انتهت حصص كابتن ${targetAllocation.coach.nameAr} في هذا الاشتراك`,
      );
    }

    const nextRemaining = sub.remainingSessions - 1;
    const nextStatus = nextRemaining === 0 ? 'COMPLETED' : 'ACTIVE';

    const [checkIn, updatedSub] = await this.prisma.$transaction(async (tx) => {
      const created = await tx.checkIn.create({
        data: {
          traineeId: trainee.id,
          subscriptionId: sub.id,
          allocationId: targetAllocation?.id ?? null,
          recordedById: actorId,
          notes,
        },
      });

      if (targetAllocation) {
        await tx.subscriptionCoachAllocation.update({
          where: { id: targetAllocation.id },
          data: { remainingSessions: targetAllocation.remainingSessions - 1 },
        });
      }

      const updated = await tx.subscription.update({
        where: { id: sub.id },
        data: {
          remainingSessions: nextRemaining,
          status: nextStatus,
        },
      });

      return [created, updated] as const;
    });

    return {
      checkIn,
      deductedFromCoach: targetAllocation?.coach ?? null,
      trainee: {
        id: trainee.id,
        code: trainee.code,
        fullName: trainee.fullName,
        phone: trainee.phone,
        coach: trainee.coach,
      },
      subscription: updatedSub,
      alerts: {
        hasUnpaidBalance: Number(updatedSub.remainingBalance) > 0,
        remainingBalance: Number(updatedSub.remainingBalance),
        lowSessions: updatedSub.remainingSessions <= 2,
      },
    };
  }

  async getTodayCheckIns() {
    const todayYmd = getCairoTodayYmd();
    const { start, end } = getCairoDayBounds(todayYmd);

    const items = await this.prisma.checkIn.findMany({
      where: {
        checkedInAt: { gte: start, lte: end },
      },
      include: CHECKIN_ITEM_INCLUDE,
      orderBy: { checkedInAt: 'desc' },
    });

    return {
      date: todayYmd,
      totalCount: items.length,
      items,
    };
  }

  async undoCheckIn(checkInId: string, actorId: string) {
    const existing = await this.prisma.checkIn.findUnique({
      where: { id: checkInId },
      include: {
        trainee: { select: { id: true, fullName: true, code: true } },
        subscription: true,
        allocation: true,
      },
    });

    if (!existing) {
      throw new NotFoundException('سجل الحضور غير موجود');
    }

    if (!isSameCairoDay(existing.checkedInAt, new Date())) {
      throw new BadRequestException(
        'يمكن إلغاء الحضور لعمليات اليوم الحالي فقط (قبل منتصف الليل)',
      );
    }

    const now = new Date();
    const sub = existing.subscription;
    const nextRemaining = sub.remainingSessions + 1;
    const nextStatus =
      sub.status === 'COMPLETED' && nextRemaining > 0 && sub.expiresAt >= now
        ? 'ACTIVE'
        : sub.status;

    const updatedSub = await this.prisma.$transaction(async (tx) => {
      await tx.checkIn.delete({ where: { id: existing.id } });

      if (existing.allocationId && existing.allocation) {
        await tx.subscriptionCoachAllocation.update({
          where: { id: existing.allocationId },
          data: {
            remainingSessions: existing.allocation.remainingSessions + 1,
          },
        });
      }

      return tx.subscription.update({
        where: { id: sub.id },
        data: {
          remainingSessions: nextRemaining,
          status: nextStatus,
        },
      });
    });

    await this.audit.log({
      userId: actorId,
      action: 'CHECKIN_UNDONE',
      entityType: 'CheckIn',
      entityId: existing.id,
      metadata: {
        traineeId: existing.traineeId,
        traineeName: existing.trainee.fullName,
        traineeCode: existing.trainee.code,
        subscriptionId: existing.subscriptionId,
        allocationId: existing.allocationId,
        checkedInAt: existing.checkedInAt.toISOString(),
        newRemainingSessions: updatedSub.remainingSessions,
      },
    });

    return {
      undone: true,
      traineeName: existing.trainee.fullName,
      remainingSessions: updatedSub.remainingSessions,
    };
  }

  async getHistory(params: {
    date?: string;
    from?: string;
    to?: string;
    q?: string;
    coachId?: string;
    discipline?: string;
    pagination?: PaginationParams | null;
  }) {
    const todayYmd = getCairoTodayYmd();
    let fromYmd = params.date?.trim() || params.from?.trim() || '';
    let toYmd = params.date?.trim() || params.to?.trim() || '';

    if (!fromYmd && !toYmd) {
      fromYmd = `${todayYmd.slice(0, 7)}-01`;
      toYmd = todayYmd;
    } else if (fromYmd && !toYmd) {
      toYmd = fromYmd;
    } else if (!fromYmd && toYmd) {
      fromYmd = toYmd;
    }

    if (!YMD_REGEX.test(fromYmd) || !YMD_REGEX.test(toYmd)) {
      throw new BadRequestException('صيغة التاريخ غير صحيحة (YYYY-MM-DD)');
    }
    if (fromYmd > toYmd) {
      throw new BadRequestException('تاريخ البداية يجب أن يكون قبل أو يساوي تاريخ النهاية');
    }

    const { start } = getCairoDayBounds(fromYmd);
    const { end } = getCairoDayBounds(toYmd);

    const andConditions: Record<string, unknown>[] = [
      { checkedInAt: { gte: start, lte: end } },
    ];

    if (params.q?.trim()) {
      const q = params.q.trim();
      andConditions.push({
        trainee: {
          OR: [
            { fullName: { contains: q, mode: 'insensitive' } },
            { code: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q } },
          ],
        },
      });
    }

    if (params.discipline?.trim()) {
      andConditions.push({
        trainee: { discipline: params.discipline.trim() },
      });
    }

    if (params.coachId?.trim()) {
      const cId = params.coachId.trim();
      andConditions.push({
        OR: [
          { allocation: { coachId: cId } },
          { AND: [{ allocationId: null }, { trainee: { coachId: cId } }] },
          { AND: [{ allocationId: null }, { subscription: { coachId: cId } }] },
        ],
      });
    }

    const where = { AND: andConditions };
    const now = new Date();

    if (!params.pagination) {
      const items = await this.prisma.checkIn.findMany({
        where,
        include: CHECKIN_ITEM_INCLUDE,
        orderBy: { checkedInAt: 'desc' },
      });
      return {
        from: fromYmd,
        to: toYmd,
        totalCount: items.length,
        items: items.map((item) => ({
          ...item,
          isToday: isSameCairoDay(item.checkedInAt, now),
        })),
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.checkIn.findMany({
        where,
        include: CHECKIN_ITEM_INCLUDE,
        orderBy: { checkedInAt: 'desc' },
        skip: params.pagination.skip,
        take: params.pagination.take,
      }),
      this.prisma.checkIn.count({ where }),
    ]);

    return {
      from: fromYmd,
      to: toYmd,
      ...buildPaginatedResult(
        items.map((item) => ({
          ...item,
          isToday: isSameCairoDay(item.checkedInAt, now),
        })),
        total,
        params.pagination,
      ),
    };
  }

  recentCheckIns() {
    return this.prisma.checkIn.findMany({
      include: CHECKIN_ITEM_INCLUDE,
      orderBy: { checkedInAt: 'desc' },
      take: 25,
    });
  }
}
