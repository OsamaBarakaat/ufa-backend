import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Discipline, OwnershipType } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { TraineesService } from './trainees.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';

class CreateTraineeDto {
  @IsString()
  fullName!: string;

  @IsString()
  phone!: string;

  @IsOptional()
  @IsString()
  whatsappPhone?: string;

  @IsEnum(Discipline)
  discipline!: Discipline;

  @IsEnum(OwnershipType)
  ownershipType!: OwnershipType;

  @IsOptional()
  @IsString()
  coachId?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

@ApiTags('Trainees')
@ApiBearerAuth()
@Controller('trainees')
export class TraineesController {
  constructor(private readonly traineesService: TraineesService) {}

  @Get()
  @RequirePermissions('trainees:read')
  findAll(@Query('q') q: string | undefined, @CurrentUser() user: AuthenticatedUser) {
    return this.traineesService.findAll(q, user);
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
}
