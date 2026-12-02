import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { SystemRole } from '../auth/constants/rbac.constants.js';
import { WithdrawalStatus } from '../generated/prisma/enums.js';
import { WalletService } from './wallet.service.js';
import {
  CreatePointRuleDto,
  MarkWithdrawalPaidDto,
  RejectWithdrawalDto,
  UpdateEarningsConfigDto,
  UpdatePointRuleDto,
} from './dto/wallet.dto.js';

@Controller('api/v1/admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(SystemRole.SUPER_ADMIN)
export class AdminWalletController {
  constructor(private readonly walletService: WalletService) {}

  @Get('author-wallets')
  listWallets() {
    return this.walletService.adminListWallets();
  }

  @Get('withdrawals')
  listWithdrawals(@Query('status') status?: WithdrawalStatus) {
    return this.walletService.adminListWithdrawals(status);
  }

  @Patch('withdrawals/:id/approve')
  approveWithdrawal(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.walletService.approveWithdrawal(id, user.id);
  }

  @Patch('withdrawals/:id/reject')
  rejectWithdrawal(
    @Param('id') id: string,
    @Body() dto: RejectWithdrawalDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.walletService.rejectWithdrawal(id, user.id, dto.rejectionReason);
  }

  @Patch('withdrawals/:id/paid')
  markPaid(
    @Param('id') id: string,
    @Body() dto: MarkWithdrawalPaidDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.walletService.markWithdrawalPaid(id, user.id, dto.paymentReference);
  }

  @Get('point-rules')
  listPointRules() {
    return this.walletService.listPointRules();
  }

  @Post('point-rules')
  createPointRule(
    @Body() dto: CreatePointRuleDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.walletService.createPointRule(dto, user.id);
  }

  @Patch('point-rules/:id')
  updatePointRule(
    @Param('id') id: string,
    @Body() dto: UpdatePointRuleDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.walletService.updatePointRule(id, dto, user.id);
  }

  @Delete('point-rules/:id')
  deletePointRule(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.walletService.deletePointRule(id, user.id);
  }

  @Get('earnings/config')
  getEarningsConfig() {
    return this.walletService.getEarningsConfig();
  }

  @Patch('earnings/config')
  updateEarningsConfig(
    @Body() dto: UpdateEarningsConfigDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.walletService.updateEarningsConfig(dto, user.id);
  }

  @Get('earnings/reports')
  getEarningsReports() {
    return this.walletService.adminGetEarningsReports();
  }
}
