import {
  Body,
  Controller,
  Delete,
  Get,
  Module,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Discipline, Prisma } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
} from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import {
  Public,
  RequirePermissions,
} from '../../common/decorators/permissions.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';

class CreateProgramDto {
  @IsString()
  slug!: string;

  @IsEnum(Discipline)
  discipline!: Discipline;

  @IsOptional()
  @IsInt()
  priority?: number;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @IsString()
  nameEn!: string;

  @IsString()
  nameAr!: string;

  @IsString()
  eyebrowEn!: string;

  @IsString()
  eyebrowAr!: string;

  @IsString()
  taglineEn!: string;

  @IsString()
  taglineAr!: string;

  @IsString()
  shortDescriptionEn!: string;

  @IsString()
  shortDescriptionAr!: string;

  @IsString()
  fullDescriptionEn!: string;

  @IsString()
  fullDescriptionAr!: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsString()
  videoUrl?: string;

  @IsOptional()
  galleryJson?: unknown;

  @IsOptional()
  @IsString()
  ageOrFocusEn?: string;

  @IsOptional()
  @IsString()
  ageOrFocusAr?: string;

  @IsOptional()
  @IsString()
  intensityEn?: string;

  @IsOptional()
  @IsString()
  intensityAr?: string;

  @IsOptional()
  @IsString()
  leadCoachId?: string;

  @IsOptional()
  @IsString()
  leadCoachLabelEn?: string;

  @IsOptional()
  @IsString()
  leadCoachLabelAr?: string;

  @IsOptional()
  benefitsJson?: Record<string, unknown>;

  @IsOptional()
  classStructureJson?: unknown;

  @IsOptional()
  scheduleJson?: unknown;
}

class CreateFaqDto {
  @IsString()
  questionEn!: string;

  @IsString()
  questionAr!: string;

  @IsString()
  answerEn!: string;

  @IsString()
  answerAr!: string;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

class CreateDynamicSectionDto {
  @IsString()
  slug!: string;

  @IsString()
  titleEn!: string;

  @IsString()
  titleAr!: string;

  @IsOptional()
  @IsString()
  subtitleEn?: string;

  @IsOptional()
  @IsString()
  subtitleAr?: string;

  contentJson!: Record<string, unknown>;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

@ApiTags('Website CMS')
@Controller('cms')
export class CmsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Public()
  @Get('site-data')
  async getPublicSiteData() {
    const [programs, coaches, faqs, settings, sections] = await Promise.all([
      this.prisma.program.findMany({
        where: { isPublished: true },
        include: {
          leadCoach: { select: { id: true, nameEn: true, nameAr: true, slug: true } },
        },
        orderBy: { priority: 'asc' },
      }),
      this.prisma.coach.findMany({
        where: { isActive: true, showOnWebsite: true },
        orderBy: { websiteOrder: 'asc' },
      }),
      this.prisma.faqItem.findMany({
        where: { isPublished: true },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.siteSetting.findMany(),
      this.prisma.dynamicSection.findMany({
        where: { isPublished: true },
        orderBy: { sortOrder: 'asc' },
      }),
    ]);

    return { programs, coaches, faqs, settings, sections };
  }

  @ApiBearerAuth()
  @Get('programs')
  @RequirePermissions('cms:read')
  listPrograms() {
    return this.prisma.program.findMany({
      include: { leadCoach: { select: { id: true, nameEn: true, nameAr: true } } },
      orderBy: { priority: 'asc' },
    });
  }

  @ApiBearerAuth()
  @Post('programs')
  @RequirePermissions('cms:write')
  async createProgram(
    @Body() dto: CreateProgramDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const prog = await this.prisma.program.create({
      data: {
        ...dto,
        galleryJson: dto.galleryJson as Prisma.InputJsonValue | undefined,
        benefitsJson: dto.benefitsJson as Prisma.InputJsonValue | undefined,
        classStructureJson: dto.classStructureJson as Prisma.InputJsonValue | undefined,
        scheduleJson: dto.scheduleJson as Prisma.InputJsonValue | undefined,
      },
    });
    await this.audit.log({
      userId: user.id,
      action: 'CMS_PROGRAM_CREATED',
      entityType: 'Program',
      entityId: prog.id,
    });
    return prog;
  }

  @ApiBearerAuth()
  @Patch('programs/:id')
  @RequirePermissions('cms:write')
  async updateProgram(
    @Param('id') id: string,
    @Body() dto: Record<string, unknown>,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const prog = await this.prisma.program.update({
      where: { id },
      data: dto as Prisma.ProgramUpdateInput,
    });
    await this.audit.log({
      userId: user.id,
      action: 'CMS_PROGRAM_UPDATED',
      entityType: 'Program',
      entityId: id,
    });
    return prog;
  }

  @ApiBearerAuth()
  @Delete('programs/:id')
  @RequirePermissions('cms:write')
  deleteProgram(@Param('id') id: string) {
    return this.prisma.program.delete({ where: { id } });
  }

  @ApiBearerAuth()
  @Get('faqs')
  @RequirePermissions('cms:read')
  listFaqs() {
    return this.prisma.faqItem.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  @ApiBearerAuth()
  @Post('faqs')
  @RequirePermissions('cms:write')
  createFaq(@Body() dto: CreateFaqDto) {
    return this.prisma.faqItem.create({ data: dto });
  }

  @ApiBearerAuth()
  @Patch('faqs/:id')
  @RequirePermissions('cms:write')
  updateFaq(
    @Param('id') id: string,
    @Body()
    dto: Partial<{
      questionEn: string;
      questionAr: string;
      answerEn: string;
      answerAr: string;
      sortOrder: number;
      isPublished: boolean;
    }>,
  ) {
    return this.prisma.faqItem.update({
      where: { id },
      data: dto,
    });
  }

  @ApiBearerAuth()
  @Delete('faqs/:id')
  @RequirePermissions('cms:write')
  deleteFaq(@Param('id') id: string) {
    return this.prisma.faqItem.delete({ where: { id } });
  }

  @ApiBearerAuth()
  @Get('settings')
  @RequirePermissions('cms:read')
  listSettings() {
    return this.prisma.siteSetting.findMany();
  }

  @ApiBearerAuth()
  @Put('settings/:key')
  @RequirePermissions('cms:write')
  upsertSetting(
    @Param('key') key: string,
    @Body() body: { valueJson: Record<string, unknown> },
  ) {
    return this.prisma.siteSetting.upsert({
      where: { key },
      update: { valueJson: body.valueJson as Prisma.InputJsonValue },
      create: { key, valueJson: body.valueJson as Prisma.InputJsonValue },
    });
  }

  @ApiBearerAuth()
  @Get('sections')
  @RequirePermissions('cms:read')
  listSections() {
    return this.prisma.dynamicSection.findMany({
      orderBy: { sortOrder: 'asc' },
    });
  }

  @ApiBearerAuth()
  @Post('sections')
  @RequirePermissions('cms:write')
  createSection(@Body() dto: CreateDynamicSectionDto) {
    return this.prisma.dynamicSection.create({
      data: {
        ...dto,
        contentJson: dto.contentJson as Prisma.InputJsonValue,
      },
    });
  }
}

@Module({
  controllers: [CmsController],
})
export class CmsModule {}
