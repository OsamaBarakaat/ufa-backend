import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Discipline,
  OwnershipType,
  PaymentMethod,
  SubscriptionStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';

@Injectable()
export class TraineesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: string | undefined, caller: AuthenticatedUser) {
    const andConditions: Record<string, unknown>[] = [];

    // Strict coach-scoping: match primary coach OR any subscription with that coach
    if (caller.systemKey === 'COACH') {
      if (!caller.coachId) throw new ForbiddenException('غير مرتبط بملف مدرب');
      andConditions.push({
        OR: [
          { coachId: caller.coachId },
          { subscriptions: { some: { coachId: caller.coachId } } },
        ],
      });
    }

    if (query?.trim()) {
      const q = query.trim();
      andConditions.push({
        OR: [
          { fullName: { contains: q, mode: 'insensitive' } },
          { phone: { contains: q } },
          { code: { contains: q, mode: 'insensitive' } },
        ],
      });
    }

    return this.prisma.trainee.findMany({
      where: andConditions.length > 0 ? { AND: andConditions } : {},
      include: {
        coach: { select: { id: true, nameEn: true, nameAr: true } },
        subscriptions: {
          orderBy: { createdAt: 'desc' },
          include: {
            package: { select: { nameEn: true, nameAr: true } },
            coach: { select: { id: true, nameEn: true, nameAr: true } },
            coachTrack: { select: { id: true, nameAr: true, nameEn: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, caller: AuthenticatedUser) {
    const trainee = await this.prisma.trainee.findUnique({
      where: { id },
      include: {
        coach: true,
        subscriptions: {
          orderBy: { createdAt: 'desc' },
          include: {
            package: true,
            coach: { select: { id: true, nameEn: true, nameAr: true } },
            payments: { orderBy: { paidAt: 'desc' } },
            freezes: { orderBy: { frozenAt: 'desc' } },
          },
        },
        checkIns: { orderBy: { checkedInAt: 'desc' }, take: 25 },
      },
    });

    if (!trainee) throw new NotFoundException('المتدرب غير موجود');
    if (caller.systemKey === 'COACH') {
      const hasSubWithCoach = trainee.subscriptions.some(
        (s) => s.coachId === caller.coachId,
      );
      if (trainee.coachId !== caller.coachId && !hasSubWithCoach) {
        throw new ForbiddenException('لا يمكنك عرض متدرب غير تابع لك');
      }
    }
    return trainee;
  }

  async create(
    dto: {
      fullName: string;
      phone: string;
      whatsappPhone?: string;
      discipline: Discipline;
      ownershipType: OwnershipType;
      coachId?: string;
      notes?: string;
      healthNotes?: string;
      subscription?: {
        ownershipType?: OwnershipType;
        coachId?: string;
        coachTrackId?: string;
        totalSessions: number;
        durationDays?: number;
        startDate?: string;
        expiresAt?: string;
        packagePrice: number;
        discountAmount?: number;
        initialPaidAmount?: number;
        paymentMethod?: PaymentMethod;
        notes?: string;
      };
    },
    actorId: string,
  ) {
    const cleanPhone = dto.phone.trim();
    const existingPhone = await this.prisma.trainee.findUnique({
      where: { phone: cleanPhone },
      select: { id: true, fullName: true },
    });
    if (existingPhone) {
      throw new BadRequestException(
        `رقم الهاتف مسجل بالفعل للمتدرب: ${existingPhone.fullName}`,
      );
    }

    if (dto.ownershipType === 'COACH_AFFILIATED' && !dto.coachId) {
      throw new BadRequestException('يجب اختيار المدرب للمتدرب التابع لمدرب');
    }

    const subInput = dto.subscription;
    let subOwnership: OwnershipType = dto.ownershipType;
    let subCoachId: string | null = null;
    let subTrackId: string | null = null;
    let commissionPercent = 0;
    let startDate = new Date();
    let expiresAt = new Date();

    if (subInput) {
      subOwnership = subInput.ownershipType ?? dto.ownershipType;
      subCoachId =
        subOwnership === 'COACH_AFFILIATED'
          ? subInput.coachId ?? dto.coachId ?? null
          : null;
      if (subOwnership === 'COACH_AFFILIATED' && !subCoachId) {
        throw new BadRequestException('يجب اختيار الكابتن للاشتراك');
      }

      const subCoach = subCoachId
        ? await this.prisma.coach.findUnique({ where: { id: subCoachId } })
        : null;
      const subTrack =
        subOwnership === 'COACH_AFFILIATED' && subInput.coachTrackId
          ? await this.prisma.coachTrack.findFirst({
              where: { id: subInput.coachTrackId, coachId: subCoachId ?? undefined },
            })
          : null;
      subTrackId = subTrack?.id ?? null;

      const compType = subTrack
        ? subTrack.compensationType
        : subCoach?.compensationType;
      const rawCommission = subTrack
        ? Number(subTrack.commissionPercent)
        : Number(subCoach?.commissionPercent ?? 0);
      commissionPercent =
        subOwnership === 'COACH_AFFILIATED' &&
        subCoach &&
        compType !== 'SALARY' &&
        compType !== 'PER_SESSION'
          ? rawCommission
          : 0;

      startDate = subInput.startDate
        ? new Date(subInput.startDate)
        : new Date();
      expiresAt = subInput.expiresAt
        ? new Date(subInput.expiresAt)
        : (() => {
            const d = new Date(startDate);
            d.setDate(d.getDate() + (subInput.durationDays ?? 30));
            return d;
          })();
      if (expiresAt < startDate) {
        throw new BadRequestException(
          'تاريخ نهاية الاشتراك يجب أن يكون بعد أو يساوي تاريخ البداية',
        );
      }
    }

    // Numeric-only 6-digit trainee code
    const code = String(Math.floor(100000 + Math.random() * 900000));

    const result = await this.prisma.$transaction(async (tx) => {
      const trainee = await tx.trainee.create({
        data: {
          code,
          fullName: dto.fullName.trim(),
          phone: cleanPhone,
          whatsappPhone: dto.whatsappPhone?.trim() || cleanPhone,
          discipline: dto.discipline,
          ownershipType: dto.ownershipType,
          coachId:
            dto.ownershipType === 'COACH_AFFILIATED' ? dto.coachId : null,
          notes: dto.notes?.trim() || null,
          healthNotes: dto.healthNotes?.trim() || null,
        },
        include: {
          coach: { select: { id: true, nameEn: true, nameAr: true } },
        },
      });

      let createdSubId: string | null = null;
      if (subInput) {
        const discount = subInput.discountAmount ?? 0;
        const netTotal = Math.max(0, subInput.packagePrice - discount);
        const initialPaid = Math.min(
          netTotal,
          Math.max(0, subInput.initialPaidAmount ?? 0),
        );
        const remainingBalance = Math.max(0, netTotal - initialPaid);

        const subscription = await tx.subscription.create({
          data: {
            traineeId: trainee.id,
            ownershipType: subOwnership,
            coachId: subCoachId,
            coachTrackId: subTrackId,
            commissionPercent,
            totalSessions: subInput.totalSessions,
            remainingSessions: subInput.totalSessions,
            startDate,
            expiresAt,
            status: SubscriptionStatus.ACTIVE,
            packagePrice: subInput.packagePrice,
            discountAmount: discount,
            netTotal,
            totalPaid: initialPaid,
            remainingBalance,
          },
        });
        createdSubId = subscription.id;

        if (initialPaid > 0) {
          const coachShare = Number(
            ((initialPaid * commissionPercent) / 100).toFixed(2),
          );
          const academyShare = Number((initialPaid - coachShare).toFixed(2));
          await tx.payment.create({
            data: {
              receiptNumber: `REC-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
              subscriptionId: subscription.id,
              coachId: subCoachId,
              coachTrackId: subTrackId,
              amountPaid: initialPaid,
              paymentMethod: subInput.paymentMethod ?? PaymentMethod.CASH,
              coachCommissionAmount: coachShare,
              academyShareAmount: academyShare,
              recordedById: actorId,
              notes: subInput.notes?.trim() || 'دفعة اشتراك مبدئية',
            },
          });
        }
      }

      const fullTrainee = await tx.trainee.findUnique({
        where: { id: trainee.id },
        include: {
          coach: { select: { id: true, nameEn: true, nameAr: true } },
          subscriptions: {
            orderBy: { createdAt: 'desc' },
            include: {
              package: { select: { nameEn: true, nameAr: true } },
              coach: { select: { id: true, nameEn: true, nameAr: true } },
            },
          },
        },
      });

      return { trainee: fullTrainee ?? trainee, createdSubId };
    });

    await this.audit.log({
      userId: actorId,
      action: 'TRAINEE_CREATED',
      entityType: 'Trainee',
      entityId: result.trainee.id,
      metadata: {
        code: result.trainee.code,
        ownershipType: dto.ownershipType,
        hasInitialSubscription: Boolean(subInput),
      },
    });

    if (result.createdSubId) {
      await this.audit.log({
        userId: actorId,
        action: 'SUBSCRIPTION_CREATED',
        entityType: 'Subscription',
        entityId: result.createdSubId,
        metadata: {
          traineeId: result.trainee.id,
          packagePrice: subInput?.packagePrice,
          initialPaid: subInput?.initialPaidAmount,
        },
      });
    }

    return result.trainee;
  }

  async update(
    id: string,
    dto: {
      fullName?: string;
      phone?: string;
      whatsappPhone?: string | null;
      discipline?: Discipline;
      notes?: string | null;
      healthNotes?: string | null;
    },
    actorId: string,
  ) {
    const existing = await this.prisma.trainee.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('المتدرب غير موجود');

    if (dto.phone !== undefined) {
      const cleanPhone = dto.phone.trim();
      const dup = await this.prisma.trainee.findFirst({
        where: { phone: cleanPhone, id: { not: id } },
      });
      if (dup) {
        throw new BadRequestException(
          `رقم الهاتف مسجل بالفعل للمتدرب: ${dup.fullName}`,
        );
      }
    }

    const updated = await this.prisma.trainee.update({
      where: { id },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        ...(dto.whatsappPhone !== undefined
          ? { whatsappPhone: dto.whatsappPhone?.trim() || null }
          : {}),
        ...(dto.discipline !== undefined ? { discipline: dto.discipline } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
        ...(dto.healthNotes !== undefined
          ? { healthNotes: dto.healthNotes?.trim() || null }
          : {}),
      },
      include: {
        coach: { select: { id: true, nameEn: true, nameAr: true } },
        subscriptions: {
          orderBy: { createdAt: 'desc' },
          include: {
            package: { select: { nameEn: true, nameAr: true } },
            coach: { select: { id: true, nameEn: true, nameAr: true } },
            coachTrack: { select: { id: true, nameAr: true, nameEn: true } },
          },
        },
      },
    });

    await this.audit.log({
      userId: actorId,
      action: 'TRAINEE_UPDATED',
      entityType: 'Trainee',
      entityId: id,
      metadata: {
        fullName: updated.fullName,
        hasHealthNotes: Boolean(updated.healthNotes),
      },
    });

    return updated;
  }
}
