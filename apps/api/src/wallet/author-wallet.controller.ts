import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { SystemRole } from '../auth/constants/rbac.constants.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { WalletService } from './wallet.service.js';
import {
  ConvertPointsDto,
  CreatePaymentMethodDto,
  CreateWithdrawalDto,
  UpdatePaymentMethodDto,
} from './dto/wallet.dto.js';

@Controller('api/v1/author-wallet')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(SystemRole.CATEGORY_AUTHOR, SystemRole.SUPER_ADMIN)
export class AuthorWalletController {
  constructor(private readonly walletService: WalletService) {}

  @Get()
  async getMyWallet(@CurrentUser() user: { id: string }) {
    const [wallet, config] = await Promise.all([
      this.walletService.getOrCreateWallet(user.id),
      this.walletService.getEarningsConfig(),
    ]);
    return { wallet, config };
  }

  @Get('transactions')
  getTransactions(
    @CurrentUser() user: { id: string },
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.walletService.getAuthorPointTransactions(
      user.id,
      page ? Math.max(1, Number(page)) : 1,
      limit ? Math.min(50, Math.max(1, Number(limit))) : 20,
    );
  }

  @Get('earnings')
  getEarnings(
    @CurrentUser() user: { id: string },
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.walletService.getAuthorEarningsTransactions(
      user.id,
      page ? Math.max(1, Number(page)) : 1,
      limit ? Math.min(50, Math.max(1, Number(limit))) : 20,
    );
  }

  @Post('convert')
  convertPoints(
    @Body() dto: ConvertPointsDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.walletService.convertPointsToEarnings(user.id, dto);
  }

  @Get('withdrawals')
  getWithdrawals(@CurrentUser() user: { id: string }) {
    return this.walletService.getAuthorWithdrawals(user.id);
  }

  @Post('withdrawals')
  requestWithdrawal(
    @Body() dto: CreateWithdrawalDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.walletService.requestWithdrawal(user.id, dto);
  }

  @Get('payment-methods')
  listPaymentMethods(@CurrentUser() user: { id: string }) {
    return this.walletService.listPaymentMethods(user.id);
  }

  @Post('payment-methods')
  addPaymentMethod(
    @Body() dto: CreatePaymentMethodDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.walletService.addPaymentMethod(user.id, dto);
  }

  @Patch('payment-methods/:id')
  updatePaymentMethod(
    @Param('id') id: string,
    @Body() dto: UpdatePaymentMethodDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.walletService.updatePaymentMethod(id, user.id, dto);
  }
}
