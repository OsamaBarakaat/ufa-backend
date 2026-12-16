import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Discipline, OwnershipType, PaymentMethod } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { TraineesService } from './trainees.service';
import { parsePagination } from '../../common/utils/pagination.util';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';

class SplitAllocationDto {
  @IsString()
  coachId!: string;

  @IsOptional()
  @IsString()
  coachTrackId?: string;

  @IsInt()
  @Min(1)
  sessions!: number;
}

class InitialSubscriptionDto {
  @IsOptional()
  @IsEnum(OwnershipType)
  ownershipType?: OwnershipType;

  @IsOptional()
  @IsString()
  coachId?: string;

  @IsOptional()
  @IsString()
  coachTrackId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SplitAllocationDto)
  allocations?: SplitAllocationDto[];

  @IsInt()
  @Min(1)
  totalSessions!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  durationDays?: number;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  expiresAt?: string;

  @IsNumber()
  @Min(0)
  packagePrice!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  discountAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  initialPaidAmount?: number;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsString()
  notes?: string;
}

class CreateTraineeDto {
  @IsString()
  fullName!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  whatsappPhone?: string;

  @IsOptional()
  @IsEnum(Discipline)
  discipline?: Discipline;

  @IsOptional()
  @IsEnum(OwnershipType)
  ownershipType?: OwnershipType;

  @IsOptional()
  @IsString()
  coachId?: string;

  @IsOptional()
  @IsString()
  coachTrackId?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  healthNotes?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => InitialSubscriptionDto)
  subscription?: InitialSubscriptionDto;
}

class UpdateTraineeDto {
  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  whatsappPhone?: string | null;

  @IsOptional()
  @IsEnum(Discipline)
  discipline?: Discipline;

  @IsOptional()
  @IsString()
  notes?: string | null;

  @IsOptional()
  @IsString()
  healthNotes?: string | null;
}

@ApiTags('Trainees')
@ApiBearerAuth()
@Controller('trainees')
export class TraineesController {
  constructor(private readonly traineesService: TraineesService) {}

  @Get()
  @RequirePermissions('trainees:read')
  findAll(
    @Query('q') q: string | undefined,
    @Query('status') status: string | undefined,
    @Query('page') page: string | undefined,
    @Query('pageSize') pageSize: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.traineesService.findAll(
      q,
      user,
      status,
      parsePagination(page, pageSize),
    );
  }

  @Get(':id')
  @RequirePermissions('trainees:read')
  findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.traineesService.findOne(id, user);
  }

  @Post()
  @RequirePermissions('trainees:write')
  create(@Body() dto: CreateTraineeDto, @CurrentUser() user: AuthenticatedUser) {
    return this.traineesService.create(dto, user.id);
  }

  @Patch(':id')
  @RequirePermissions('trainees:write')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateTraineeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.traineesService.update(id, dto, user.id);
  }
}
