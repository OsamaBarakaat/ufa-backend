import { Prisma, PrismaClient } from '@prisma/client';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { extname, join } from 'path';

const prisma = new PrismaClient();
const IMAGES_DIR = join(__dirname, '..', '..', 'ufa-website', 'public', 'images');

function getMimeType(filename: string): string {
  const ext = extname(filename).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.svg') return 'image/svg+xml';
  return 'image/jpeg';
}

async function main() {
  if (!existsSync(IMAGES_DIR)) {
    throw new Error(`Images directory not found: ${IMAGES_DIR}`);
  }

  const files = readdirSync(IMAGES_DIR);
  console.log(`Uploading ${files.length} images to PostgreSQL UploadedFile...`);

  for (const filename of files) {
    const fullPath = join(IMAGES_DIR, filename);
    const buffer = readFileSync(fullPath);
    const mimeType = getMimeType(filename);

    await prisma.uploadedFile.upsert({
      where: { filename },
      update: { mimeType, data: new Uint8Array(buffer) },
      create: { filename, mimeType, data: new Uint8Array(buffer) },
    });
  }
  console.log('All images uploaded to DB!');

  // 1. Update Programs to use /uploads/...
  const programMedia: Record<string, { imageUrl: string; galleryJson: string[] }> = {
    mma: {
      imageUrl: '/uploads/program-mma.jpg',
      galleryJson: ['/uploads/mma.jpg', '/uploads/program-mma.jpg'],
    },
    boxing: {
      imageUrl: '/uploads/program-boxing.jpg',
      galleryJson: ['/uploads/boxing.jpeg', '/uploads/program-boxing.jpg'],
    },
    'jiu-jitsu': {
      imageUrl: '/uploads/program-jiujitsu.jpg',
      galleryJson: ['/uploads/jujitsu.jpg', '/uploads/program-jiujitsu.jpg'],
    },
    ladies: {
      imageUrl: '/uploads/program-ladies.jpg',
      galleryJson: ['/uploads/ladies.jpg', '/uploads/program-ladies.jpg'],
    },
    kids: {
      imageUrl: '/uploads/program-kids.jpg',
      galleryJson: ['/uploads/kids.jpg', '/uploads/program-kids.jpg'],
    },
    kickboxing: {
      imageUrl: '/uploads/program-kickboxing.jpg',
      galleryJson: ['/uploads/program-kickboxing.jpg'],
    },
    wrestling: {
      imageUrl: '/uploads/facility-floor.jpg',
      galleryJson: ['/uploads/facility-floor.jpg', '/uploads/facility-cage.jpg'],
    },
  };

  for (const [slug, media] of Object.entries(programMedia)) {
    await prisma.program.updateMany({
      where: { slug },
      data: {
        imageUrl: media.imageUrl,
        galleryJson: media.galleryJson,
      },
    });
  }
  console.log('Updated Programs media to /uploads/...');

  // 2. Update Coaches to use /uploads/... and hide test coach from public website
  const coachMedia: Record<string, { imageUrl: string; galleryJson: string[] }> = {
    agamy: {
      imageUrl: '/uploads/coach-agamy-a.jpg',
      galleryJson: ['/uploads/coach-agamy-a.jpg', '/uploads/coach-agamy.jpg'],
    },
    hamza: {
      imageUrl: '/uploads/c-hamza.jpg',
      galleryJson: ['/uploads/c-hamza.jpg'],
    },
    fatma: {
      imageUrl: '/uploads/c-fatma.webp',
      galleryJson: ['/uploads/c-fatma.webp', '/uploads/c-fatma2.jpg'],
    },
    mostafa: {
      imageUrl: '/uploads/c-mostafa.jpg',
      galleryJson: ['/uploads/c-mostafa.jpg', '/uploads/c-mostafa2.jpg'],
    },
    osama: {
      imageUrl: '/uploads/c-osama.webp',
      galleryJson: ['/uploads/c-osama.webp', '/uploads/c-osama2.webp'],
    },
    abdo: {
      imageUrl: '/uploads/c-abdo.webp',
      galleryJson: ['/uploads/c-abdo.webp'],
    },
  };

  for (const [slug, media] of Object.entries(coachMedia)) {
    await prisma.coach.updateMany({
      where: { slug },
      data: {
        imageUrl: media.imageUrl,
        galleryJson: media.galleryJson,
      },
    });
  }

  await prisma.coach.updateMany({
    where: { slug: 'coach-tarek-jiujitsu' },
    data: { showOnWebsite: false },
  });
  console.log('Updated Coaches media to /uploads/...');

  // 3. Update hero_media and facilities_media SiteSettings
  const heroSetting = await prisma.siteSetting.findUnique({ where: { key: 'hero_media' } });
  if (heroSetting && typeof heroSetting.valueJson === 'object' && heroSetting.valueJson) {
    const prev = heroSetting.valueJson as Record<string, unknown>;
    await prisma.siteSetting.update({
      where: { key: 'hero_media' },
      data: {
        valueJson: {
          ...prev,
          agamyPhotoUrl: '/uploads/coach-agamy-a.jpg',
          heroPosterUrl: '/uploads/hero-poster.jpg',
        } as Prisma.InputJsonValue,
      },
    });
  }

  const facSetting = await prisma.siteSetting.findUnique({ where: { key: 'facilities_media' } });
  if (facSetting && typeof facSetting.valueJson === 'object' && facSetting.valueJson) {
    const prev = facSetting.valueJson as { items?: Array<Record<string, unknown>> };
    if (Array.isArray(prev.items)) {
      const updatedItems = prev.items.map((item) => {
        const img = String(item.image || '');
        if (img.startsWith('/images/')) {
          return { ...item, image: img.replace('/images/', '/uploads/') };
        }
        return item;
      });
      await prisma.siteSetting.update({
        where: { key: 'facilities_media' },
        data: { valueJson: { ...prev, items: updatedItems } as Prisma.InputJsonValue },
      });
    }
  }
  console.log('Updated SiteSettings media to /uploads/...');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
