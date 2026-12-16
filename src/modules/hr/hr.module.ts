import {
  Body,
  Controller,
  Delete,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AdjustmentType, Prisma } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import {
  buildPaginatedResult,
  parsePagination,
} from '../../common/utils/pagination.util';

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

class UpdateStaffDto {
  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  jobTitle?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  baseSalary?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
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

  @IsOptional()
  @IsString()
  recordedAt?: string;
}

class UpdateAdjustmentDto {
  @IsOptional()
  @IsEnum(AdjustmentType)
  type?: AdjustmentType;

  @IsOptional()
  @IsNumber()
  @Min(1)
  amount?: number;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  recordedAt?: string;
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
      include: { adjustments: { orderBy: { recordedAt: 'desc' }, take: 20 } },
      orderBy: { fullName: 'asc' },
    });
  }

  @Get('staff/:id')
  @RequirePermissions('hr:manage')
  async getStaff(@Param('id') id: string) {
    const staff = await this.prisma.staff.findUnique({
      where: { id },
      include: { adjustments: { orderBy: { recordedAt: 'desc' } } },
    });
    if (!staff) throw new NotFoundException('الموظف غير موجود');
    return staff;
  }

  @Post('staff')
  @RequirePermissions('hr:manage')
  createStaff(@Body() dto: CreateStaffDto) {
    return this.prisma.staff.create({ data: dto });
  }

  @Patch('staff/:id')
  @RequirePermissions('hr:manage')
  updateStaff(@Param('id') id: string, @Body() dto: UpdateStaffDto) {
    return this.prisma.staff.update({ where: { id }, data: dto });
  }

  @Delete('staff/:id')
  @RequirePermissions('hr:manage')
  async deleteStaff(@Param('id') id: string) {
    await this.prisma.$transaction([
      this.prisma.staffAdjustment.deleteMany({ where: { staffId: id } }),
      this.prisma.staff.delete({ where: { id } }),
    ]);
    return { deleted: true, id };
  }

  @Post('adjustments')
  @RequirePermissions('hr:manage')
  addAdjustment(@Body() dto: CreateAdjustmentDto) {
    const recordedAt = dto.recordedAt ? new Date(dto.recordedAt) : new Date();
    return this.prisma.staffAdjustment.create({
      data: {
        staffId: dto.staffId,
        type: dto.type,
        amount: dto.amount,
        reason: dto.reason,
        month: dto.month,
        year: dto.year,
        recordedAt,
      },
    });
  }

  @Patch('adjustments/:id')
  @RequirePermissions('hr:manage')
  updateAdjustment(@Param('id') id: string, @Body() dto: UpdateAdjustmentDto) {
    const recordedAt = dto.recordedAt ? new Date(dto.recordedAt) : undefined;
    return this.prisma.staffAdjustment.update({
      where: { id },
      data: {
        ...(dto.type ? { type: dto.type } : {}),
        ...(dto.amount !== undefined ? { amount: dto.amount } : {}),
        ...(dto.reason !== undefined ? { reason: dto.reason } : {}),
        ...(recordedAt
          ? {
              recordedAt,
              month: recordedAt.getMonth() + 1,
              year: recordedAt.getFullYear(),
            }
          : {}),
      },
    });
  }

  @Delete('adjustments/:id')
  @RequirePermissions('hr:manage')
  async deleteAdjustment(@Param('id') id: string) {
    await this.prisma.staffAdjustment.delete({ where: { id } });
    return { deleted: true, id };
  }

  @Get('payroll')
  @RequirePermissions('hr:manage')
  async getPayroll(
    @Query('month') monthStr?: string,
    @Query('year') yearStr?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const now = new Date();
    const month = monthStr ? Number(monthStr) : now.getMonth() + 1;
    const year = yearStr ? Number(yearStr) : now.getFullYear();

    const where: Prisma.StaffWhereInput = {
      isActive: true,
      ...(q?.trim()
        ? {
            OR: [
              { fullName: { contains: q.trim(), mode: 'insensitive' } },
              { jobTitle: { contains: q.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const pagination = parsePagination(page, pageSize);
    const [staff, total] = await Promise.all([
      this.prisma.staff.findMany({
        where,
        include: {
          adjustments: { where: { month, year } },
        },
        orderBy: { createdAt: 'desc' },
        ...(pagination ? { skip: pagination.skip, take: pagination.take } : {}),
      }),
      pagination ? this.prisma.staff.count({ where }) : Promise.resolve(0),
    ]);

    const rows = staff.map((s) => {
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

    if (!pagination) return rows;
    return buildPaginatedResult(rows, total, pagination);
  }
}

@Module({
  controllers: [HrController],
})
export class HrModule {}
