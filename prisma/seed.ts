import { PrismaClient, SystemRoleKey } from '@prisma/client';
import * as bcrypt from 'bcrypt';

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

const prisma = new PrismaClient();

const PERMISSIONS = [
  { code: '*', module: 'SYSTEM', labelEn: 'Full System Access', labelAr: 'صلاحية كاملة للنظام' },
  { code: 'dashboard:owner', module: 'DASHBOARD', labelEn: 'Owner KPI Dashboard', labelAr: 'لوحة تحكم المالك' },
  { code: 'checkin:create', module: 'CHECKIN', labelEn: 'Fast Reception Check-in', labelAr: 'تسجيل الحضور السريع' },
  { code: 'trainees:read', module: 'TRAINEES', labelEn: 'View Trainees', labelAr: 'عرض المتدربين' },
  { code: 'trainees:write', module: 'TRAINEES', labelEn: 'Register & Edit Trainees', labelAr: 'تسجيل وتعديل المتدربين' },
  { code: 'subscriptions:write', module: 'SUBSCRIPTIONS', labelEn: 'Manage Subscriptions & Freeze', labelAr: 'إدارة الاشتراكات والتجميد' },
  { code: 'packages:write', module: 'SUBSCRIPTIONS', labelEn: 'Manage Packages', labelAr: 'إدارة الباقات' },
  { code: 'payments:read', module: 'FINANCE', labelEn: 'View Payments', labelAr: 'عرض المدفوعات' },
  { code: 'payments:create', module: 'FINANCE', labelEn: 'Record Payments', labelAr: 'تسجيل المدفوعات' },
  { code: 'coaches:read', module: 'COACHES', labelEn: 'View Coaches', labelAr: 'عرض المدربين' },
  { code: 'coaches:write', module: 'COACHES', labelEn: 'Manage Coaches & Commissions', labelAr: 'إدارة المدربين والنسب' },
  { code: 'closings:view_all', module: 'FINANCE', labelEn: 'View All Academy Closings', labelAr: 'عرض تقفيل الأكاديمية بالكامل' },
  { code: 'closings:view_own', module: 'FINANCE', labelEn: 'View Own Coach Settlement', labelAr: 'عرض تسويات المدرب الخاصة فقط' },
  { code: 'expenses:read', module: 'FINANCE', labelEn: 'View Expenses', labelAr: 'عرض المصروفات' },
  { code: 'expenses:create', module: 'FINANCE', labelEn: 'Log Expenses', labelAr: 'تسجيل المصروفات' },
  { code: 'hr:manage', module: 'HR', labelEn: 'Manage Staff & Payroll', labelAr: 'إدارة الموظفين والرواتب' },
  { code: 'bookings:read', module: 'BOOKINGS', labelEn: 'View Website Bookings', labelAr: 'عرض حجوزات الموقع' },
  { code: 'bookings:write', module: 'BOOKINGS', labelEn: 'Update Website Bookings', labelAr: 'تحديث حالة الحجوزات' },
  { code: 'leads:read', module: 'LEADS', labelEn: 'View New Leads & Follow-ups', labelAr: 'عرض العملاء الجدد والمتابعات' },
  { code: 'leads:write', module: 'LEADS', labelEn: 'Manage New Leads & Reminders', labelAr: 'إدارة العملاء الجدد والتذكيرات' },
  { code: 'cms:read', module: 'CMS', labelEn: 'View Website Content', labelAr: 'عرض محتوى الموقع' },
  { code: 'cms:write', module: 'CMS', labelEn: 'Edit Website Content', labelAr: 'تعديل محتوى الموقع' },
  { code: 'roles:manage', module: 'RBAC', labelEn: 'Manage Roles & Users', labelAr: 'إدارة الأدوار والصلاحيات' },
  { code: 'audit:view', module: 'AUDIT', labelEn: 'View Audit Logs', labelAr: 'عرض سجل العمليات' },
];

async function main() {
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: p.code },
      update: p,
      create: p,
    });
  }

  const allPerms = await prisma.permission.findMany();
  const permByCode = new Map(allPerms.map((p) => [p.code, p.id]));

  const roleDefs: Array<{
    key: string;
    systemKey: SystemRoleKey;
    nameEn: string;
    nameAr: string;
    codes: string[];
  }> = [
    {
      key: 'SUPER_ADMIN',
      systemKey: 'SUPER_ADMIN',
      nameEn: 'Super Admin (Owner)',
      nameAr: 'المدير العام (المالك)',
      codes: ['*'],
    },
    {
      key: 'RECEPTIONIST',
      systemKey: 'RECEPTIONIST',
      nameEn: 'Receptionist',
      nameAr: 'الاستقبال',
      codes: [
        'checkin:create',
        'trainees:read',
        'trainees:write',
        'subscriptions:write',
        'payments:read',
        'payments:create',
        'coaches:read',
        'expenses:create',
        'bookings:read',
        'bookings:write',
        'leads:read',
        'leads:write',
      ],
    },
    {
      key: 'COACH',
      systemKey: 'COACH',
      nameEn: 'Coach',
      nameAr: 'مدرب',
      codes: ['trainees:read', 'closings:view_own'],
    },
    {
      key: 'MEDIA',
      systemKey: 'MEDIA',
      nameEn: 'Media & Website Manager',
      nameAr: 'مسؤول الميديا والموقع',
      codes: ['cms:read', 'cms:write', 'bookings:read', 'coaches:read'],
    },
  ];

  const rolesMap = new Map<string, string>();
  for (const r of roleDefs) {
    const role = await prisma.role.upsert({
      where: { key: r.key },
      update: { nameEn: r.nameEn, nameAr: r.nameAr, systemKey: r.systemKey, isSystem: true },
      create: {
        key: r.key,
        systemKey: r.systemKey,
        nameEn: r.nameEn,
        nameAr: r.nameAr,
        isSystem: true,
      },
    });
    rolesMap.set(r.key, role.id);

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    const ids = r.codes
      .map((c) => permByCode.get(c))
      .filter((id): id is string => Boolean(id));
    await prisma.rolePermission.createMany({
      data: ids.map((permissionId) => ({ roleId: role.id, permissionId })),
    });
  }

  // Seed UFA Coaches
  const coachesData = [
    {
      slug: 'agamy',
      nameEn: 'Coach Agamy',
      nameAr: 'كابتن عجمي',
      discipline: Discipline.MMA,
      commissionPercent: 50,
      websiteOrder: 1,
      isFounder: true,
      websiteTitleEn: 'Co-Founder • Kids Fighting, MMA & 1-on-1 Private',
      websiteTitleAr: 'الشريك المؤسس • قتال الأطفال و MMA وتدريب خاص',
      bioEn: 'As Co-Founder of UFA Academy, Coach Agamy leads from the front on the mats every day.',
      bioAr: 'بصفته الشريك المؤسس لأكاديمية UFA، يقود كابتن عجمي تدريبات قتال الأطفال وبرامج MMA والتدريب الخاص 1-on-1.',
      imageUrl: '/images/coach-agamy-a.jpg',
    },
    {
      slug: 'fatma',
      nameEn: 'Coach Fatma Bebo',
      nameAr: 'كابتن فاطمة بيبو',
      discipline: Discipline.LADIES,
      commissionPercent: 50,
      websiteOrder: 2,
      isFounder: false,
      websiteTitleEn: 'MMA Pro 2-0 • African Wrestling & Sambo Gold',
      websiteTitleAr: 'محترفة MMA 2-0 • ذهبية أفريقيا للمصارعة والسامبو',
      imageUrl: '/images/c-fatma.webp',
    },
    {
      slug: 'mostafa',
      nameEn: 'Coach Mostafa Nasser',
      nameAr: 'كابتن مصطفى ناصر',
      discipline: Discipline.KICKBOXING,
      commissionPercent: 50,
      websiteOrder: 3,
      isFounder: false,
      websiteTitleEn: 'Kickboxing Coach',
      websiteTitleAr: 'مدرب كيك بوكسينج',
      imageUrl: '/images/c-mostafa.jpg',
    },
    {
      slug: 'osama',
      nameEn: 'Coach Osama Al Metwaly',
      nameAr: 'كابتن أسامة المتولي',
      discipline: Discipline.JIU_JITSU,
      commissionPercent: 50,
      websiteOrder: 4,
      isFounder: false,
      websiteTitleEn: 'Arab Jiu-Jitsu Coach • Black Belt',
      websiteTitleAr: 'مدرب الجوجيتسو العربي • حزام أسود',
      imageUrl: '/images/c-osama.webp',
    },
    {
      slug: 'abdo',
      nameEn: 'Coach Abdo Mohamed Eladawy',
      nameAr: 'كابتن عبده محمد العدوي',
      discipline: Discipline.MMA,
      commissionPercent: 50,
      websiteOrder: 5,
      isFounder: false,
      websiteTitleEn: 'MMA & Conditioning Coach',
      websiteTitleAr: 'مدرب MMA وإعداد بدني',
      imageUrl: '/images/c-abdo.webp',
    },
    {
      slug: 'hamza',
      nameEn: 'Coach Hamza El Qady',
      nameAr: 'كابتن حمزة القاضي',
      discipline: Discipline.WRESTLING,
      commissionPercent: 50,
      websiteOrder: 6,
      isFounder: false,
      websiteTitleEn: 'Wrestling Coach',
      websiteTitleAr: 'مدرب مصارعة',
      imageUrl: '/images/c-hamza.jpg',
    },
  ];

  const coachBySlug = new Map<string, string>();
  for (const c of coachesData) {
    const coach = await prisma.coach.upsert({
      where: { slug: c.slug },
      update: c,
      create: c,
    });
    coachBySlug.set(c.slug, coach.id);
  }

  // Seed UFA Programs
  const programsData = [
    {
      slug: 'kids',
      discipline: Discipline.KIDS,
      priority: 1,
      nameEn: 'Kids',
      nameAr: 'الأطفال',
      eyebrowEn: '01 — KIDS',
      eyebrowAr: '01 — الأطفال',
      taglineEn: 'Discipline. Confidence. Real Self-Defense.',
      taglineAr: 'انضباط. ثقة بالنفس. دفاع حقيقي عن النفس.',
      shortDescriptionEn: 'Structured youth martial arts building focus, coordination, and bully-proof confidence.',
      shortDescriptionAr: 'برنامج فنون قتالية متكامل للأطفال لبناء التركيز واللياقة والثقة بالنفس في بيئة آمنة.',
      fullDescriptionEn: 'Designed for ages 5 to 14, UFA Kids blends age-appropriate MMA striking, wrestling balance, and Jiu-Jitsu control.',
      fullDescriptionAr: 'مصمم للأعمار من 5 إلى 14 سنة، يجمع برنامج أطفال UFA بين الضربات الأساسية والمصارعة والسيطرة الأرضية.',
      imageUrl: '/images/kids.jpg',
      ageOrFocusEn: 'Ages 5 – 14',
      ageOrFocusAr: 'من 5 إلى 14 سنة',
      intensityEn: 'Structured & Safe',
      intensityAr: 'منظم وآمن',
      leadCoachId: coachBySlug.get('agamy'),
      leadCoachLabelEn: 'Coach Agamy (Co-Founder)',
      leadCoachLabelAr: 'كابتن عجمي (الشريك المؤسس)',
    },
    {
      slug: 'mma',
      discipline: Discipline.MMA,
      priority: 2,
      nameEn: 'MMA',
      nameAr: 'فنون القتال المختلطة MMA',
      eyebrowEn: '02 — MMA',
      eyebrowAr: '02 — MMA',
      taglineEn: 'Complete Combat. Cage-Tested Systems.',
      taglineAr: 'قتال متكامل. أنظمة مجربة داخل القفص.',
      shortDescriptionEn: 'Seamless integration of striking, cage wrestling, and submissions.',
      shortDescriptionAr: 'دمج متكامل بين الضربات والمصارعة والإخضاع للمقاتلين والرياضيين الطموحين.',
      fullDescriptionEn: 'Our MMA program unifies striking, freestyle wrestling, and Brazilian Jiu-Jitsu into one cohesive combat system.',
      fullDescriptionAr: 'يوحد برنامج MMA بين الملاكمة والكيك بوكسينج والمصارعة والجوجيتسو البرازيلية في نظام قتالي متكامل.',
      imageUrl: '/images/mma.jpg',
      ageOrFocusEn: 'Teens 15+ & Adults',
      ageOrFocusAr: 'شباب 15+ وكبار',
      intensityEn: 'High Intensity',
      intensityAr: 'شدة عالية',
      leadCoachId: coachBySlug.get('agamy'),
      leadCoachLabelEn: 'Coach Agamy & Team',
      leadCoachLabelAr: 'كابتن عجمي والفريق',
    },
    {
      slug: 'kickboxing',
      discipline: Discipline.KICKBOXING,
      priority: 3,
      nameEn: 'Kickboxing',
      nameAr: 'كيك بوكسينج',
      eyebrowEn: '03 — KICKBOXING',
      eyebrowAr: '03 — كيك بوكسينج',
      taglineEn: 'Explosive Striking. Crisp Footwork.',
      taglineAr: 'ضربات متفجرة. حركة قدمين دقيقة.',
      shortDescriptionEn: 'High-tempo stand-up striking combining boxing hands with powerful kicks.',
      shortDescriptionAr: 'تدريب وقوف عالي الوتيرة يجمع بين الملاكمة والركلات القوية.',
      fullDescriptionEn: 'Build elite striking mechanics, timing, and conditioning through pad work, bag rounds, and controlled sparring.',
      fullDescriptionAr: 'بناء ميكانيكا ضربات احترافية وتوقيت ولياقة عالية عبر البادز والأكياس والجولات التطبيقية.',
      imageUrl: '/images/kickboxing.jpg',
      leadCoachId: coachBySlug.get('mostafa'),
      leadCoachLabelEn: 'Coach Mostafa Nasser',
      leadCoachLabelAr: 'كابتن مصطفى ناصر',
    },
    {
      slug: 'boxing',
      discipline: Discipline.BOXING,
      priority: 4,
      nameEn: 'Boxing',
      nameAr: 'ملاكمة',
      eyebrowEn: '04 — BOXING',
      eyebrowAr: '04 — ملاكمة',
      taglineEn: 'The Sweet Science. Pure Precision.',
      taglineAr: 'علم الملاكمة. دقة وسرعة خالصة.',
      shortDescriptionEn: 'Master footwork, head movement, angles, and combinations.',
      shortDescriptionAr: 'إتقان حركة القدمين والمراوغة والزوايا ومجموعات اللكم.',
      fullDescriptionEn: 'Develop sharp boxing fundamentals, defensive awareness, and ring IQ for fitness or competition.',
      fullDescriptionAr: 'تطوير أساسيات الملاكمة والوعي الدفاعي واللياقة البدنية للمبتدئين والمنافسين.',
      imageUrl: '/images/boxing.jpg',
      leadCoachLabelEn: 'UFA Boxing Staff',
      leadCoachLabelAr: 'فريق الملاكمة UFA',
    },
    {
      slug: 'jiu-jitsu',
      discipline: Discipline.JIU_JITSU,
      priority: 5,
      nameEn: 'Jiu-Jitsu',
      nameAr: 'جوجيتسو',
      eyebrowEn: '05 — JIU-JITSU',
      eyebrowAr: '05 — جوجيتسو',
      taglineEn: 'Leverage Over Strength. Total Control.',
      taglineAr: 'التكنيك يتفوق على القوة. سيطرة كاملة.',
      shortDescriptionEn: 'Technical grappling, positional dominance, and submissions.',
      shortDescriptionAr: 'إتقان القتال الأرضي والسيطرة والمفاصل والإخضاع.',
      fullDescriptionEn: 'Learn escapes, guard passing, sweeps, and submissions under Black Belt guidance.',
      fullDescriptionAr: 'تعلم التخلص من السيطرة وتمرير الجارد والإخضاع تحت إشراف حزام أسود.',
      imageUrl: '/images/bjj.jpg',
      leadCoachId: coachBySlug.get('osama'),
      leadCoachLabelEn: 'Coach Osama Al Metwaly',
      leadCoachLabelAr: 'كابتن أسامة المتولي',
    },
    {
      slug: 'ladies',
      discipline: Discipline.LADIES,
      priority: 6,
      nameEn: 'Ladies',
      nameAr: 'سيدات',
      eyebrowEn: '06 — LADIES',
      eyebrowAr: '06 — سيدات',
      taglineEn: 'Private. Empowering. Pro-Led.',
      taglineAr: 'خصوصية تامة. قوة وثقة بقيادة بطلة محترفة.',
      shortDescriptionEn: 'Women-only combat fitness, self-defense, and striking.',
      shortDescriptionAr: 'حصص مخصصة للسيدات فقط للدفاع عن النفس واللياقة القتالية.',
      fullDescriptionEn: 'Dedicated women-only time slots led by Pro MMA Fighter Coach Fatma Bebo.',
      fullDescriptionAr: 'أوقات مخصصة للسيدات فقط بقيادة البطلة المحترفة كابتن فاطمة بيبو.',
      imageUrl: '/images/ladies.jpg',
      leadCoachId: coachBySlug.get('fatma'),
      leadCoachLabelEn: 'Coach Fatma Bebo',
      leadCoachLabelAr: 'كابتن فاطمة بيبو',
    },
    {
      slug: 'wrestling',
      discipline: Discipline.WRESTLING,
      priority: 7,
      nameEn: 'Wrestling',
      nameAr: 'مصارعة',
      eyebrowEn: '07 — WRESTLING',
      eyebrowAr: '07 — مصارعة',
      taglineEn: 'Control. Takedowns. Mat Dominance.',
      taglineAr: 'سيطرة. إسقاطات. هيمنة كاملة على البساط.',
      shortDescriptionEn: 'Freestyle and MMA-adapted wrestling focused on takedowns and mat control.',
      shortDescriptionAr: 'مصارعة حرة ومصارعة MMA للسيطرة على الإسقاطات والتحكم الأرضي.',
      fullDescriptionEn: 'Freestyle and cage wrestling focused on explosive takedowns, clinch pressure, scramble defense, and top control.',
      fullDescriptionAr: 'برنامج متخصص في المصارعة الحرة ومصارعة القفص يركز على الإسقاطات القوية، الضغط في الالتحام، والسيطرة الأرضية.',
      imageUrl: '/images/wrestling.jpg',
      leadCoachId: coachBySlug.get('hamza'),
      leadCoachLabelEn: 'Coach Hamza El Qady',
      leadCoachLabelAr: 'كابتن حمزة القاضي',
    },
  ];

  for (const prog of programsData) {
    await prisma.program.upsert({
      where: { slug: prog.slug },
      update: prog,
      create: prog,
    });
  }

  // Seed Default SiteSettings
  await prisma.siteSetting.upsert({
    where: { key: 'academy_info' },
    update: {},
    create: {
      key: 'academy_info',
      valueJson: {
        name: 'UFA Academy',
        nameAr: 'أكاديمية UFA',
        tagline: 'UNLEASH YOUR WARRIOR',
        taglineAr: 'أطلق العنان للمقاتل بداخلك',
        location: '6 of October City Club - Gate 7',
        locationAr: 'نادي مدينة 6 أكتوبر - بوابة 7',
        mobile: '01032858805',
        hours: 'Sat – Thu: 10:00 AM – 10:30 PM | Fri: 2:00 PM – 9:00 PM',
        hoursAr: 'السبت – الخميس: 10:00 ص – 10:30 م | الجمعة: 2:00 م – 9:00 م',
      },
    },
  });

  // Seed Demo Users
  const defaultHash = await bcrypt.hash('Ufa@2026', 10);
  const demoUsers = [
    {
      email: 'admin@ufa.eg',
      fullName: 'UFA Super Admin',
      fullNameAr: 'المدير العام — UFA',
      roleId: rolesMap.get('SUPER_ADMIN')!,
      coachId: null,
    },
    {
      email: 'reception@ufa.eg',
      fullName: 'Reception Desk',
      fullNameAr: 'موظف الاستقبال',
      roleId: rolesMap.get('RECEPTIONIST')!,
      coachId: null,
    },
    {
      email: 'agamy@ufa.eg',
      fullName: 'Coach Agamy',
      fullNameAr: 'كابتن عجمي',
      roleId: rolesMap.get('COACH')!,
      coachId: coachBySlug.get('agamy')!,
    },
    {
      email: 'media@ufa.eg',
      fullName: 'UFA Media Manager',
      fullNameAr: 'مسؤول الميديا والموقع',
      roleId: rolesMap.get('MEDIA')!,
      coachId: null,
    },
  ];

  for (const u of demoUsers) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: { roleId: u.roleId, coachId: u.coachId },
      create: { ...u, passwordHash: defaultHash },
    });
  }

  // ==========================================
  // SEED SAMPLE TEST DATA (IDEMPOTENT)
  // ==========================================
  const existingTrainees = await prisma.trainee.count();
  if (existingTrainees === 0) {
    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { email: 'admin@ufa.eg' },
    });
    const receptionUser = await prisma.user.findUniqueOrThrow({
      where: { email: 'reception@ufa.eg' },
    });

    const mmaProg = await prisma.program.findUnique({ where: { slug: 'mma' } });
    const kidsProg = await prisma.program.findUnique({ where: { slug: 'kids' } });
    const ladiesProg = await prisma.program.findUnique({ where: { slug: 'ladies' } });

    // Packages
    const pkg12 = await prisma.package.create({
      data: {
        nameEn: '12 Sessions / Month',
        nameAr: 'باقة 12 حصة شهرياً',
        programId: mmaProg?.id,
        sessionCount: 12,
        durationDays: 30,
        priceEgp: 1000,
      },
    });
    const pkgKids = await prisma.package.create({
      data: {
        nameEn: 'Kids 12 Sessions',
        nameAr: 'باقة الأطفال 12 حصة',
        programId: kidsProg?.id,
        sessionCount: 12,
        durationDays: 30,
        priceEgp: 900,
      },
    });
    const pkgPrivate = await prisma.package.create({
      data: {
        nameEn: 'Private 1-on-1 (8 Sessions)',
        nameAr: 'تدريب خاص 1-on-1 (8 حصص)',
        sessionCount: 8,
        durationDays: 30,
        priceEgp: 3200,
      },
    });

    const now = new Date();
    const in25Days = new Date(now);
    in25Days.setDate(in25Days.getDate() + 25);
    const in2Days = new Date(now);
    in2Days.setDate(in2Days.getDate() + 2);
    const in15Days = new Date(now);
    in15Days.setDate(in15Days.getDate() + 15);

    // 1. Coach-Affiliated Trainee (Coach Agamy) — Full Paid CASH
    const t1 = await prisma.trainee.create({
      data: {
        code: 'UFA-100101',
        fullName: 'يوسف أحمد محمود',
        phone: '01012345671',
        whatsappPhone: '01012345671',
        discipline: Discipline.MMA,
        ownershipType: 'COACH_AFFILIATED',
        coachId: coachBySlug.get('agamy'),
      },
    });
    const s1 = await prisma.subscription.create({
      data: {
        traineeId: t1.id,
        packageId: pkg12.id,
        ownershipType: 'COACH_AFFILIATED',
        coachId: coachBySlug.get('agamy'),
        commissionPercent: 50,
        totalSessions: 12,
        remainingSessions: 9,
        expiresAt: in25Days,
        status: 'ACTIVE',
        packagePrice: 1000,
        netTotal: 1000,
        totalPaid: 1000,
        remainingBalance: 0,
      },
    });
    await prisma.payment.create({
      data: {
        receiptNumber: 'REC-TEST-1001',
        subscriptionId: s1.id,
        coachId: coachBySlug.get('agamy'),
        amountPaid: 1000,
        paymentMethod: 'CASH',
        coachCommissionAmount: 500,
        academyShareAmount: 500,
        recordedById: receptionUser.id,
        notes: 'سداد كامل باقة MMA',
      },
    });

    // 2. Coach-Affiliated Trainee (Coach Agamy) — Partial Payment (500 of 1000 EGP)
    const t2 = await prisma.trainee.create({
      data: {
        code: 'UFA-100102',
        fullName: 'عمر خالد سعيد',
        phone: '01098765432',
        whatsappPhone: '01098765432',
        discipline: Discipline.KIDS,
        ownershipType: 'COACH_AFFILIATED',
        coachId: coachBySlug.get('agamy'),
      },
    });
    const s2 = await prisma.subscription.create({
      data: {
        traineeId: t2.id,
        packageId: pkgKids.id,
        ownershipType: 'COACH_AFFILIATED',
        coachId: coachBySlug.get('agamy'),
        commissionPercent: 50,
        totalSessions: 12,
        remainingSessions: 2, // Triggers Expiring Soon (<= 2 sessions)
        expiresAt: in15Days,
        status: 'ACTIVE',
        packagePrice: 900,
        netTotal: 900,
        totalPaid: 500,
        remainingBalance: 400,
      },
    });
    await prisma.payment.create({
      data: {
        receiptNumber: 'REC-TEST-1002',
        subscriptionId: s2.id,
        coachId: coachBySlug.get('agamy'),
        amountPaid: 500,
        paymentMethod: 'INSTAPAY',
        coachCommissionAmount: 250,
        academyShareAmount: 250,
        recordedById: receptionUser.id,
        notes: 'دفعة جزئية — متبقي 400 ج.م',
      },
    });

    // 3. Academy-Direct Trainee — Paid VODAFONE_CASH + Expiring in 2 days
    const t3 = await prisma.trainee.create({
      data: {
        code: 'UFA-100103',
        fullName: 'كريم محمد علي',
        phone: '01122334455',
        whatsappPhone: '01122334455',
        discipline: Discipline.BOXING,
        ownershipType: 'ACADEMY_DIRECT',
      },
    });
    const s3 = await prisma.subscription.create({
      data: {
        traineeId: t3.id,
        packageId: pkg12.id,
        ownershipType: 'ACADEMY_DIRECT',
        commissionPercent: 0,
        totalSessions: 12,
        remainingSessions: 4,
        expiresAt: in2Days, // Triggers Expiring Soon (<= 3 days)
        status: 'ACTIVE',
        packagePrice: 1000,
        netTotal: 1000,
        totalPaid: 1000,
        remainingBalance: 0,
      },
    });
    await prisma.payment.create({
      data: {
        receiptNumber: 'REC-TEST-1003',
        subscriptionId: s3.id,
        amountPaid: 1000,
        paymentMethod: 'VODAFONE_CASH',
        coachCommissionAmount: 0,
        academyShareAmount: 1000,
        recordedById: receptionUser.id,
      },
    });

    // 4. Coach Fatma (Ladies) — Frozen Subscription
    const t4 = await prisma.trainee.create({
      data: {
        code: 'UFA-100104',
        fullName: 'نور الهدى طارق',
        phone: '01234567890',
        whatsappPhone: '01234567890',
        discipline: Discipline.LADIES,
        ownershipType: 'COACH_AFFILIATED',
        coachId: coachBySlug.get('fatma'),
      },
    });
    const s4 = await prisma.subscription.create({
      data: {
        traineeId: t4.id,
        packageId: pkg12.id,
        ownershipType: 'COACH_AFFILIATED',
        coachId: coachBySlug.get('fatma'),
        commissionPercent: 50,
        totalSessions: 12,
        remainingSessions: 8,
        expiresAt: in25Days,
        frozenDaysTotal: 7,
        status: 'FROZEN',
        packagePrice: 1000,
        netTotal: 1000,
        totalPaid: 1000,
        remainingBalance: 0,
      },
    });
    await prisma.payment.create({
      data: {
        receiptNumber: 'REC-TEST-1004',
        subscriptionId: s4.id,
        coachId: coachBySlug.get('fatma'),
        amountPaid: 1000,
        paymentMethod: 'CASH',
        coachCommissionAmount: 500,
        academyShareAmount: 500,
        recordedById: receptionUser.id,
      },
    });

    // 5. Private 1-on-1 with Coach Agamy
    const t5 = await prisma.trainee.create({
      data: {
        code: 'UFA-100105',
        fullName: 'أدم شريف حسن',
        phone: '01555667788',
        whatsappPhone: '01555667788',
        discipline: Discipline.PRIVATE,
        ownershipType: 'COACH_AFFILIATED',
        coachId: coachBySlug.get('agamy'),
      },
    });
    const s5 = await prisma.subscription.create({
      data: {
        traineeId: t5.id,
        packageId: pkgPrivate.id,
        ownershipType: 'COACH_AFFILIATED',
        coachId: coachBySlug.get('agamy'),
        commissionPercent: 50,
        totalSessions: 8,
        remainingSessions: 7,
        expiresAt: in25Days,
        status: 'ACTIVE',
        packagePrice: 3200,
        netTotal: 3200,
        totalPaid: 3200,
        remainingBalance: 0,
      },
    });
    await prisma.payment.create({
      data: {
        receiptNumber: 'REC-TEST-1005',
        subscriptionId: s5.id,
        coachId: coachBySlug.get('agamy'),
        amountPaid: 3200,
        paymentMethod: 'INSTAPAY',
        coachCommissionAmount: 1600,
        academyShareAmount: 1600,
        recordedById: adminUser.id,
      },
    });

    // Recent Check-ins
    await prisma.checkIn.createMany({
      data: [
        { traineeId: t1.id, subscriptionId: s1.id, recordedById: receptionUser.id },
        { traineeId: t2.id, subscriptionId: s2.id, recordedById: receptionUser.id },
        { traineeId: t3.id, subscriptionId: s3.id, recordedById: receptionUser.id },
      ],
    });

    // Operational Expenses
    await prisma.expense.createMany({
      data: [
        {
          title: 'أدوات نظافة وتعقيم البساط',
          category: 'CLEANING',
          amount: 350,
          paymentMethod: 'CASH',
          recordedById: receptionUser.id,
        },
        {
          title: 'مياه ومشروبات استقبال',
          category: 'SUPPLIES',
          amount: 200,
          paymentMethod: 'CASH',
          recordedById: receptionUser.id,
        },
        {
          title: 'فاتورة كهرباء الشهر',
          category: 'UTILITIES',
          amount: 1800,
          paymentMethod: 'INSTAPAY',
          recordedById: adminUser.id,
        },
      ],
    });

    // HR Staff & Payroll Adjustments
    const staff1 = await prisma.staff.create({
      data: {
        userId: receptionUser.id,
        fullName: 'محمود مصطفى (الاستقبال)',
        phone: '01044556677',
        jobTitle: 'مسؤول استقبال',
        baseSalary: 5500,
      },
    });
    const staff2 = await prisma.staff.create({
      data: {
        fullName: 'سيد إبراهيم',
        phone: '01144556677',
        jobTitle: 'خدمات ونظافة',
        baseSalary: 4000,
      },
    });
    await prisma.staffAdjustment.createMany({
      data: [
        {
          staffId: staff1.id,
          type: 'ADVANCE',
          amount: 500,
          reason: 'سلفة منتصف الشهر',
          month: now.getMonth() + 1,
          year: now.getFullYear(),
        },
        {
          staffId: staff1.id,
          type: 'BONUS',
          amount: 300,
          reason: 'مكافأة التزام',
          month: now.getMonth() + 1,
          year: now.getFullYear(),
        },
        {
          staffId: staff2.id,
          type: 'ADVANCE',
          amount: 400,
          reason: 'سلفة',
          month: now.getMonth() + 1,
          year: now.getFullYear(),
        },
      ],
    });

    // Website Bookings
    await prisma.bookingRequest.createMany({
      data: [
        {
          athleteName: 'زياد هشام',
          phone: '01022446688',
          programId: kidsProg?.id,
          programLabel: 'Kids Martial Arts',
          mode: 'TRIAL',
          notes: 'عمر الطفل 8 سنوات، يفضل مواعيد الثلاثاء والخميس',
          status: 'NEW',
        },
        {
          athleteName: 'رامي عبد الرحمن',
          phone: '01299887766',
          programId: mmaProg?.id,
          programLabel: '1-on-1 Private Session with Coach Agamy',
          mode: 'PRIVATE',
          notes: 'مهتم بتدريب خاص مسائي',
          status: 'CONTACTED',
        },
        {
          athleteName: 'سلمى عادل',
          phone: '01188776655',
          programId: ladiesProg?.id,
          programLabel: 'Ladies',
          mode: 'TRIAL',
          status: 'NEW',
        },
      ],
    });

    // FAQs
    await prisma.faqItem.createMany({
      data: [
        {
          questionEn: 'DO I NEED PRIOR MARTIAL ARTS EXPERIENCE TO JOIN UFA?',
          questionAr: 'هل أحتاج خبرة سابقة في الفنون القتالية للانضمام؟',
          answerEn: 'Not at all. Every program is structured for beginners and pros alike.',
          answerAr: 'إطلاقاً. جميع برامجنا مصممة لتعليم المبتدئين الأساسيات بأمان خطوة بخطوة.',
          sortOrder: 1,
        },
        {
          questionEn: 'ARE THE LADIES CLASSES COMPLETELY PRIVATE?',
          questionAr: 'هل حصص السيدات في خصوصية تامة؟',
          answerEn: 'Yes. Dedicated women-only time slots led by Coach Fatma Bebo.',
          answerAr: 'نعم. تقام حصص السيدات في أوقات مخصصة للسيدات فقط بقيادة كابتن فاطمة بيبو.',
          sortOrder: 2,
        },
      ],
    });

    // Audit Log
    await prisma.auditLog.create({
      data: {
        userId: adminUser.id,
        action: 'SYSTEM_SEEDED',
        entityType: 'System',
        entityId: 'ufa-initial-seed',
        metadata: { traineesCount: 5, paymentsCount: 5 },
      },
    });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
