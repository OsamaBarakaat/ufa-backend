import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface SplitAllocationInput {
  coachId: string;
  coachTrackId?: string;
  sessions: number;
}

export interface ResolvedAllocation {
  coachId: string;
  coachTrackId: string | null;
  allocatedSessions: number;
  remainingSessions: number;
  commissionPercent: number;
}

export async function resolveSplitAllocations(
  prisma: PrismaService,
  allocations: SplitAllocationInput[],
  totalSessions: number,
): Promise<ResolvedAllocation[]> {
  if (!allocations.length) return [];

  const sum = allocations.reduce((acc, a) => acc + a.sessions, 0);
  if (sum !== totalSessions) {
    throw new BadRequestException(
      `مجموع حصص المدربين (${sum}) يجب أن يساوي إجمالي عدد الحصص (${totalSessions})`,
    );
  }

  const resolved: ResolvedAllocation[] = [];
  for (const item of allocations) {
    const coach = await prisma.coach.findUnique({
      where: { id: item.coachId },
    });
    if (!coach) {
      throw new BadRequestException('أحد المدربين المختارين غير موجود');
    }

    const track = item.coachTrackId
      ? await prisma.coachTrack.findFirst({
          where: { id: item.coachTrackId, coachId: coach.id },
        })
      : null;

    const compType = track ? track.compensationType : coach.compensationType;
    const rawCommission = track
      ? Number(track.commissionPercent)
      : Number(coach.commissionPercent);
    const commissionPercent =
      compType !== 'SALARY' && compType !== 'PER_SESSION' ? rawCommission : 0;

    resolved.push({
      coachId: coach.id,
      coachTrackId: track?.id ?? null,
      allocatedSessions: item.sessions,
      remainingSessions: item.sessions,
      commissionPercent,
    });
  }

  return resolved;
}

export function splitAmountByAllocations(
  totalAmount: number,
  allocations: Array<{ allocatedSessions: number }>,
): number[] {
  const totalSessions = allocations.reduce(
    (s, a) => s + a.allocatedSessions,
    0,
  );
  if (totalSessions <= 0 || allocations.length === 0) return [];

  const parts: number[] = [];
  let distributed = 0;
  for (let i = 0; i < allocations.length; i++) {
    if (i === allocations.length - 1) {
      parts.push(Number((totalAmount - distributed).toFixed(2)));
    } else {
      const share = Number(
        ((totalAmount * allocations[i].allocatedSessions) / totalSessions).toFixed(
          2,
        ),
      );
      parts.push(share);
      distributed += share;
    }
  }
  return parts;
}
