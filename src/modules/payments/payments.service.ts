import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentMethod } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async recordPayment(
    dto: {
      subscriptionId: string;
      amountPaid: number;
      paymentMethod: PaymentMethod;
      notes?: string;
    },
    actorId: string,
  ) {
    if (dto.amountPaid <= 0) {
      throw new BadRequestException('المبلغ المدفوع يجب أن يكون أكبر من صفر');
    }

    const sub = await this.prisma.subscription.findUnique({
      where: { id: dto.subscriptionId },
    });
    if (!sub) throw new NotFoundException('الاشتراك غير موجود');

    const remaining = Number(sub.remainingBalance);
    if (dto.amountPaid > remaining) {
      throw new BadRequestException(
        `المبلغ المدفوع أكبر من المتبقي (${remaining} ج.م)`,
      );
    }

    const commissionPercent =
      sub.ownershipType === 'COACH_AFFILIATED'
        ? Number(sub.commissionPercent)
        : 0;
    const coachCommissionAmount = Number(
      ((dto.amountPaid * commissionPercent) / 100).toFixed(2),
    );
    const academyShareAmount = Number(
      (dto.amountPaid - coachCommissionAmount).toFixed(2),
    );

    const [payment] = await this.prisma.$transaction([
      this.prisma.payment.create({
        data: {
          receiptNumber: `REC-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          subscriptionId: sub.id,
          coachId: sub.coachId,
          coachTrackId: sub.coachTrackId,
          amountPaid: dto.amountPaid,
          paymentMethod: dto.paymentMethod,
          coachCommissionAmount,
          academyShareAmount,
          recordedById: actorId,
          notes: dto.notes,
        },
      }),
      this.prisma.subscription.update({
        where: { id: sub.id },
        data: {
          totalPaid: Number(sub.totalPaid) + dto.amountPaid,
          remainingBalance: remaining - dto.amountPaid,
        },
      }),
    ]);

    await this.audit.log({
      userId: actorId,
      action: 'PAYMENT_RECORDED',
      entityType: 'Payment',
      entityId: payment.id,
      metadata: {
        subscriptionId: sub.id,
        amountPaid: dto.amountPaid,
        method: dto.paymentMethod,
        coachCommissionAmount,
      },
    });

    return payment;
  }

  listRecent() {
    return this.prisma.payment.findMany({
      include: {
        coach: { select: { id: true, nameAr: true } },
        subscription: {
          include: {
            trainee: { select: { id: true, code: true, fullName: true } },
          },
        },
      },
      orderBy: { paidAt: 'desc' },
      take: 50,
    });
  }
}
