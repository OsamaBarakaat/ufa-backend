import { Body, Controller, Get, Module, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AdjustmentType } from '@prisma/client';
import { IsEnum, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';

class CreateStaffDto {
  @IsString()
  fullName!: string;

  @IsString()
  phone!: string;

  @IsString()
  jobTitle!: string;

  @IsNumber()
  @Min(0)
  baseSalary!: number;
}

class CreateAdjustmentDto {
  @IsString()
  staffId!: string;

  @IsEnum(AdjustmentType)
  type!: AdjustmentType;

  @IsNumber()
  @Min(1)
  amount!: number;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsInt()
  month!: number;

  @IsInt()
  year!: number;
}

@ApiTags('HR & Payroll')
@ApiBearerAuth()
@Controller('hr')
export class HrController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('staff')
  @RequirePermissions('hr:manage')
  listStaff() {
    return this.prisma.staff.findMany({
      include: { adjustments: { orderBy: { recordedAt: 'desc' }, take: 10 } },
      orderBy: { fullName: 'asc' },
    });
  }

  @Post('staff')
  @RequirePermissions('hr:manage')
  createStaff(@Body() dto: CreateStaffDto) {
    return this.prisma.staff.create({ data: dto });
  }

  @Post('adjustments')
  @RequirePermissions('hr:manage')
  addAdjustment(@Body() dto: CreateAdjustmentDto) {
    return this.prisma.staffAdjustment.create({ data: dto });
  }

  @Get('payroll')
  @RequirePermissions('hr:manage')
  async getPayroll(@Query('month') monthStr?: string, @Query('year') yearStr?: string) {
    const now = new Date();
    const month = monthStr ? Number(monthStr) : now.getMonth() + 1;
    const year = yearStr ? Number(yearStr) : now.getFullYear();

    const staff = await this.prisma.staff.findMany({
      where: { isActive: true },
      include: {
        adjustments: { where: { month, year } },
      },
    });

    return staff.map((s) => {
      const advances = s.adjustments
        .filter((a) => a.type === 'ADVANCE')
        .reduce((acc, a) => acc + Number(a.amount), 0);
      const bonuses = s.adjustments
        .filter((a) => a.type === 'BONUS')
        .reduce((acc, a) => acc + Number(a.amount), 0);
      const deductions = s.adjustments
        .filter((a) => a.type === 'DEDUCTION')
        .reduce((acc, a) => acc + Number(a.amount), 0);
      const base = Number(s.baseSalary);
      return {
        id: s.id,
        fullName: s.fullName,
        jobTitle: s.jobTitle,
        baseSalary: base,
        advances,
        bonuses,
        deductions,
        netPayable: base + bonuses - advances - deductions,
      };
    });
  }
}

@Module({
  controllers: [HrController],
})
export class HrModule {}
