import { Injectable } from '@nestjs/common';
import { PaymentMethod } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class ClosingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getDailyClosing(dateStr?: string, fromStr?: string, toStr?: string) {
    const target = dateStr ? new Date(dateStr) : new Date();
    const start = fromStr ? new Date(`${fromStr}T00:00:00`) : new Date(target);
    if (!fromStr) start.setHours(0, 0, 0, 0);

    const end = toStr ? new Date(`${toStr}T23:59:59.999`) : new Date(target);
    if (!toStr) end.setHours(23, 59, 59, 999);

    const [payments, expenses] = await Promise.all([
      this.prisma.payment.findMany({
        where: { paidAt: { gte: start, lte: end } },
        include: { coach: { select: { id: true, nameAr: true, nameEn: true } } },
      }),
      this.prisma.expense.findMany({
        where: { incurredAt: { gte: start, lte: end } },
      }),
    ]);

    const byMethod: Record<PaymentMethod, number> = {
      CASH: 0,
      INSTAPAY: 0,
      VODAFONE_CASH: 0,
    };

    let totalCollected = 0;
    let academyDirectTotal = 0;
    let coachesShareTotal = 0;
    let academyNetFromCoaches = 0;

    const coachMap = new Map<
      string,
      {
        coachId: string;
        coachNameAr: string;
        totalCollected: number;
        coachShare: number;
        academyShare: number;
        paymentsCount: number;
      }
    >();

    for (const p of payments) {
      const amount = Number(p.amountPaid);
      const coachShare = Number(p.coachCommissionAmount);
      const academyShare = Number(p.academyShareAmount);

      totalCollected += amount;
      byMethod[p.paymentMethod] += amount;

      if (!p.coachId) {
        academyDirectTotal += amount;
      } else {
        coachesShareTotal += coachShare;
        academyNetFromCoaches += academyShare;
        const existing = coachMap.get(p.coachId) ?? {
          coachId: p.coachId,
          coachNameAr: p.coach?.nameAr ?? 'مدرب',
          totalCollected: 0,
          coachShare: 0,
          academyShare: 0,
          paymentsCount: 0,
        };
        existing.totalCollected += amount;
        existing.coachShare += coachShare;
        existing.academyShare += academyShare;
        existing.paymentsCount += 1;
        coachMap.set(p.coachId, existing);
      }
    }

    const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount), 0);

    return {
      date: start.toISOString().slice(0, 10),
      totalCollected,
      byMethod,
      academyDirectTotal,
      coachesShareTotal,
      academyNetFromCoaches,
      totalExpenses,
      netDrawerCash: byMethod.CASH - expenses
        .filter((e) => e.paymentMethod === 'CASH')
        .reduce((s, e) => s + Number(e.amount), 0),
      coachBreakdowns: Array.from(coachMap.values()),
    };
  }

  async getMonthlyClosing(month?: number, year?: number) {
    const now = new Date();
    const m = month ?? now.getMonth() + 1;
    const y = year ?? now.getFullYear();
    const start = new Date(y, m - 1, 1, 0, 0, 0);
    const end = new Date(y, m, 0, 23, 59, 59, 999);

    const [payments, expenses, staffList, adjustments] = await Promise.all([
      this.prisma.payment.findMany({
        where: { paidAt: { gte: start, lte: end } },
      }),
      this.prisma.expense.findMany({
        where: { incurredAt: { gte: start, lte: end } },
      }),
      this.prisma.staff.findMany({ where: { isActive: true } }),
      this.prisma.staffAdjustment.findMany({
        where: { month: m, year: y },
      }),
    ]);

    const grossRevenue = payments.reduce((s, p) => s + Number(p.amountPaid), 0);
    const totalCoachCommissions = payments.reduce(
      (s, p) => s + Number(p.coachCommissionAmount),
      0,
    );
    const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount), 0);

    const totalBaseSalaries = staffList.reduce(
      (s, st) => s + Number(st.baseSalary),
      0,
    );
    const totalBonuses = adjustments
      .filter((a) => a.type === 'BONUS')
      .reduce((s, a) => s + Number(a.amount), 0);
    const totalDeductions = adjustments
      .filter((a) => a.type === 'DEDUCTION')
      .reduce((s, a) => s + Number(a.amount), 0);
    const totalAdvances = adjustments
      .filter((a) => a.type === 'ADVANCE')
      .reduce((s, a) => s + Number(a.amount), 0);

    const netStaffPayroll =
      totalBaseSalaries + totalBonuses - totalDeductions - totalAdvances;
    const trueNetProfit =
      grossRevenue - totalCoachCommissions - totalExpenses - netStaffPayroll;

    return {
      month: m,
      year: y,
      grossRevenue,
      totalCoachCommissions,
      totalExpenses,
      netStaffPayroll,
      trueNetProfit,
    };
  }

  async getOwnerDashboard() {
    const now = new Date();
    const threeDays = new Date(now);
    threeDays.setDate(threeDays.getDate() + 3);

    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0);

    const [
      daily,
      monthly,
      activeTrainees,
      expiringCount,
      newBookingsCount,
      recentCheckIns,
      recentTrainees,
    ] = await Promise.all([
      this.getDailyClosing(),
      this.getMonthlyClosing(),
      this.prisma.trainee.count({ where: { isActive: true } }),
      this.prisma.subscription.count({
        where: {
          status: 'ACTIVE',
          OR: [
            { expiresAt: { lte: threeDays } },
            { remainingSessions: { lte: 2 } },
          ],
        },
      }),
      this.prisma.bookingRequest.count({ where: { status: 'NEW' } }),
      this.prisma.checkIn.findMany({
        where: { checkedInAt: { gte: sevenDaysAgo } },
        select: { checkedInAt: true },
      }),
      this.prisma.trainee.findMany({
        where: { createdAt: { gte: sixMonthsAgo } },
        select: { createdAt: true },
      }),
    ]);

    const dailyCheckInsChart: Array<{ label: string; count: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const count = recentCheckIns.filter(
        (c) => c.checkedInAt.toISOString().slice(0, 10) === key,
      ).length;
      dailyCheckInsChart.push({
        label: d.toLocaleDateString('ar-EG', { weekday: 'short' }),
        count,
      });
    }

    const monthlyTraineesChart: Array<{ label: string; count: number }> = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const m = d.getMonth();
      const y = d.getFullYear();
      const count = recentTrainees.filter(
        (t) => t.createdAt.getMonth() === m && t.createdAt.getFullYear() === y,
      ).length;
      monthlyTraineesChart.push({
        label: d.toLocaleDateString('ar-EG', { month: 'short' }),
        count,
      });
    }

    return {
      todayRevenue: daily.totalCollected,
      todayByMethod: daily.byMethod,
      monthlyRevenue: monthly.grossRevenue,
      monthlyExpenses: monthly.totalExpenses,
      monthlyNetProfit: monthly.trueNetProfit,
      activeTrainees,
      expiringSoonCount: expiringCount,
      newBookingsCount,
      topCoachesToday: daily.coachBreakdowns,
      dailyCheckInsChart,
      monthlyTraineesChart,
    };
  }
}
