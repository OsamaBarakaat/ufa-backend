import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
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
import { parsePagination } from '../../common/utils/pagination.util';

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

  @Get('today')
  @RequirePermissions('checkin:create')
  today() {
    return this.checkInsService.getTodayCheckIns();
  }

  @Get('recent')
  @RequirePermissions('checkin:create')
  recent() {
    return this.checkInsService.recentCheckIns();
  }

  @Get('history')
  @RequirePermissions('checkin:create')
  history(
    @Query('date') date?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('q') q?: string,
    @Query('coachId') coachId?: string,
    @Query('discipline') discipline?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.checkInsService.getHistory({
      date,
      from,
      to,
      q,
      coachId,
      discipline,
      pagination: parsePagination(page, pageSize),
    });
  }

  @Post()
  @RequirePermissions('checkin:create')
  checkIn(@Body() dto: CheckInDto, @CurrentUser() user: AuthenticatedUser) {
    return this.checkInsService.checkIn(
      dto.identifier,
      user.id,
      dto.notes,
      dto.allocationId,
    );
  }

  @Delete(':id')
  @RequirePermissions('checkin:create')
  undoCheckIn(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.checkInsService.undoCheckIn(id, user.id);
  }
}
