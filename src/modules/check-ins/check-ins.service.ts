import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class CheckInsService {
  constructor(private readonly prisma: PrismaService) {}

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
    restrictToCoachId?: string,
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
    const hasCoachAllocation = sub?.allocations.some(
      (a) => a.coachId === restrictToCoachId,
    );
    if (
      restrictToCoachId &&
      trainee.coachId !== restrictToCoachId &&
      sub?.coachId !== restrictToCoachId &&
      !hasCoachAllocation
    ) {
      throw new ForbiddenException('يمكنك تسجيل حضور متدربينك فقط');
    }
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
      const available = sub.allocations.filter((a) =>
        restrictToCoachId
          ? a.coachId === restrictToCoachId && a.remainingSessions > 0
          : a.remainingSessions > 0,
      );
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

  recentCheckIns() {
    return this.prisma.checkIn.findMany({
      include: {
        allocation: {
          include: {
            coach: { select: { id: true, nameAr: true } },
            coachTrack: { select: { id: true, nameAr: true } },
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
          select: { remainingSessions: true, remainingBalance: true },
        },
      },
      orderBy: { checkedInAt: 'desc' },
      take: 25,
    });
  }
}
