import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ClosingsService } from './closings.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';

@ApiTags('Closings & Dashboard')
@ApiBearerAuth()
@Controller('closings')
export class ClosingsController {
  constructor(private readonly closingsService: ClosingsService) {}

  @Get('owner-dashboard')
  @RequirePermissions('dashboard:owner')
  getOwnerDashboard() {
    return this.closingsService.getOwnerDashboard();
  }

  @Get('daily')
  @RequirePermissions('closings:view_all')
  getDaily(
    @Query('date') date?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.closingsService.getDailyClosing(date, from, to);
  }

  @Get('monthly')
  @RequirePermissions('closings:view_all')
  getMonthly(@Query('month') month?: string, @Query('year') year?: string) {
    return this.closingsService.getMonthlyClosing(
      month ? Number(month) : undefined,
      year ? Number(year) : undefined,
    );
  }
}
