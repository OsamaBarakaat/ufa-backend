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
          include: { package: { select: { nameEn: true, nameAr: true } } },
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
        },
      },
    });

    if (!trainee) throw new NotFoundException('المتدرب غير موجود');

    const sub = trainee.subscriptions[0];
    if (
      restrictToCoachId &&
      trainee.coachId !== restrictToCoachId &&
      sub?.coachId !== restrictToCoachId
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

    const nextRemaining = sub.remainingSessions - 1;
    const nextStatus = nextRemaining === 0 ? 'COMPLETED' : 'ACTIVE';

    const [checkIn, updatedSub] = await this.prisma.$transaction([
      this.prisma.checkIn.create({
        data: {
          traineeId: trainee.id,
          subscriptionId: sub.id,
          recordedById: actorId,
          notes,
        },
      }),
      this.prisma.subscription.update({
        where: { id: sub.id },
        data: {
          remainingSessions: nextRemaining,
          status: nextStatus,
        },
      }),
    ]);

    return {
      checkIn,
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
