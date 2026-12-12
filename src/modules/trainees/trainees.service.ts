import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Discipline, OwnershipType } from '@prisma/client';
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
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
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
    },
    actorId: string,
  ) {
    if (dto.ownershipType === 'COACH_AFFILIATED' && !dto.coachId) {
      throw new BadRequestException('يجب اختيار المدرب للمتدرب التابع لمدرب');
    }

    // Numeric-only 6-digit trainee code
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const trainee = await this.prisma.trainee.create({
      data: {
        code,
        fullName: dto.fullName,
        phone: dto.phone.trim(),
        whatsappPhone: dto.whatsappPhone?.trim() || dto.phone.trim(),
        discipline: dto.discipline,
        ownershipType: dto.ownershipType,
        coachId:
          dto.ownershipType === 'COACH_AFFILIATED' ? dto.coachId : null,
        notes: dto.notes,
      },
      include: {
        coach: { select: { id: true, nameEn: true, nameAr: true } },
      },
    });

    await this.audit.log({
      userId: actorId,
      action: 'TRAINEE_CREATED',
      entityType: 'Trainee',
      entityId: trainee.id,
      metadata: { code: trainee.code, ownershipType: dto.ownershipType },
    });

    return trainee;
  }
}
