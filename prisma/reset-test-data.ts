import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Cleaning all transactional & test data...');

  await prisma.$transaction([
    prisma.checkIn.deleteMany(),
    prisma.payment.deleteMany(),
    prisma.coachSettlement.deleteMany(),
    prisma.subscriptionFreeze.deleteMany(),
    prisma.subscription.deleteMany(),
    prisma.bookingRequest.deleteMany(),
    prisma.leadNote.deleteMany(),
    prisma.lead.deleteMany(),
    prisma.trainee.deleteMany(),
    prisma.expense.deleteMany(),
    prisma.coach.updateMany({ data: { unsettledSessionsCount: 0 } }),
    prisma.coachTrack.updateMany({ data: { unsettledSessionsCount: 0 } }),
  ]);

  // Remove test coach tarek@ufa.com if present
  const testCoach = await prisma.coach.findUnique({
    where: { slug: 'coach-tarek-jiujitsu' },
  });
  if (testCoach) {
    await prisma.user.deleteMany({ where: { coachId: testCoach.id } });
    await prisma.coachTrack.deleteMany({ where: { coachId: testCoach.id } });
    await prisma.coach.delete({ where: { id: testCoach.id } });
  }

  const [trainees, subs, payments, checkIns, leads, expenses, coaches] =
    await Promise.all([
      prisma.trainee.count(),
      prisma.subscription.count(),
      prisma.payment.count(),
      prisma.checkIn.count(),
      prisma.lead.count(),
      prisma.expense.count(),
      prisma.coach.count(),
    ]);

  console.log('Clean state verified:', {
    trainees,
    subscriptions: subs,
    payments,
    checkIns,
    leads,
    expenses,
    remainingCoaches: coaches,
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
