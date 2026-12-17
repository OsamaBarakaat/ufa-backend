import { Body, Controller, Get, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BookingMode, BookingStatus, Prisma } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import {
  buildPaginatedResult,
  parsePagination,
} from '../../common/utils/pagination.util';
import {
  Public,
  RequirePermissions,
} from '../../common/decorators/permissions.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';

class CreateBookingDto {
  @IsString()
  athleteName!: string;

  @IsString()
  phone!: string;

  @IsOptional()
  @IsString()
  programId?: string;

  @IsString()
  programLabel!: string;

  @IsOptional()
  @IsEnum(BookingMode)
  mode?: BookingMode;

  @IsOptional()
  @IsString()
  notes?: string;
}

class UpdateBookingStatusDto {
  @IsEnum(BookingStatus)
  status!: BookingStatus;
}

@ApiTags('Website Bookings')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Post()
  createPublic(@Body() dto: CreateBookingDto) {
    return this.prisma.bookingRequest.create({
      data: {
        athleteName: dto.athleteName,
        phone: dto.phone,
        programId: dto.programId,
        programLabel: dto.programLabel,
        mode: dto.mode ?? BookingMode.TRIAL,
        notes: dto.notes,
      },
    });
  }

  @ApiBearerAuth()
  @Get()
  @RequirePermissions('bookings:read')
  async list(
    @Query('q') q?: string,
    @Query('status') status?: BookingStatus,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const where: Prisma.BookingRequestWhereInput = {
      ...(status ? { status } : {}),
      ...(q?.trim()
        ? {
            OR: [
              { athleteName: { contains: q.trim(), mode: 'insensitive' } },
              { phone: { contains: q.trim() } },
              { programLabel: { contains: q.trim(), mode: 'insensitive' } },
              { notes: { contains: q.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const include = {
      program: {
        select: {
          id: true,
          nameEn: true,
          nameAr: true,
          slug: true,
          discipline: true,
        },
      },
    };

    const pagination = parsePagination(page, pageSize);
    if (!pagination) {
      return this.prisma.bookingRequest.findMany({
        where,
        include,
        orderBy: { createdAt: 'desc' },
      });
    }

    const [items, total] = await Promise.all([
      this.prisma.bookingRequest.findMany({
        where,
        include,
        orderBy: { createdAt: 'desc' },
        skip: pagination.skip,
        take: pagination.take,
      }),
      this.prisma.bookingRequest.count({ where }),
    ]);

    return buildPaginatedResult(items, total, pagination);
  }

  @ApiBearerAuth()
  @Patch(':id/status')
  @RequirePermissions('bookings:write')
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateBookingStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.prisma.bookingRequest.update({
      where: { id },
      data: { status: dto.status, handledById: user.id },
    });
  }
}

@Module({
  controllers: [BookingsController],
})
export class BookingsModule {}
