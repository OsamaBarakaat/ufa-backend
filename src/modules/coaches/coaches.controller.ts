import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CoachCompensationType } from '@prisma/client';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { CoachesService } from './coaches.service';
import { parsePagination } from '../../common/utils/pagination.util';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';

class CreateCoachDto {
  @IsString()
  slug!: string;

  @IsString()
  nameEn!: string;

  @IsString()
  nameAr!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsEmail({}, { message: 'يرجى إدخال بريد إلكتروني صحيح' })
  email!: string;

  @IsString()
  @MinLength(6, { message: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' })
  password!: string;

  @IsString()
  discipline!: string;

  @IsOptional()
  @IsEnum(CoachCompensationType)
  compensationType?: CoachCompensationType;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  commissionPercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlySalary?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  sessionRate?: number;

  @IsOptional()
  @IsBoolean()
  showOnWebsite?: boolean;

  @IsOptional()
  @IsNumber()
  websiteOrder?: number;

  @IsOptional()
  @IsBoolean()
  isFounder?: boolean;

  @IsString()
  websiteTitleEn!: string;

  @IsString()
  websiteTitleAr!: string;

  @IsOptional()
  @IsString()
  bioEn?: string;

  @IsOptional()
  @IsString()
  bioAr?: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsString()
  videoUrl?: string;

  @IsOptional()
  galleryJson?: unknown;
}

class AdjustSessionsDto {
  @IsNumber()
  delta!: number;
}

class CreateCoachTrackDto {
  @IsString()
  nameAr!: string;

  @IsOptional()
  @IsString()
  nameEn?: string;

  @IsOptional()
  @IsString()
  discipline?: string;

  @IsOptional()
  @IsEnum(CoachCompensationType)
  compensationType?: CoachCompensationType;

  @IsOptional()
  @IsNumber()
  @Min(0)
  commissionPercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlySalary?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  sessionRate?: number;
}

class UpdateCoachTrackDto {
  @IsOptional()
  @IsString()
  nameAr?: string;

  @IsOptional()
  @IsString()
  nameEn?: string;

  @IsOptional()
  @IsString()
  discipline?: string;

  @IsOptional()
  @IsEnum(CoachCompensationType)
  compensationType?: CoachCompensationType;

  @IsOptional()
  @IsNumber()
  @Min(0)
  commissionPercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlySalary?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  sessionRate?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

class SettleCoachDto {
  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsBoolean()
  includeSalary?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  trackId?: string;
}

@ApiTags('Coaches')
@ApiBearerAuth()
@Controller('coaches')
export class CoachesController {
  constructor(private readonly coachesService: CoachesService) {}

  @Get('me/portal')
  @RequirePermissions('closings:view_own')
  getMyPortal(
    @CurrentUser() user: AuthenticatedUser,
    @Query('month') month?: string,
    @Query('year') year?: string,
  ) {
    return this.coachesService.getMyPortal(
      user,
      month ? Number(month) : undefined,
      year ? Number(year) : undefined,
    );
  }

  @Get()
  @RequirePermissions('coaches:read')
  findAll(
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.coachesService.findAll(q, parsePagination(page, pageSize));
  }

  @Get(':id')
  @RequirePermissions('coaches:read')
  findOne(@Param('id') id: string) {
    return this.coachesService.findOne(id);
  }

  @Post()
  @RequirePermissions('coaches:write')
  create(@Body() dto: CreateCoachDto, @CurrentUser() user: AuthenticatedUser) {
    return this.coachesService.create(dto, user.id);
  }

  @Patch(':id')
  @RequirePermissions('coaches:write')
  update(
    @Param('id') id: string,
    @Body() dto: Record<string, unknown>,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.coachesService.update(id, dto, user.id);
  }

  @Patch(':id/toggle-active')
  @RequirePermissions('coaches:write')
  toggleActive(
    @Param('id') id: string,
    @Body() dto: { isActive: boolean },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.coachesService.toggleActive(id, Boolean(dto.isActive), user.id);
  }

  @Delete(':id')
  @RequirePermissions('coaches:write')
  remove(
    @Param('id') id: string,
    @Query('mode') mode: 'transfer_coach' | 'transfer_agamy' | 'unassigned' = 'unassigned',
    @Query('targetCoachId') targetCoachId: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.coachesService.remove(id, mode, targetCoachId, user.id);
  }

  @Get(':id/settlement')
  @RequirePermissions('closings:view_own')
  getSettlement(
    @Param('id') id: string,
    @Query('from') fromStr: string,
    @Query('to') toStr: string,
    @Query('trackId') trackId: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const now = new Date();
    const from = fromStr
      ? new Date(`${fromStr}T00:00:00`)
      : new Date(now.getFullYear(), now.getMonth(), 1);
    const to = toStr
      ? new Date(`${toStr}T23:59:59.999`)
      : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    return this.coachesService.getSettlement(id, from, to, user, trackId);
  }

  @Post(':id/tracks')
  @RequirePermissions('coaches:write')
  createTrack(
    @Param('id') id: string,
    @Body() dto: CreateCoachTrackDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.coachesService.createTrack(id, dto, user.id);
  }

  @Patch(':id/tracks/:trackId')
  @RequirePermissions('coaches:write')
  updateTrack(
    @Param('id') id: string,
    @Param('trackId') trackId: string,
    @Body() dto: UpdateCoachTrackDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.coachesService.updateTrack(id, trackId, dto, user.id);
  }

  @Delete(':id/tracks/:trackId')
  @RequirePermissions('coaches:write')
  deleteTrack(
    @Param('id') id: string,
    @Param('trackId') trackId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.coachesService.deleteTrack(id, trackId, user.id);
  }

  @Patch(':id/tracks/:trackId/sessions')
  @RequirePermissions('coaches:write')
  adjustTrackSessions(
    @Param('id') id: string,
    @Param('trackId') trackId: string,
    @Body() dto: AdjustSessionsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.coachesService.adjustTrackSessions(
      id,
      trackId,
      Number(dto.delta),
      user.id,
    );
  }

  @Patch(':id/sessions')
  @RequirePermissions('coaches:write')
  adjustSessions(
    @Param('id') id: string,
    @Body() dto: AdjustSessionsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.coachesService.adjustSessions(id, Number(dto.delta), user.id);
  }

  @Post(':id/settle')
  @RequirePermissions('coaches:write')
  settle(
    @Param('id') id: string,
    @Body() dto: SettleCoachDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const now = new Date();
    const from = dto.from
      ? new Date(`${dto.from}T00:00:00`)
      : new Date(now.getFullYear(), now.getMonth(), 1);
    const to = dto.to
      ? new Date(`${dto.to}T23:59:59.999`)
      : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    return this.coachesService.settleCoach(
      id,
      {
        from,
        to,
        includeSalary: dto.includeSalary,
        notes: dto.notes,
        trackId: dto.trackId,
      },
      user.id,
    );
  }

  @Delete(':id/settlements/:settlementId')
  @RequirePermissions('coaches:write')
  undoSettlement(
    @Param('id') id: string,
    @Param('settlementId') settlementId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.coachesService.undoSettlement(id, settlementId, user.id);
  }
}
