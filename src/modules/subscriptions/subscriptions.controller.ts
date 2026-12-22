import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OwnershipType, PaymentMethod } from '@prisma/client';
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
import { Type } from 'class-transformer';
import { SubscriptionsService } from './subscriptions.service';
import { parsePagination } from '../../common/utils/pagination.util';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';

class CreatePackageDto {
  @IsString()
  nameEn!: string;

  @IsString()
  nameAr!: string;

  @IsOptional()
  @IsString()
  programId?: string;

  @IsInt()
  @Min(1)
  sessionCount!: number;

  @IsInt()
  @Min(1)
  durationDays!: number;

  @IsNumber()
  @Min(0)
  priceEgp!: number;
}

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

class CreateSubscriptionDto {
  @IsString()
  traineeId!: string;

  @IsOptional()
  @IsString()
  packageId?: string;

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

class FreezeDto {
  @IsInt()
  @Min(1)
  days!: number;

  @IsOptional()
  @IsString()
  reason?: string;
}

class AdjustSessionsDto {
  @IsInt()
  delta!: number;

  @IsOptional()
  @IsString()
  allocationId?: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

@ApiTags('Subscriptions & Packages')
@ApiBearerAuth()
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  @Get('packages')
  @RequirePermissions('trainees:read')
  listPackages() {
    return this.subscriptionsService.listPackages();
  }

  @Post('packages')
  @RequirePermissions('packages:write')
  createPackage(@Body() dto: CreatePackageDto) {
    return this.subscriptionsService.createPackage(dto);
  }

  @Post()
  @RequirePermissions('subscriptions:write')
  create(
    @Body() dto: CreateSubscriptionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.subscriptionsService.createSubscription(dto, user.id);
  }

  @Post(':id/freeze')
  @RequirePermissions('subscriptions:write')
  freeze(
    @Param('id') id: string,
    @Body() dto: FreezeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.subscriptionsService.freezeSubscription(
      id,
      dto.days,
      dto.reason,
      user.id,
    );
  }

  @Post(':id/resume')
  @RequirePermissions('subscriptions:write')
  resume(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.subscriptionsService.resumeSubscription(id, user.id);
  }

  @Patch(':id/sessions')
  @RequirePermissions('subscriptions:write')
  adjustSessions(
    @Param('id') id: string,
    @Body() dto: AdjustSessionsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.subscriptionsService.adjustRemainingSessions(
      id,
      dto.delta,
      dto.allocationId,
      dto.reason,
      user.id,
    );
  }

  @Get('expiring-soon')
  @RequirePermissions('trainees:read')
  getExpiringSoon(
    @CurrentUser() user: AuthenticatedUser,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.subscriptionsService.getExpiringSoon(
      user,
      q,
      parsePagination(page, pageSize),
    );
  }

  @Get('ended')
  @RequirePermissions('trainees:read')
  getEndedSubscriptions(
    @CurrentUser() user: AuthenticatedUser,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.subscriptionsService.getEndedSubscriptions(
      user,
      q,
      parsePagination(page, pageSize),
    );
  }
}
