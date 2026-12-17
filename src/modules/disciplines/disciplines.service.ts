import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const DEFAULT_DISCIPLINES = [
  { key: 'KIDS', nameAr: 'أطفال (Kids)', nameEn: 'Kids', sortOrder: 1 },
  { key: 'MMA', nameAr: 'فنون القتال المختلطة (MMA)', nameEn: 'MMA', sortOrder: 2 },
  { key: 'KICKBOXING', nameAr: 'كيك بوكسينج', nameEn: 'Kickboxing', sortOrder: 3 },
  { key: 'BOXING', nameAr: 'ملاكمة', nameEn: 'Boxing', sortOrder: 4 },
  { key: 'JIU_JITSU', nameAr: 'جوجيتسو', nameEn: 'Jiu-Jitsu', sortOrder: 5 },
  { key: 'LADIES', nameAr: 'سيدات (Ladies)', nameEn: 'Ladies', sortOrder: 6 },
  { key: 'WRESTLING', nameAr: 'مصارعة', nameEn: 'Wrestling', sortOrder: 7 },
  { key: 'PRIVATE', nameAr: 'تدريب خاص (1-on-1)', nameEn: 'Private (1-on-1)', sortOrder: 8 },
];

function slugifyKey(raw: string): string {
  const ascii = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (ascii.length >= 2) return ascii.slice(0, 40);
  return `SPORT_${Date.now().toString(36).toUpperCase()}`;
}

@Injectable()
export class DisciplinesService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    const count = await this.prisma.sportCategory.count();
    if (count === 0) {
      await this.prisma.sportCategory.createMany({
        data: DEFAULT_DISCIPLINES,
        skipDuplicates: true,
      });
    }
  }

  async findAll(includeInactive = false) {
    const [categories, traineeGroups, activeTrainees, coaches] =
      await Promise.all([
        this.prisma.sportCategory.findMany({
          where: includeInactive ? undefined : { isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        }),
        this.prisma.trainee.groupBy({
          by: ['discipline'],
          _count: { _all: true },
        }),
        this.prisma.trainee.groupBy({
          by: ['discipline'],
          where: {
            subscriptions: { some: { status: 'ACTIVE' } },
          },
          _count: { _all: true },
        }),
        this.prisma.coach.findMany({
          where: { isActive: true },
          select: {
            id: true,
            nameAr: true,
            discipline: true,
            tracks: {
              where: { isActive: true },
              select: { id: true, nameAr: true, discipline: true },
            },
          },
          orderBy: { nameAr: 'asc' },
        }),
      ]);

    const totalMap = new Map(
      traineeGroups.map((g) => [g.discipline, g._count._all]),
    );
    const activeMap = new Map(
      activeTrainees.map((g) => [g.discipline, g._count._all]),
    );

    return categories.map((cat) => {
      const linkedCoaches: Array<{
        id: string;
        nameAr: string;
        viaBase: boolean;
        trackNames: string[];
      }> = [];

      for (const c of coaches) {
        const viaBase = c.discipline === cat.key;
        const matchingTracks = c.tracks
          .filter((t) => (t.discipline ?? c.discipline) === cat.key)
          .map((t) => t.nameAr);
        if (viaBase || matchingTracks.length > 0) {
          linkedCoaches.push({
            id: c.id,
            nameAr: c.nameAr,
            viaBase,
            trackNames: matchingTracks,
          });
        }
      }

      return {
        ...cat,
        stats: {
          totalTrainees: totalMap.get(cat.key) ?? 0,
          activeTrainees: activeMap.get(cat.key) ?? 0,
          coachesCount: linkedCoaches.length,
        },
        coaches: linkedCoaches,
      };
    });
  }

  async create(dto: {
    key?: string;
    nameAr: string;
    nameEn?: string;
    sortOrder?: number;
  }) {
    const nameAr = dto.nameAr.trim();
    const nameEn = (dto.nameEn?.trim() || nameAr).trim();
    const key = slugifyKey(dto.key?.trim() || nameEn);

    const existing = await this.prisma.sportCategory.findUnique({
      where: { key },
    });
    if (existing) {
      throw new ConflictException(`الرياضة أو التصنيف (${key}) موجود بالفعل`);
    }

    const maxOrder = await this.prisma.sportCategory.aggregate({
      _max: { sortOrder: true },
    });

    return this.prisma.sportCategory.create({
      data: {
        key,
        nameAr,
        nameEn,
        sortOrder: dto.sortOrder ?? (maxOrder._max.sortOrder ?? 0) + 1,
        isActive: true,
      },
    });
  }

  async update(
    id: string,
    dto: {
      nameAr?: string;
      nameEn?: string;
      isActive?: boolean;
      sortOrder?: number;
    },
  ) {
    const existing = await this.prisma.sportCategory.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('التصنيف غير موجود');

    return this.prisma.sportCategory.update({
      where: { id },
      data: {
        ...(dto.nameAr !== undefined ? { nameAr: dto.nameAr.trim() } : {}),
        ...(dto.nameEn !== undefined ? { nameEn: dto.nameEn.trim() } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });
  }

  async remove(id: string) {
    const existing = await this.prisma.sportCategory.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('التصنيف غير موجود');

    const [traineeCount, coachCount, trackCount, programCount, leadCount] =
      await Promise.all([
        this.prisma.trainee.count({ where: { discipline: existing.key } }),
        this.prisma.coach.count({ where: { discipline: existing.key } }),
        this.prisma.coachTrack.count({ where: { discipline: existing.key } }),
        this.prisma.program.count({ where: { discipline: existing.key } }),
        this.prisma.lead.count({ where: { discipline: existing.key } }),
      ]);

    const totalUsed =
      traineeCount + coachCount + trackCount + programCount + leadCount;
    if (totalUsed > 0) {
      throw new BadRequestException(
        `لا يمكن حذف هذا التصنيف لأنه مرتبط بـ ${totalUsed} سجل (متدربين أو مدربين أو برامج). يمكنك تعطيله بدلاً من الحذف.`,
      );
    }

    await this.prisma.sportCategory.delete({ where: { id } });
    return { deleted: true, id };
  }
}
