import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { ChatModule } from '../chat/chat.module.js';
import { GroupsModule } from '../groups/groups.module.js';
import { ChatGateway } from './chat.gateway.js';

@Module({
  imports: [AuthModule, DatabaseModule, ChatModule, GroupsModule],
  providers: [ChatGateway],
  exports: [ChatGateway],
})
export class RealtimeModule {}
