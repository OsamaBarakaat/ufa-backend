import { Body, Controller, Get, Post, Query } from '@nestjs/common';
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
  @RequirePermissions('checkin:create')
  checkIn(@Body() dto: CheckInDto, @CurrentUser() user: AuthenticatedUser) {
    return this.checkInsService.checkIn(dto.identifier, user.id, dto.notes);
  }
}
