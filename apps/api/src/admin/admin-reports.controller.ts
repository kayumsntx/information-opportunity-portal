import {
  Controller,
  Get,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { SystemRole } from '../auth/constants/rbac.constants.js';
import { ReportStatus } from '../generated/prisma/enums.js';
import { AdminReportsService, ReviewChatReportDto } from './admin-reports.service.js';

@Controller('api/v1/admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(SystemRole.SUPER_ADMIN)
export class AdminReportsController {
  constructor(private readonly adminReportsService: AdminReportsService) {}

  @Get('chat-reports')
  listChatReports(@Query('status') status?: ReportStatus) {
    return this.adminReportsService.listChatReports(status);
  }

  @Get('group-reports')
  listGroupReports(@Query('status') status?: ReportStatus) {
    return this.adminReportsService.listGroupReports(status);
  }

  @Patch('chat-reports/:id')
  reviewReport(
    @Param('id') id: string,
    @Body() dto: ReviewChatReportDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.adminReportsService.reviewReport(id, user.id, dto);
  }
}
