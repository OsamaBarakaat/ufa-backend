import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // 1. Update all 7 programs with videoUrl + galleryJson if missing
  const programMedia: Record<string, { videoUrl: string; galleryJson: string[] }> = {
    kids: {
      videoUrl: '/videos/intro1.mp4',
      galleryJson: ['/images/kids.jpg', '/images/kids2.jpg', '/images/kids3.jpg', '/images/kids4.jpg'],
    },
    mma: {
      videoUrl: '/videos/intro1.mp4',
      galleryJson: ['/images/mma.jpg', '/images/mma2.jpg', '/images/mma3.jpg'],
    },
    kickboxing: {
      videoUrl: '/videos/intro1.mp4',
      galleryJson: ['/images/kickboxing.jpg', '/images/kickboxing2.jpg', '/images/kickboxing3.jpg'],
    },
    boxing: {
      videoUrl: '/videos/intro1.mp4',
      galleryJson: ['/images/boxing.jpg', '/images/boxing2.jpg', '/images/boxing3.jpg'],
    },
    'jiu-jitsu': {
      videoUrl: '/videos/intro1.mp4',
      galleryJson: ['/images/jiujitsu.jpg', '/images/jiujitsu2.jpg', '/images/jiujitsu3.jpg'],
    },
    ladies: {
      videoUrl: '/videos/intro1.mp4',
      galleryJson: ['/images/ladies.jpg', '/images/ladies2.jpg', '/images/ladies3.jpg'],
    },
    wrestling: {
      videoUrl: '/videos/intro1.mp4',
      galleryJson: ['/images/wrestling.jpg', '/images/wrestling2.jpg', '/images/wrestling3.jpg'],
    },
  };

  for (const [slug, media] of Object.entries(programMedia)) {
    const existing = await prisma.program.findUnique({ where: { slug } });
    if (existing) {
      await prisma.program.update({
        where: { slug },
        data: {
          videoUrl: existing.videoUrl || media.videoUrl,
          galleryJson:
            Array.isArray(existing.galleryJson) && existing.galleryJson.length > 0
              ? existing.galleryJson
              : media.galleryJson,
        },
      });
    }
  }

  // 2. Update all 6 coaches with videoUrl, galleryJson, bioEn, bioAr if missing
  const coachMedia: Record<
    string,
    { videoUrl: string; galleryJson: string[]; bioEn: string; bioAr: string }
  > = {
    agamy: {
      videoUrl: '/videos/intro1.mp4',
      galleryJson: ['/images/coach-agamy-a.jpg', '/images/coach-agamy-b.jpg', '/images/coach-agamy-c.jpg', '/images/coach-agamy-d.jpg'],
      bioEn:
        'Co-founder of Ultimate Fight Academy and active head coach on the mats every day—building youth discipline, pro MMA athletes, and 1-on-1 private clients.',
      bioAr:
        'الشريك المؤسس لأكاديمية UFA والمدرب الرئيسي على البساط كل يوم — يجمع بين تدريب النشء، مقاتلي الـ MMA المحترفين، وجلسات التدريب الفردية.',
    },
    fatma: {
      videoUrl: '/videos/intro1.mp4',
      galleryJson: ['/images/c-fatma.webp', '/images/c-fatma2.jpg'],
      bioEn:
        'Undefeated Pro MMA Fighter (2-0), African Wrestling Gold Medalist, and African Sambo Gold Medalist leading UFA Ladies & MMA.',
      bioAr:
        'مقاتلة MMA محترفة بسجل (2-0)، حاصلة على الميدالية الذهبية لأفريقيا في المصارعة وذهبية أفريقيا في السامبو.',
    },
    mostafa: {
      videoUrl: '/videos/intro1.mp4',
      galleryJson: ['/images/c-mostafa.jpg', '/images/c-mostafa2.jpg'],
      bioEn:
        'Dedicated Kickboxing & Muay Thai Coach focused on crisp footwork, timing, combination flow, and fight conditioning.',
      bioAr:
        'مدرب كيك بوكسينج ومواي تاي متخصص في حركة القدمين، التوقيت، السلاسل الهجومية، واللياقة القتالية.',
    },
    osama: {
      videoUrl: '/videos/intro1.mp4',
      galleryJson: ['/images/c-osama.webp', '/images/c-osama2.jpg'],
      bioEn:
        'Brazilian Jiu-Jitsu Black Belt and Arab Jiu-Jitsu Champion leading Gi and No-Gi grappling programs at UFA.',
      bioAr:
        'حاصل على الحزام الأسود في الجوجيتسو البرازيلية وبطل الجوجيتسو العربي، يقود برامج الـ Gi و No-Gi في الأكاديمية.',
    },
    abdo: {
      videoUrl: '/videos/intro1.mp4',
      galleryJson: ['/images/c-abdo.webp', '/images/c-abdo2.jpg'],
      bioEn:
        'MMA & Combat Conditioning Coach specializing in transitional wrestling, cage control, and high-output fight cardio.',
      bioAr:
        'مدرب MMA وإعداد بدني متخصص في المصارعة الانتقالية، السيطرة داخل القفص، واللياقة القتالية العالية.',
    },
    hamza: {
      videoUrl: '/videos/intro1.mp4',
      galleryJson: ['/images/c-hamza.jpg', '/images/c-hamza2.jpg'],
      bioEn:
        'Freestyle and MMA Wrestling Coach focused on explosive takedowns, clinch control, and mat dominance.',
      bioAr:
        'مدرب مصارعة حرة ومصارعة MMA يركز على الإسقاطات السريعة، السيطرة في الالتحام، والهيمنة الأرضية.',
    },
  };

  for (const [slug, media] of Object.entries(coachMedia)) {
    const existing = await prisma.coach.findUnique({ where: { slug } });
    if (existing) {
      await prisma.coach.update({
        where: { slug },
        data: {
          videoUrl: existing.videoUrl || media.videoUrl,
          galleryJson:
            Array.isArray(existing.galleryJson) && existing.galleryJson.length > 0
              ? existing.galleryJson
              : media.galleryJson,
          bioEn: existing.bioEn || media.bioEn,
          bioAr: existing.bioAr || media.bioAr,
        },
      });
    }
  }

  // 3. Ensure all 4 FAQs exist
  const defaultFaqs = [
    {
      questionEn: 'DO I NEED PRIOR MARTIAL ARTS EXPERIENCE TO JOIN UFA?',
      questionAr: 'هل أحتاج خبرة سابقة في الفنون القتالية للانضمام؟',
      answerEn: 'Not at all. Every program is structured so beginners learn safe fundamentals step-by-step alongside experienced coaches.',
      answerAr: 'إطلاقاً. جميع برامجنا مصممة لتعليم المبتدئين الأساسيات بأمان خطوة بخطوة مع مدربين محترفين.',
      sortOrder: 1,
    },
    {
      questionEn: 'HOW DOES THE KIDS PROGRAM WORK?',
      questionAr: 'كيف يعمل برنامج الأطفال في الأكاديمية؟',
      answerEn: 'Classes are grouped by age (5–9 and 10–14) and focus on discipline, anti-bullying confidence, coordination, and real martial arts fundamentals.',
      answerAr: 'تنقسم الحصص حسب الفئة العمرية (5–9 و 10–14 سنة) وتركز على الانضباط والثقة بالنفس والدفاع عن النفس.',
      sortOrder: 2,
    },
    {
      questionEn: 'CAN I BOOK 1-ON-1 PRIVATE SESSIONS WITH COACH AGAMY?',
      questionAr: 'هل يمكنني حجز جلسات خاصة 1-on-1 مع كابتن عجمي؟',
      answerEn: 'Yes. Co-Founder Coach Agamy offers dedicated 1-on-1 private sessions for kids, MMA athletes, and personal combat conditioning.',
      answerAr: 'نعم. يقدم الشريك المؤسس كابتن عجمي جلسات تدريب فردية خاصة للأطفال ومقاتلي MMA واللياقة القتالية.',
      sortOrder: 3,
    },
    {
      questionEn: 'ARE THE LADIES CLASSES COMPLETELY PRIVATE?',
      questionAr: 'هل حصص السيدات في خصوصية تامة؟',
      answerEn: 'Yes. Our Ladies program runs in dedicated women-only time slots led by Pro MMA Fighter Coach Fatma Bebo.',
      answerAr: 'نعم. تقام حصص السيدات في أوقات مخصصة للسيدات فقط بقيادة البطلة المحترفة كابتن فاطمة بيبو.',
      sortOrder: 4,
    },
  ];

  const existingFaqs = await prisma.faqItem.findMany();
  for (const faq of defaultFaqs) {
    const exists = existingFaqs.some(
      (f) => f.questionEn.toLowerCase() === faq.questionEn.toLowerCase(),
    );
    if (!exists) {
      await prisma.faqItem.create({ data: { ...faq, isPublished: true } });
    }
  }

  // 4. Upsert hero_media
  const existingHero = await prisma.siteSetting.findUnique({ where: { key: 'hero_media' } });
  if (!existingHero) {
    await prisma.siteSetting.create({
      data: {
        key: 'hero_media',
        valueJson: {
          heroVideoUrl: '/videos/intro1.mp4',
          heroPosterUrl: '/images/ufa.jpg',
          agamyPhotoUrl: '/images/coach-agamy-a.jpg',
          agamyVideoUrl: '/videos/intro1.mp4',
        },
      },
    });
  }

  // 5. Upsert facilities_media
  const existingFac = await prisma.siteSetting.findUnique({ where: { key: 'facilities_media' } });
  if (!existingFac) {
    await prisma.siteSetting.create({
      data: {
        key: 'facilities_media',
        valueJson: {
          items: [
            {
              id: 'mma-cage',
              titleEn: 'Pro MMA Octagon Cage',
              titleAr: 'قفص الـ MMA الاحترافي',
              descriptionEn: 'Full-spec padded octagon cage for wall wrestling, grappling control, and live MMA rounds.',
              descriptionAr: 'قفص أوكتاجون احترافي مبطن بالكامل لتدريبات مصارعة الحائط وجولات الـ MMA.',
              image: '/images/facility-cage.jpg',
              specsEn: '24 ft Competition Octagon',
              specsAr: 'قفص بطولات 24 قدم',
            },
            {
              id: 'boxing-ring',
              titleEn: 'Championship Boxing Ring',
              titleAr: 'حلبة الملاكمة الاحترافية',
              descriptionEn: 'Elevated competition boxing ring built for crisp footwork, technical sparring, and mitt work.',
              descriptionAr: 'حلبة ملاكمة مرتفعة بأرضية ممتصة للصدمات لتدريبات الميتس والسبارينج.',
              image: '/images/facility-ring.jpg',
              specsEn: '4-Rope Competition Setup',
              specsAr: '4 حبال للمنافسات',
            },
            {
              id: 'sandbags-zone',
              titleEn: 'Heavy Sandbags Zone',
              titleAr: 'منطقة الساند باجز',
              descriptionEn: 'Dedicated heavy leather punching bags, banana Muay Thai bags, and conditioning rigs.',
              descriptionAr: 'صف متكامل من أكياس الملاكمة الجلدية الثقيلة وأكياس المواي تاي.',
              image: '/images/facility-sandbags.jpg',
              specsEn: 'Heavy & Thai Bags',
              specsAr: 'أكياس ثقيلة ومواي تاي',
            },
            {
              id: 'mat-floor',
              titleEn: 'Shock-Absorbing Mat Floor',
              titleAr: 'أرضية البساط والفلور',
              descriptionEn: 'High-density tatami and wrestling mats sanitized daily for kids, BJJ, wrestling, and safe takedowns.',
              descriptionAr: 'أرضية تاتامي وبساط عالي الكثافة معقمة يومياً للأطفال والجوجيتسو والمصارعة.',
              image: '/images/facility-floor.jpg',
              specsEn: '40mm Tatami Mats',
              specsAr: 'تاتامي 40 مم',
            },
          ],
        },
      },
    });
  }

  // 6. Merge googleMapsUrl into academy_info
  const existingInfo = await prisma.siteSetting.findUnique({ where: { key: 'academy_info' } });
  const prevInfo = (existingInfo?.valueJson as Record<string, unknown>) || {};
  await prisma.siteSetting.upsert({
    where: { key: 'academy_info' },
    update: {
      valueJson: {
        ...prevInfo,
        googleMapsUrl: (prevInfo.googleMapsUrl as string) || 'https://maps.app.goo.gl/1oeTfcbZSSqe42sL9',
      },
    },
    create: {
      key: 'academy_info',
      valueJson: {
        mobile: '01032858805',
        email: 'info@ufa-academy.eg',
        location: '6 of October City Club - Gate 7',
        locationAr: 'نادي مدينة 6 أكتوبر - بوابة 7',
        googleMapsUrl: 'https://maps.app.goo.gl/1oeTfcbZSSqe42sL9',
        hours: 'Sat – Thu: 10:00 AM – 10:30 PM | Fri: 2:00 PM – 9:00 PM',
        hoursAr: 'السبت – الخميس: 10:00 ص – 10:30 م | الجمعة: 2:00 م – 9:00 م',
        holidaysEn: 'Official national holidays announced on Instagram',
        holidaysAr: 'يتم الإعلان عن الإجازات الرسمية عبر إنستجرام',
        instagramUrl: 'https://www.instagram.com/ufaegy',
      },
    },
  });

  // 7. Upsert legal_pages
  const existingLegal = await prisma.siteSetting.findUnique({ where: { key: 'legal_pages' } });
  if (!existingLegal) {
    await prisma.siteSetting.create({
      data: {
        key: 'legal_pages',
        valueJson: {
          privacyAr: 'تحترم أكاديمية UFA خصوصية جميع المتدربين وأولياء الأمور ولا تشارك البيانات الشخصية مع أي طرف ثالث.',
          privacyEn: 'UFA Academy respects the privacy of all athletes and parents and never shares personal data with third parties.',
          termsAr: 'تخضع جميع الاشتراكات والحصص التدريبية للوائح السلامة والانضباط داخل أكاديمية UFA.',
          termsEn: 'All memberships and training sessions are subject to UFA Academy safety and code-of-conduct policies.',
        },
      },
    });
  }

  // 8. Ensure marquee_config has top & bottom strips
  const existingMarquee = await prisma.siteSetting.findUnique({ where: { key: 'marquee_config' } });
  const prevMq = (existingMarquee?.valueJson as Record<string, unknown>) || {};
  if (!prevMq.top || !prevMq.bottom) {
    await prisma.siteSetting.upsert({
      where: { key: 'marquee_config' },
      update: {
        valueJson: {
          top: {
            enabled: typeof prevMq.enabled === 'boolean' ? prevMq.enabled : true,
            itemsEn: Array.isArray(prevMq.itemsEn) && prevMq.itemsEn.length > 0
              ? prevMq.itemsEn
              : ['UNLEASH YOUR WARRIOR', 'KIDS MARTIAL ARTS', 'MMA', 'KICKBOXING', 'BOXING', 'JIU-JITSU', 'LADIES ONLY', '6 OF OCTOBER CITY CLUB - GATE 7'],
            itemsAr: Array.isArray(prevMq.itemsAr) && prevMq.itemsAr.length > 0
              ? prevMq.itemsAr
              : ['أطلق العنان للمقاتل بداخلك', 'فنون قتالية للأطفال', 'فنون القتال المختلطة MMA', 'كيك بوكسينج', 'ملاكمة', 'جوجيتسو', 'حصص خاصة للسيدات', 'نادي مدينة 6 أكتوبر - بوابة 7'],
          },
          bottom: {
            enabled: true,
            itemsEn: ['UNLEASH YOUR WARRIOR', 'PRO & AMATEUR FIGHTERS', 'REAL MARTIAL ARTS', '6 OF OCTOBER CITY CLUB - GATE 7', '1-ON-1 PRIVATE COACHING'],
            itemsAr: ['أطلق العنان للمقاتل بداخلك', 'مقاتلون محترفون وهواة', 'فنون قتالية حقيقية', 'نادي مدينة 6 أكتوبر - بوابة 7', 'تدريب خاص فردي 1-ON-1'],
          },
        },
      },
      create: {
        key: 'marquee_config',
        valueJson: {
          top: {
            enabled: true,
            itemsEn: ['UNLEASH YOUR WARRIOR', 'KIDS MARTIAL ARTS', 'MMA', 'KICKBOXING', 'BOXING', 'JIU-JITSU', 'LADIES ONLY', '6 OF OCTOBER CITY CLUB - GATE 7'],
            itemsAr: ['أطلق العنان للمقاتل بداخلك', 'فنون قتالية للأطفال', 'فنون القتال المختلطة MMA', 'كيك بوكسينج', 'ملاكمة', 'جوجيتسو', 'حصص خاصة للسيدات', 'نادي مدينة 6 أكتوبر - بوابة 7'],
          },
          bottom: {
            enabled: true,
            itemsEn: ['UNLEASH YOUR WARRIOR', 'PRO & AMATEUR FIGHTERS', 'REAL MARTIAL ARTS', '6 OF OCTOBER CITY CLUB - GATE 7', '1-ON-1 PRIVATE COACHING'],
            itemsAr: ['أطلق العنان للمقاتل بداخلك', 'مقاتلون محترفون وهواة', 'فنون قتالية حقيقية', 'نادي مدينة 6 أكتوبر - بوابة 7', 'تدريب خاص فردي 1-ON-1'],
          },
        },
      },
    });
  }

  console.log('Full CMS database sync complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
