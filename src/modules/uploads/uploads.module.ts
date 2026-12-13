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
import { existsSync, mkdirSync } from 'fs';
import { diskStorage } from 'multer';
import { tmpdir } from 'os';
import { extname, join } from 'path';
import { Public } from '../../common/decorators/permissions.decorator';

const UPLOAD_DIR = process.env.VERCEL
  ? join(tmpdir(), 'uploads')
  : join(process.cwd(), 'uploads');
if (!existsSync(UPLOAD_DIR)) {
  mkdirSync(UPLOAD_DIR, { recursive: true });
}

@ApiTags('Uploads')
@Controller('uploads')
export class UploadsController {
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: UPLOAD_DIR,
        filename: (_req, file, cb) => {
          const unique = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
          cb(null, `${unique}${extname(file.originalname) || '.bin'}`);
        },
      }),
      limits: { fileSize: 100 * 1024 * 1024 },
    }),
  )
  uploadFile(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('لم يتم إرفاق ملف');
    }
    const baseUrl = process.env.API_PUBLIC_URL || 'http://localhost:4000/api';
    return {
      filename: file.filename,
      url: `${baseUrl}/uploads/${file.filename}`,
      mimeType: file.mimetype,
    };
  }

  @Public()
  @Get(':filename')
  serveFile(@Param('filename') filename: string, @Res() res: Response) {
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '');
    const filePath = join(UPLOAD_DIR, safeName);
    if (!existsSync(filePath)) {
      throw new NotFoundException('الملف غير موجود');
    }
    return res.sendFile(filePath);
  }
}

@Module({
  controllers: [UploadsController],
})
export class UploadsModule {}
