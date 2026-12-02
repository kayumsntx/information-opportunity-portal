import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DatabaseModule } from './database/database.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AdminModule } from './admin/admin.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { AuthorsModule } from './authors/authors.module.js';
import { PostsModule } from './posts/posts.module.js';
import { StorageModule } from './storage/storage.module.js';
import { SearchModule } from './search/search.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { ChatModule } from './chat/chat.module.js';
import { GroupsModule } from './groups/groups.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { WalletModule } from './wallet/wallet.module.js';
import { AdvertisementsModule } from './advertisements/advertisements.module.js';
import { PublicCacheModule } from './common/cache/public-cache.module.js';
import { SeoModule } from './seo/seo.module.js';

@Module({
  imports: [
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 60,
      },
    ]),
    DatabaseModule,
    AuthModule,
    AdminModule,
    CategoriesModule,
    AuthorsModule,
    PostsModule,
    StorageModule,
    SearchModule,
    NotificationsModule,
    ChatModule,
    GroupsModule,
    RealtimeModule,
    WalletModule,
    AdvertisementsModule,
    PublicCacheModule,
    SeoModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
