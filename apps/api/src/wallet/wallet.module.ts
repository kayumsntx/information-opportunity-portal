import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuthorWalletController } from './author-wallet.controller.js';
import { AdminWalletController } from './admin-wallet.controller.js';
import { WalletService } from './wallet.service.js';

@Global()
@Module({
  imports: [DatabaseModule],
  controllers: [AuthorWalletController, AdminWalletController],
  providers: [WalletService],
  exports: [WalletService],
})
export class WalletModule {}
