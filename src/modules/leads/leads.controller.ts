import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Discipline, LeadSource, LeadStatus } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { LeadsService } from './leads.service';
import { parsePagination } from '../../common/utils/pagination.util';

class CreateLeadDto {
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @IsString()
  @IsNotEmpty()
  phone!: string;

  @IsOptional()
  @IsString()
  whatsappPhone?: string;

  @IsOptional()
  @IsEnum(Discipline)
  discipline?: Discipline;

  @IsOptional()
  @IsEnum(LeadSource)
  source?: LeadSource;

  @IsOptional()
  @IsEnum(LeadStatus)
  status?: LeadStatus;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  followUpAt?: string | null;

  @IsOptional()
  @IsString()
  assignedToId?: string;
}

class UpdateLeadDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  fullName?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  phone?: string;

  @IsOptional()
  @IsString()
  whatsappPhone?: string | null;

  @IsOptional()
  @IsEnum(Discipline)
  discipline?: Discipline | null;

  @IsOptional()
  @IsEnum(LeadSource)
  source?: LeadSource;

  @IsOptional()
  @IsEnum(LeadStatus)
  status?: LeadStatus;

  @IsOptional()
  @IsString()
  notes?: string | null;

  @IsOptional()
  @IsString()
  followUpAt?: string | null;

  @IsOptional()
  @IsString()
  lastContactedAt?: string | null;

  @IsOptional()
  @IsString()
  assignedToId?: string | null;
}

class AddLeadNoteDto {
  @IsString()
  @IsNotEmpty()
  content!: string;

  @IsOptional()
  @IsEnum(LeadStatus)
  status?: LeadStatus;

  @IsOptional()
  @IsString()
  followUpAt?: string | null;

  @IsOptional()
  @IsBoolean()
  markContacted?: boolean;
}

@ApiTags('New Leads')
@ApiBearerAuth()
@Controller('leads')
export class LeadsController {
  constructor(private readonly leadsService: LeadsService) {}

  @Get()
  @RequirePermissions('leads:read')
  list(
    @Query('status') status?: LeadStatus,
    @Query('source') source?: LeadSource,
    @Query('search') search?: string,
    @Query('dueOnly') dueOnly?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.leadsService.list({
      status,
      source,
      search,
      dueOnly: dueOnly === 'true',
      pagination: parsePagination(page, pageSize),
    });
  }

  @Get('stats')
  @RequirePermissions('leads:read')
  stats() {
    return this.leadsService.stats();
  }

  @Post()
  @RequirePermissions('leads:write')
  create(
    @Body() dto: CreateLeadDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.leadsService.create(dto, user.id);
  }

  @Patch(':id')
  @RequirePermissions('leads:write')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateLeadDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.leadsService.update(id, dto, user.id);
  }

  @Post(':id/notes')
  @RequirePermissions('leads:write')
  addNote(
    @Param('id') id: string,
    @Body() dto: AddLeadNoteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.leadsService.addNote(id, dto, user.id);
  }

  @Delete(':id')
  @RequirePermissions('leads:write')
  remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.leadsService.remove(id, user.id);
  }
}
