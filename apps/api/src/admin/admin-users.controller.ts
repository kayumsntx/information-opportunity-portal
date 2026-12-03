import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import { AdminUsersService } from './admin-users.service.js';
import {
  AdminUserQueryDto,
  UpdateUserRolesDto,
  UpdateUserStatusDto,
} from './dto/admin-users.dto.js';

@ApiTags('Admin / Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('api/v1/admin/users')
export class AdminUsersController {
  constructor(private readonly adminUsersService: AdminUsersService) {}

  @Get()
  @Permissions('users.read')
  @ApiOperation({ summary: 'List registered users with search, role, and status filters' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Users retrieved successfully' })
  async findAll(@Query() query: AdminUserQueryDto) {
    return this.adminUsersService.findAllUsers(query);
  }

  @Get(':id')
  @Permissions('users.read')
  @ApiOperation({ summary: 'Get detailed user profile, roles, and author info' })
  @ApiResponse({ status: HttpStatus.OK, description: 'User retrieved successfully' })
  async findById(@Param('id') id: string) {
    return this.adminUsersService.findUserById(id);
  }

  @Put(':id/roles')
  @HttpCode(HttpStatus.OK)
  @Permissions('users.assign_role')
  @ApiOperation({ summary: 'Replace assigned roles for a user and revoke active sessions' })
  @ApiResponse({ status: HttpStatus.OK, description: 'User roles updated successfully' })
  async updateRoles(
    @Param('id') id: string,
    @Body() dto: UpdateUserRolesDto,
    @CurrentUser('id') currentAdminId: string,
  ) {
    return this.adminUsersService.updateUserRoles(id, dto, currentAdminId);
  }

  @Patch(':id/status')
  @HttpCode(HttpStatus.OK)
  @Permissions('users.suspend')
  @ApiOperation({ summary: 'Suspend, ban, deactivate, or activate a user account' })
  @ApiResponse({ status: HttpStatus.OK, description: 'User status updated successfully' })
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser('id') currentAdminId: string,
  ) {
    return this.adminUsersService.updateUserStatus(id, dto, currentAdminId);
  }

  @Get(':id/role-history')
  @Permissions('users.read')
  @ApiOperation({ summary: 'Get role assignment and revocation history for a user' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Role history retrieved successfully' })
  async getRoleHistory(@Param('id') id: string) {
    return this.adminUsersService.getUserRoleHistory(id);
  }
}
