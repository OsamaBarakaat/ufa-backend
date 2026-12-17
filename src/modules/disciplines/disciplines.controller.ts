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
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { DisciplinesService } from './disciplines.service';

class CreateDisciplineDto {
  @IsOptional()
  @IsString()
  key?: string;

  @IsString()
  @IsNotEmpty({ message: 'اسم الرياضة بالعربي مطلوب' })
  nameAr!: string;

  @IsOptional()
  @IsString()
  nameEn?: string;

  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  coachIds?: string[];
}

class UpdateDisciplineDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  nameAr?: string;

  @IsOptional()
  @IsString()
  nameEn?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  coachIds?: string[];
}

@Controller('disciplines')
export class DisciplinesController {
  constructor(private readonly service: DisciplinesService) {}

  @Get()
  findAll(@Query('includeInactive') includeInactive?: string) {
    return this.service.findAll(includeInactive === 'true');
  }

  @Post()
  @RequirePermissions('coaches:write')
  create(@Body() dto: CreateDisciplineDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('coaches:write')
  update(@Param('id') id: string, @Body() dto: UpdateDisciplineDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('coaches:write')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
