import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CoachCompensationType, Discipline, Prisma } from '@prisma/client';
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
      discipline: Discipline;
      compensationType?: CoachCompensationType;
      commissionPercent?: number;
      monthlySalary?: number;
      showOnWebsite?: boolean;
      websiteOrder?: number;
      isFounder?: boolean;
      websiteTitleEn: string;
      websiteTitleAr: string;
      bioEn?: string;
      bioAr?: string;
      imageUrl?: string;
    },
    actorId: string,
  ) {
    const coach = await this.prisma.coach.create({
      data: {
        slug: dto.slug,
        nameEn: dto.nameEn,
        nameAr: dto.nameAr,
        phone: dto.phone,
        discipline: dto.discipline,
        compensationType: dto.compensationType ?? 'COMMISSION',
        commissionPercent: dto.commissionPercent ?? 50,
        monthlySalary: dto.monthlySalary ?? 0,
        showOnWebsite: dto.showOnWebsite ?? true,
        websiteOrder: dto.websiteOrder ?? 0,
        isFounder: dto.isFounder ?? false,
        websiteTitleEn: dto.websiteTitleEn,
        websiteTitleAr: dto.websiteTitleAr,
        bioEn: dto.bioEn,
        bioAr: dto.bioAr,
        imageUrl: dto.imageUrl,
      },
    });

    await this.audit.log({
      userId: actorId,
      action: 'COACH_CREATED',
      entityType: 'Coach',
      entityId: coach.id,
      metadata: {
        nameEn: coach.nameEn,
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
      discipline: Discipline;
      compensationType: CoachCompensationType;
      commissionPercent: number;
      monthlySalary: number;
      isActive: boolean;
      showOnWebsite: boolean;
      websiteOrder: number;
      isFounder: boolean;
      websiteTitleEn: string;
      websiteTitleAr: string;
      bioEn: string;
      bioAr: string;
      imageUrl: string;
      specialtiesJson: Record<string, unknown>;
      credentialsJson: Record<string, unknown>;
    }>,
    actorId: string,
  ) {
    const existing = await this.prisma.coach.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('المدرب غير موجود');

    const updated = await this.prisma.coach.update({
      where: { id },
      data: {
        ...dto,
        specialtiesJson: dto.specialtiesJson as Prisma.InputJsonValue | undefined,
        credentialsJson: dto.credentialsJson as Prisma.InputJsonValue | undefined,
      },
    });

    await this.audit.log({
      userId: actorId,
      action: 'COACH_UPDATED',
      entityType: 'Coach',
      entityId: id,
    });

    return updated;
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

    const [payments, settlements] = await Promise.all([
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
    ]);

    const totalCollected = payments.reduce(
      (sum, p) => sum + Number(p.amountPaid),
      0,
    );
    const coachShareTotal = payments.reduce(
      (sum, p) => sum + Number(p.coachCommissionAmount),
      0,
    );
    const unsettledShareTotal = payments
      .filter((p) => !p.settledAt)
      .reduce((sum, p) => sum + Number(p.coachCommissionAmount), 0);
    const academyShareTotal = payments.reduce(
      (sum, p) => sum + Number(p.academyShareAmount),
      0,
    );

    return {
      coach: {
        id: coach.id,
        nameEn: coach.nameEn,
        nameAr: coach.nameAr,
        discipline: coach.discipline,
        compensationType: coach.compensationType,
        commissionPercent: Number(coach.commissionPercent),
        monthlySalary: Number(coach.monthlySalary),
      },
      period: { from, to },
      summary: {
        paymentsCount: payments.length,
        unsettledCount: payments.filter((p) => !p.settledAt).length,
        totalCollected,
        coachShareTotal,
        unsettledShareTotal,
        academyShareTotal,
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
