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
import { ExpenseCategory, PaymentMethod, Prisma } from '@prisma/client';
import { IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import {
  buildPaginatedResult,
  parsePagination,
} from '../../common/utils/pagination.util';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';

class CreateExpenseDto {
  @IsString()
  title!: string;

  @IsEnum(ExpenseCategory)
  category!: ExpenseCategory;

  @IsNumber()
  @Min(1)
  amount!: number;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsString()
  notes?: string;
}

class UpdateExpenseDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsEnum(ExpenseCategory)
  category?: ExpenseCategory;

  @IsOptional()
  @IsNumber()
  @Min(1)
  amount?: number;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsString()
  notes?: string;
}

@ApiTags('Expenses')
@ApiBearerAuth()
@Controller('expenses')
export class ExpensesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('expenses:read')
  async list(
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const where: Prisma.ExpenseWhereInput = q?.trim()
      ? {
          OR: [
            { title: { contains: q.trim(), mode: 'insensitive' } },
            { notes: { contains: q.trim(), mode: 'insensitive' } },
          ],
        }
      : {};

    const pagination = parsePagination(page, pageSize);
    if (!pagination) {
      return this.prisma.expense.findMany({
        where,
        orderBy: { incurredAt: 'desc' },
      });
    }

    const [items, total] = await Promise.all([
      this.prisma.expense.findMany({
        where,
        orderBy: { incurredAt: 'desc' },
        skip: pagination.skip,
        take: pagination.take,
      }),
      this.prisma.expense.count({ where }),
    ]);

    return buildPaginatedResult(items, total, pagination);
  }

  @Post()
  @RequirePermissions('expenses:create')
  async create(@Body() dto: CreateExpenseDto, @CurrentUser() user: AuthenticatedUser) {
    const expense = await this.prisma.expense.create({
      data: {
        title: dto.title.trim(),
        category: dto.category,
        amount: dto.amount,
        paymentMethod: dto.paymentMethod ?? PaymentMethod.CASH,
        recordedById: user.id,
        notes: dto.notes?.trim() || null,
      },
    });
    await this.audit.log({
      userId: user.id,
      action: 'EXPENSE_CREATED',
      entityType: 'Expense',
      entityId: expense.id,
      metadata: { title: expense.title, amount: dto.amount, category: dto.category },
    });
    return expense;
  }

  @Patch(':id')
  @RequirePermissions('closings:view_all')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateExpenseDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const existing = await this.prisma.expense.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('المصروف غير موجود');

    const updated = await this.prisma.expense.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.amount !== undefined ? { amount: dto.amount } : {}),
        ...(dto.paymentMethod !== undefined ? { paymentMethod: dto.paymentMethod } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
      },
    });

    await this.audit.log({
      userId: user.id,
      action: 'EXPENSE_UPDATED',
      entityType: 'Expense',
      entityId: id,
      metadata: { title: updated.title, amount: Number(updated.amount) },
    });

    return updated;
  }

  @Delete(':id')
  @RequirePermissions('closings:view_all')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    const existing = await this.prisma.expense.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('المصروف غير موجود');

    await this.prisma.expense.delete({ where: { id } });

    await this.audit.log({
      userId: user.id,
      action: 'EXPENSE_DELETED',
      entityType: 'Expense',
      entityId: id,
      metadata: { title: existing.title, amount: Number(existing.amount) },
    });

    return { deleted: true };
  }
}

@Module({
  controllers: [ExpensesController],
})
export class ExpensesModule {}
