import {
  CoachCompensationType,
  ExpenseCategory,
  LeadSource,
  LeadStatus,
  OwnershipType,
  PaymentMethod,
  PrismaClient,
  SubscriptionStatus,
} from '@prisma/client';

const Discipline = {
  KIDS: 'KIDS',
  MMA: 'MMA',
  KICKBOXING: 'KICKBOXING',
  BOXING: 'BOXING',
  JIU_JITSU: 'JIU_JITSU',
  LADIES: 'LADIES',
  WRESTLING: 'WRESTLING',
  PRIVATE: 'PRIVATE',
} as const;
type Discipline = string;
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding rich test data...');

  const adminUser =
    (await prisma.user.findFirst({
      where: { role: { systemKey: 'SUPER_ADMIN' } },
    })) ?? (await prisma.user.findFirst());

  if (!adminUser) {
    throw new Error('No user found in DB. Run base seed first.');
  }

  const coachRole = await prisma.role.findUnique({ where: { key: 'COACH' } });
  if (!coachRole) {
    throw new Error('COACH role not found.');
  }

  // 1. Multi-track Coach: Jiu-Jitsu Kids (PER_SESSION) + Jiu-Jitsu Advanced (COMMISSION 50%)
  const passwordHash = await bcrypt.hash('Ufa@123456', 10);
  const tarekCoach = await prisma.coach.upsert({
    where: { slug: 'coach-tarek-jiujitsu' },
    update: {},
    create: {
      slug: 'coach-tarek-jiujitsu',
      nameEn: 'Coach Tarek Hassan',
      nameAr: 'كابتن طارق حسن',
      phone: '01055500101',
      discipline: Discipline.JIU_JITSU,
      compensationType: CoachCompensationType.COMMISSION,
      commissionPercent: 50,
      monthlySalary: 0,
      sessionRate: 250,
      unsettledSessionsCount: 0,
      websiteTitleEn: 'Head Jiu-Jitsu Coach',
      websiteTitleAr: 'مدرب الجوجيتسو (أطفال ومتقدم)',
      isActive: true,
    },
  });

  const existingTarekUser = await prisma.user.findUnique({
    where: { email: 'tarek@ufa.com' },
  });
  if (!existingTarekUser) {
    await prisma.user.create({
      data: {
        email: 'tarek@ufa.com',
        phone: '01055500101',
        passwordHash,
        fullName: 'Coach Tarek Hassan',
        fullNameAr: 'كابتن طارق حسن',
        roleId: coachRole.id,
        coachId: tarekCoach.id,
      },
    });
  }

  let kidsTrack = await prisma.coachTrack.findFirst({
    where: { coachId: tarekCoach.id, nameAr: 'جوجيتسو أطفال' },
  });
  if (!kidsTrack) {
    kidsTrack = await prisma.coachTrack.create({
      data: {
        coachId: tarekCoach.id,
        nameAr: 'جوجيتسو أطفال',
        nameEn: 'Jiu-Jitsu Kids',
        discipline: Discipline.KIDS,
        compensationType: CoachCompensationType.PER_SESSION,
        commissionPercent: 0,
        monthlySalary: 0,
        sessionRate: 250,
        unsettledSessionsCount: 4,
      },
    });
  }

  let advTrack = await prisma.coachTrack.findFirst({
    where: { coachId: tarekCoach.id, nameAr: 'جوجيتسو كبار متقدم' },
  });
  if (!advTrack) {
    advTrack = await prisma.coachTrack.create({
      data: {
        coachId: tarekCoach.id,
        nameAr: 'جوجيتسو كبار متقدم',
        nameEn: 'Jiu-Jitsu Advanced',
        discipline: Discipline.JIU_JITSU,
        compensationType: CoachCompensationType.COMMISSION,
        commissionPercent: 50,
        monthlySalary: 0,
        sessionRate: 0,
        unsettledSessionsCount: 0,
      },
    });
  }

  // 2. Test Trainees (25 trainees to test pagination 20/page + all filters + multi-track payments)
  const testTrainees: Array<{
    code: string;
    fullName: string;
    phone: string;
    discipline: Discipline;
    ownershipType: OwnershipType;
    coachId?: string;
    coachTrackId?: string;
    subStatus: SubscriptionStatus;
    totalSessions: number;
    remainingSessions: number;
    daysLeft: number;
    price: number;
    paid: number;
    method: PaymentMethod;
  }> = [
    {
      code: '200101',
      fullName: 'يوسف أحمد سمير',
      phone: '01020010101',
      discipline: Discipline.KIDS,
      ownershipType: OwnershipType.COACH_AFFILIATED,
      coachId: tarekCoach.id,
      coachTrackId: kidsTrack.id,
      subStatus: SubscriptionStatus.ACTIVE,
      totalSessions: 8,
      remainingSessions: 6,
      daysLeft: 24,
      price: 1000,
      paid: 1000,
      method: PaymentMethod.CASH,
    },
    {
      code: '200102',
      fullName: 'عبد الله سلطان',
      phone: '01020010102',
      discipline: Discipline.JIU_JITSU,
      ownershipType: OwnershipType.COACH_AFFILIATED,
      coachId: tarekCoach.id,
      coachTrackId: advTrack.id,
      subStatus: SubscriptionStatus.ACTIVE,
      totalSessions: 12,
      remainingSessions: 9,
      daysLeft: 22,
      price: 1400,
      paid: 1400,
      method: PaymentMethod.INSTAPAY,
    },
    {
      code: '200103',
      fullName: 'مازن أحمد جلال',
      phone: '01020010103',
      discipline: Discipline.JIU_JITSU,
      ownershipType: OwnershipType.COACH_AFFILIATED,
      coachId: tarekCoach.id,
      coachTrackId: advTrack.id,
      subStatus: SubscriptionStatus.ACTIVE,
      totalSessions: 8,
      remainingSessions: 2,
      daysLeft: 5,
      price: 1200,
      paid: 800,
      method: PaymentMethod.VODAFONE_CASH,
    },
    {
      code: '200104',
      fullName: 'كريم محمد فتحي',
      phone: '01020010104',
      discipline: Discipline.MMA,
      ownershipType: OwnershipType.ACADEMY_DIRECT,
      subStatus: SubscriptionStatus.COMPLETED,
      totalSessions: 12,
      remainingSessions: 0,
      daysLeft: 10,
      price: 1200,
      paid: 900,
      method: PaymentMethod.CASH,
    },
    {
      code: '200105',
      fullName: 'سيف الدين هاني',
      phone: '01020010105',
      discipline: Discipline.BOXING,
      ownershipType: OwnershipType.ACADEMY_DIRECT,
      subStatus: SubscriptionStatus.EXPIRED,
      totalSessions: 8,
      remainingSessions: 3,
      daysLeft: -2,
      price: 900,
      paid: 900,
      method: PaymentMethod.CASH,
    },
  ];

  // Add 20 more varied trainees to exceed 20 per page
  const extraNames = [
    'أحمد عادل',
    'مصطفى إبراهيم',
    'زياد طارق',
    'حمزة وليد',
    'علي حسام',
    'إياد شريف',
    'نور الدين سامي',
    'مروان أشرف',
    'آدم كريم',
    'ياسين عمرو',
    'فارس محمود',
    'بلال رضا',
    'أنس خالد',
    'رامي عصام',
    'تامر نبيل',
    'هشام جمال',
    'باسم فؤاد',
    'وليد صلاح',
    'شادي منصور',
    'حازم مجدي',
  ];

  extraNames.forEach((name, idx) => {
    const num = 200106 + idx;
    const isExpiring = idx % 5 === 0;
    const isEnded = idx % 7 === 0;
    testTrainees.push({
      code: String(num),
      fullName: name,
      phone: `01020010${String(106 + idx).padStart(3, '0')}`,
      discipline:
        idx % 3 === 0
          ? Discipline.KICKBOXING
          : idx % 3 === 1
            ? Discipline.MMA
            : Discipline.BOXING,
      ownershipType:
        idx % 2 === 0
          ? OwnershipType.ACADEMY_DIRECT
          : OwnershipType.COACH_AFFILIATED,
      coachId: idx % 2 === 1 ? tarekCoach.id : undefined,
      coachTrackId: idx % 2 === 1 ? advTrack.id : undefined,
      subStatus: isEnded
        ? SubscriptionStatus.COMPLETED
        : SubscriptionStatus.ACTIVE,
      totalSessions: 12,
      remainingSessions: isEnded ? 0 : isExpiring ? 1 : 8,
      daysLeft: isEnded ? -1 : isExpiring ? 2 : 20,
      price: 1100,
      paid: idx % 4 === 0 ? 700 : 1100,
      method: idx % 2 === 0 ? PaymentMethod.CASH : PaymentMethod.INSTAPAY,
    });
  });

  for (const item of testTrainees) {
    const existing = await prisma.trainee.findUnique({
      where: { phone: item.phone },
    });
    if (existing) continue;

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 10);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + item.daysLeft);

    const trainee = await prisma.trainee.create({
      data: {
        code: item.code,
        fullName: item.fullName,
        phone: item.phone,
        whatsappPhone: item.phone,
        discipline: item.discipline,
        ownershipType: item.ownershipType,
        coachId: item.coachId ?? null,
      },
    });

    const commissionPercent =
      item.ownershipType === OwnershipType.COACH_AFFILIATED &&
      item.coachTrackId === advTrack.id
        ? 50
        : 0;
    const sub = await prisma.subscription.create({
      data: {
        traineeId: trainee.id,
        ownershipType: item.ownershipType,
        coachId: item.coachId ?? null,
        coachTrackId: item.coachTrackId ?? null,
        commissionPercent,
        totalSessions: item.totalSessions,
        remainingSessions: item.remainingSessions,
        startDate,
        expiresAt,
        status: item.subStatus,
        packagePrice: item.price,
        discountAmount: 0,
        netTotal: item.price,
        totalPaid: item.paid,
        remainingBalance: Math.max(0, item.price - item.paid),
      },
    });

    if (item.paid > 0) {
      const coachShare = Number(
        ((item.paid * commissionPercent) / 100).toFixed(2),
      );
      await prisma.payment.create({
        data: {
          receiptNumber: `REC-TEST-${item.code}`,
          subscriptionId: sub.id,
          coachId: item.coachId ?? null,
          coachTrackId: item.coachTrackId ?? null,
          amountPaid: item.paid,
          paymentMethod: item.method,
          coachCommissionAmount: coachShare,
          academyShareAmount: item.paid - coachShare,
          recordedById: adminUser.id,
          notes: 'بيانات اختبارية',
        },
      });
    }
  }

  // 3. Test New Leads
  const existingLeadsCount = await prisma.lead.count();
  if (existingLeadsCount < 5) {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    const sampleLeads = [
      {
        fullName: 'محمد مصطفى',
        phone: '01112223344',
        source: LeadSource.PHONE_CALL,
        status: LeadStatus.FOLLOW_UP,
        discipline: Discipline.KICKBOXING,
        followUpAt: yesterday,
        notes: 'اتصل وسأل عن مواعيد الكيك بوكسينج المسائية وطلب نكلمه تاني',
      },
      {
        fullName: 'سارة علي',
        phone: '01223334455',
        source: LeadSource.INSTAGRAM,
        status: LeadStatus.ACCEPTED,
        discipline: Discipline.LADIES,
        followUpAt: tomorrow,
        notes: 'وافقت على الحضور لحصة تجريبية يوم الخميس الساعة 6',
      },
      {
        fullName: 'خالد إبراهيم',
        phone: '01099887766',
        source: LeadSource.WALK_IN,
        status: LeadStatus.REJECTED,
        discipline: Discipline.MMA,
        notes: 'زار الأكاديمية واعتذر بسبب بعد المسافة',
      },
      {
        fullName: 'يوسف هيثم',
        phone: '01554433221',
        source: LeadSource.WHATSAPP,
        status: LeadStatus.NEW,
        discipline: Discipline.KIDS,
        notes: 'بعت رسالة على الواتساب بيسأل عن اشتراك الأطفال',
      },
    ];

    for (const l of sampleLeads) {
      const created = await prisma.lead.create({
        data: {
          fullName: l.fullName,
          phone: l.phone,
          whatsappPhone: l.phone,
          source: l.source,
          status: l.status,
          discipline: l.discipline,
          followUpAt: l.followUpAt ?? null,
          notes: l.notes,
          createdById: adminUser.id,
          assignedToId: adminUser.id,
          leadNotes: {
            create: {
              content: l.notes,
              createdById: adminUser.id,
            },
          },
        },
      });
      console.log('Created lead:', created.fullName);
    }
  }

  // 4. Test Expenses
  const existingExpCount = await prisma.expense.count();
  if (existingExpCount < 3) {
    await prisma.expense.createMany({
      data: [
        {
          title: 'مياه ومشروبات للاستقبال',
          category: ExpenseCategory.SUPPLIES,
          amount: 350,
          paymentMethod: PaymentMethod.CASH,
          recordedById: adminUser.id,
        },
        {
          title: 'صيانة تكييف الصالة',
          category: ExpenseCategory.MAINTENANCE,
          amount: 800,
          paymentMethod: PaymentMethod.CASH,
          recordedById: adminUser.id,
        },
        {
          title: 'حملة إعلانات إنستجرام',
          category: ExpenseCategory.MARKETING,
          amount: 1500,
          paymentMethod: PaymentMethod.INSTAPAY,
          recordedById: adminUser.id,
        },
      ],
    });
  }

  console.log('Test data seeded successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
