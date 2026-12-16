import {
  BadRequestException,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { existsSync } from 'fs';
import { memoryStorage } from 'multer';
import { tmpdir } from 'os';
import { extname, join } from 'path';
import { Public } from '../../common/decorators/permissions.decorator';
import { PrismaService } from '../../prisma/prisma.service';

const LEGACY_UPLOAD_DIR = process.env.VERCEL
  ? join(tmpdir(), 'uploads')
  : join(process.cwd(), 'uploads');

const MAX_UPLOAD_BYTES = 4.5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 4 * 1024 * 1024;
const ALLOWED_VIDEO_MIMES = ['video/mp4', 'video/webm', 'video/quicktime'];

@ApiTags('Uploads')
@Controller('uploads')
export class UploadsController {
  constructor(private readonly prisma: PrismaService) {}

  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_UPLOAD_BYTES },
    }),
  )
  async uploadFile(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('لم يتم إرفاق ملف');
    }

    if (file.mimetype?.startsWith('video/')) {
      if (!ALLOWED_VIDEO_MIMES.includes(file.mimetype)) {
        throw new BadRequestException(
          'صيغة الفيديو غير مدعومة. الصيغ المسموحة: MP4, WEBM, MOV',
        );
      }
      if (file.size > MAX_VIDEO_BYTES) {
        throw new BadRequestException(
          'حجم الفيديو يتجاوز الحد الأقصى للسيرفر (4 ميجابايت)',
        );
      }
    }

    const unique = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    const filename = `${unique}${extname(file.originalname) || '.bin'}`;

    await this.prisma.uploadedFile.create({
      data: {
        filename,
        mimeType: file.mimetype || 'application/octet-stream',
        data: new Uint8Array(file.buffer),
      },
    });

    return {
      filename,
      url: `/uploads/${filename}`,
      mimeType: file.mimetype,
    };
  }

  @Public()
  @Get(':filename')
  async serveFile(@Param('filename') filename: string, @Res() res: Response) {
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '');
    const record = await this.prisma.uploadedFile.findUnique({
      where: { filename: safeName },
    });

    if (record) {
      res.setHeader('Content-Type', record.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.send(Buffer.from(record.data));
    }

    const legacyPath = join(LEGACY_UPLOAD_DIR, safeName);
    if (existsSync(legacyPath)) {
      return res.sendFile(legacyPath);
    }

    throw new NotFoundException('الملف غير موجود');
  }
}

@Module({
  controllers: [UploadsController],
})
export class UploadsModule {}
