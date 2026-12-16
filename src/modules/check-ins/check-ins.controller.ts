import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { CheckInsService } from './check-ins.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';

class CheckInDto {
  @IsString()
  identifier!: string;

  @IsOptional()
  @IsString()
  allocationId?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

@ApiTags('Check-Ins')
@ApiBearerAuth()
@Controller('check-ins')
export class CheckInsController {
  constructor(private readonly checkInsService: CheckInsService) {}

  @Get('search')
  @RequirePermissions('checkin:create')
  search(@Query('q') q: string) {
    return this.checkInsService.searchForCheckIn(q ?? '');
  }

  @Get('recent')
  @RequirePermissions('checkin:create')
  recent() {
    return this.checkInsService.recentCheckIns();
  }

  @Post()
  checkIn(@Body() dto: CheckInDto, @CurrentUser() user: AuthenticatedUser) {
    const canCheckInAny =
      user.systemKey === 'SUPER_ADMIN' ||
      user.permissions.includes('*') ||
      user.permissions.includes('checkin:create');

    if (!canCheckInAny && !user.coachId) {
      throw new ForbiddenException('ليس لديك صلاحية تسجيل الحضور');
    }

    return this.checkInsService.checkIn(
      dto.identifier,
      user.id,
      dto.notes,
      canCheckInAny ? undefined : (user.coachId ?? undefined),
      dto.allocationId,
    );
  }
}
