import { Body, Controller, Delete, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsEmail, IsOptional, IsString, MinLength } from 'class-validator';
import { RbacService } from './rbac.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';

class CreateRoleDto {
  @IsString()
  key!: string;

  @IsString()
  nameEn!: string;

  @IsString()
  nameAr!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsArray()
  @IsString({ each: true })
  permissionIds!: string[];
}

class UpdateRolePermissionsDto {
  @IsArray()
  @IsString({ each: true })
  permissionIds!: string[];
}

class CreateUserDto {
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsString()
  @MinLength(6)
  password!: string;

  @IsString()
  fullName!: string;

  @IsOptional()
  @IsString()
  fullNameAr?: string;

  @IsString()
  roleId!: string;

  @IsOptional()
  @IsString()
  coachId?: string;
}

class ToggleUserDto {
  @IsBoolean()
  isActive!: boolean;
}

@ApiTags('RBAC & Users')
@ApiBearerAuth()
@Controller('rbac')
export class RbacController {
  constructor(private readonly rbacService: RbacService) {}

  @Get('permissions')
  @RequirePermissions('roles:manage')
  listPermissions() {
    return this.rbacService.listPermissions();
  }

  @Get('roles')
  @RequirePermissions('roles:manage')
  listRoles() {
    return this.rbacService.listRoles();
  }

  @Post('roles')
  @RequirePermissions('roles:manage')
  createRole(@Body() dto: CreateRoleDto, @CurrentUser() user: AuthenticatedUser) {
    return this.rbacService.createRole(dto, user.id);
  }

  @Patch('roles/:id')
  @RequirePermissions('roles:manage')
  updateRole(
    @Param('id') id: string,
    @Body()
    dto: {
      nameEn?: string;
      nameAr?: string;
      description?: string;
      permissionIds: string[];
    },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rbacService.updateRole(id, dto, user.id);
  }

  @Put('roles/:id/permissions')
  @RequirePermissions('roles:manage')
  updateRolePermissions(
    @Param('id') id: string,
    @Body() dto: UpdateRolePermissionsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rbacService.updateRolePermissions(id, dto.permissionIds, user.id);
  }

  @Get('users')
  @RequirePermissions('roles:manage')
  listUsers() {
    return this.rbacService.listUsers();
  }

  @Post('users')
  @RequirePermissions('roles:manage')
  createUser(@Body() dto: CreateUserDto, @CurrentUser() user: AuthenticatedUser) {
    return this.rbacService.createUser(dto, user.id);
  }

  @Patch('users/:id/status')
  @RequirePermissions('roles:manage')
  toggleUser(
    @Param('id') id: string,
    @Body() dto: ToggleUserDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rbacService.toggleUserActive(id, dto.isActive, user.id);
  }

  @Put('users/:id/permissions')
  @RequirePermissions('roles:manage')
  updateUserPermissions(
    @Param('id') id: string,
    @Body() dto: { grantedIds?: string[]; revokedIds?: string[] },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rbacService.updateUserPermissions(
      id,
      dto.grantedIds ?? [],
      dto.revokedIds ?? [],
      user.id,
    );
  }

  @Delete('users/:id')
  @RequirePermissions('roles:manage')
  deleteUser(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.rbacService.deleteUser(id, user.id);
  }
}
