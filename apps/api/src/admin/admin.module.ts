import { Module } from '@nestjs/common';
import { RolesController } from './roles.controller.js';
import { RolesService } from './roles.service.js';
import { AdminReportsController } from './admin-reports.controller.js';
import { AdminReportsService } from './admin-reports.service.js';
import { AdminUsersController } from './admin-users.controller.js';
import { AdminUsersService } from './admin-users.service.js';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [RolesController, AdminReportsController, AdminUsersController],
  providers: [RolesService, AdminReportsService, AdminUsersService],
  exports: [RolesService, AdminReportsService, AdminUsersService],
})
export class AdminModule {}
