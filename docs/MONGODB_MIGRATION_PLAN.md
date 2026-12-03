# MongoDB & Mongoose Migration Plan — Information & Opportunity Portal

> **Status:** Audit & Planning Phase Only (No production database changes or Prisma removals performed).  
> **Goal:** Plan a clean, production-safe migration from **PostgreSQL + Prisma 7 (`@prisma/adapter-pg`)** to **MongoDB Atlas + Mongoose** while preserving all existing NestJS APIs, Next.js frontend routes, JWT/refresh-token auth, RBAC, Socket.IO real-time chat/notifications, and Render deployment.

---

## 1. Current Database Architecture

- **Database:** PostgreSQL 18 (Render Managed PostgreSQL: `information-portal-db`)
- **ORM:** Prisma 7 (`prisma@7.10.1`, `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`, `pg@8.23.1`)
- **Schema:** `apps/api/prisma/schema.prisma` (**46 models**, **25 enums**)
- **Config:** `apps/api/prisma.config.ts`
- **Migrations:** 9 chronological SQL migrations under `apps/api/prisma/migrations/`
- **Connection Layer:** `apps/api/src/database/prisma.service.ts` + `apps/api/src/database/database.module.ts`
- **Frontend Impact:** Minimal/None, provided NestJS DTO response shapes (`id` strings, pagination objects, enum strings, ISO timestamps) are preserved.

---

## 2. Preserved PostgreSQL Files & Commands

All existing PostgreSQL assets are preserved intact during planning:
- `docs/POSTGRESQL_REFERENCE.md` — PSQL, Prisma, `pg_dump`/`pg_restore`, and Render connection reference.
- `apps/api/prisma/schema.prisma` & `apps/api/prisma.config.ts`
- `apps/api/prisma/migrations/*` (all 9 SQL migrations + `migration_lock.toml`)
- `apps/api/prisma/seed.ts` & `apps/api/scripts/bootstrap-admin.ts`
- `apps/api/package.json` scripts (`prisma:generate`, `prisma:migrate`, `prisma:migrate:deploy`, `prisma:studio`, `seed`, `bootstrap:admin`)

---

## 3. Target MongoDB Architecture

- **Database:** MongoDB (MongoDB Atlas M0/M10+ replica set — required for multi-document ACID transactions)
- **ODM:** Mongoose (`mongoose` + `@nestjs/mongoose`)
- **Backend:** Existing NestJS 12 application (`apps/api`)
- **Frontend:** Existing Next.js 16 application (`apps/web`) — API contracts unchanged
- **Auth & RBAC:** Existing JWT access tokens + hashed opaque refresh tokens + `RolesGuard` / `PermissionsGuard`
- **Real-Time:** Existing Socket.IO (`ChatGateway`)
- **Deployment:** Existing Render Web Services (`information-opportunity-portal` API & `information-opportunity-portal-frontend` Web)

---

## 4. Proposed MongoDB Collection Design (Document-Oriented)

Rather than 1:1 copying 46 relational tables, join/lookup tables and tightly coupled 1:1 records are evaluated for **embedding** vs **referencing** (`ObjectId`):

| # | Collection | Design Choice & Embedded Docs | Key Fields & ObjectId References | Indexes & Unique Constraints | Validation |
|---|---|---|---|---|---|
| 1 | `users` | Embed `profile` (1:1 `UserProfile`) directly inside `users` to avoid joins on auth/chat lookups; keep `roleIds` (`ObjectId[]` -> `roles`) | `email`, `phone`, `passwordHash`, `status`, `emailVerified`, `profile: { firstName, lastName, displayName, avatarUrl, bio, location, country, preferredLanguage, showOnlineStatus, lastSeenAt }`, `roleIds: ObjectId[]` | Unique: `email`, `phone` (sparse); Index: `status`, `createdAt` | Mongoose schema enums (`AccountStatus`), lowercase trim `email` |
| 2 | `user_sessions` | Separate collection (unbounded growth per user/device, TTL auto-cleanup) | `userId` (`ObjectId` -> `users`), `tokenHash`, `deviceInfo`, `ipAddress`, `userAgent`, `isRevoked`, `expiresAt` | Unique: `tokenHash`; Index: `userId`; TTL Index on `expiresAt` (`expireAfterSeconds: 0`) | Required `userId`, `tokenHash`, `expiresAt` |
| 3 | `roles` | Embed `permissionNames: string[]` or `permissionIds: ObjectId[]` -> `permissions` (eliminates `RolePermission` join collection) | `name`, `description`, `isSystem`, `permissionIds: ObjectId[]` | Unique: `name` | Required `name`, `isSystem` boolean |
| 4 | `permissions` | Separate collection for RBAC catalog & UI | `name`, `description`, `module` | Unique: `name`; Index: `module` | Required `name` |
| 5 | `categories` | Embed `translations[]` (`{ locale, name, description }`) instead of `CategoryTranslation`; keep `parentId` (`ObjectId` -> `categories`) | `slug`, `name`, `description`, `imageUrl`, `parentId`, `isActive`, `sortOrder`, `translations: []` | Unique: `slug`; Index: `parentId`, `isActive` | Required `slug`, `name` |
| 6 | `author_profiles` | Separate collection; embed `assignedCategoryIds: ObjectId[]` -> `categories` (replaces `CategoryAuthor` join table) | `userId` (`ObjectId` -> `users`), `authorType`, `status`, `bio`, `expertise`, `country`, `assignedCategoryIds: ObjectId[]`, `verifiedAt` | Unique: `userId`; Index: `status`, `authorType`, `assignedCategoryIds` | Enums `AuthorType`, `AuthorStatus` |
| 7 | `posts` | Embed `tags: string[]` (or refs), `categoryIds: ObjectId[]`, `sources: [{ title, url }]`, and `seo: { metaTitle, metaDescription, canonicalUrl, ogTitle, ogDescription, ogImage, noIndex }` directly in `posts`! Eliminates `PostCategory`, `PostTag`, `PostSource` join tables | `slug`, `title`, `summary`, `content`, `contentType`, `status`, `authorId` (`ObjectId` -> `users`), `authorProfileId` (`ObjectId` -> `author_profiles`), `categoryIds`, `tags`, `sources`, `seo`, `country`, `organization`, `language`, `deadlineAt`, `publishedAt`, `viewCount` | Unique: `slug`; Text Index on `title`, `summary`, `content`, `organization`; Compound Index: `{ status: 1, contentType: 1, publishedAt: -1 }`, `{ categoryIds: 1, status: 1 }` | Enums `ContentType`, `PostStatus` |
| 8 | `post_revisions` | Separate collection (revisions can be large & numerous) | `postId` (`ObjectId` -> `posts`), `authorId` (`ObjectId` -> `users`), `version`, `title`, `content`, `status`, `changeSummary` | Compound Unique: `{ postId: 1, version: 1 }`; Index: `status` | Enum `PostRevisionStatus` |
| 9 | `post_approvals` | Separate collection (immutable review history) | `postId`, `revisionId`, `reviewerId`, `action`, `notes`, `createdAt` | Index: `{ postId: 1, createdAt: -1 }`, `reviewerId` | Enum `ApprovalAction` |
| 10 | `tags` | Optional lightweight collection for autocomplete/taxonomy | `name`, `slug` | Unique: `slug`, `name` | Lowercase trimmed `slug` |
| 11 | `conversations` | Embed `participants: [{ userId, role, lastReadAt, joinedAt }]` (replaces `ConversationMember` for 2-party/small chats) | `isGroup`, `participants: []`, `lastMessageAt`, `lastMessagePreview` | Index: `participants.userId`, `lastMessageAt` | Min 2 participants |
| 12 | `messages` | Separate collection (high write volume, paginated); embed `readBy: [{ userId, readAt }]` and `attachments: [{ url, mimeType, size, originalName }]` | `conversationId` (`ObjectId` -> `conversations`), `senderId` (`ObjectId` -> `users`), `content`, `deliveryStatus`, `deletedAt` | Compound Index: `{ conversationId: 1, createdAt: -1 }`, `senderId` | Required `conversationId`, `senderId` |
| 13 | `chat_blocks` | Separate collection | `blockerId`, `blockedId`, `reason` | Compound Unique: `{ blockerId: 1, blockedId: 1 }` | Prevent self-block |
| 14 | `chat_groups` | Embed lightweight `settings` (`visibility`, `requireApproval`); keep members in `group_members` (groups can scale to thousands of members) | `name`, `slug`, `description`, `avatarUrl`, `visibility`, `status`, `ownerId` (`ObjectId` -> `users`) | Unique: `slug`; Index: `visibility`, `status`, `ownerId` | Enums `GroupVisibility`, `GroupStatus` |
| 15 | `group_members` | Separate collection (unbounded group size); handles roles (`OWNER`, `MODERATOR`, `MEMBER`) | `groupId` (`ObjectId`), `userId` (`ObjectId`), `role`, `status`, `mutedUntil`, `joinedAt` | Compound Unique: `{ groupId: 1, userId: 1 }`; Index: `{ groupId: 1, role: 1, status: 1 }` | Enums `GroupMemberRole`, `GroupMemberStatus` |
| 16 | `group_invitations` & `group_join_requests` | Separate collections (or combined `group_requests` with `type`) | `groupId`, `userId`/`inviteeId`, `inviterId`/`reviewerId`, `status`, `expiresAt` | Index: `{ groupId: 1, status: 1 }`, `userId` | Enums `InvitationStatus`, `JoinRequestStatus` |
| 17 | `group_messages` | Separate collection; embed `attachments[]` | `groupId` (`ObjectId` -> `chat_groups`), `senderId` (`ObjectId` -> `users`), `content`, `deletedById`, `deletedAt` | Compound Index: `{ groupId: 1, createdAt: -1 }` | Required `groupId`, `senderId` |
| 18 | `group_moderation_logs` & `chat_reports` | Separate collections for moderation & admin review queues | `groupId`, `actorId`/`reporterId`, `targetType`, `targetId`, `status`, `reviewedById`, `notes` | Index: `{ status: 1, createdAt: -1 }`, `groupId` | Enums `ReportTargetType`, `ReportStatus` |
| 19 | `notifications` | Separate collection (high volume, per-user feed) | `userId`, `actorId`, `type`, `title`, `body`, `entityType`, `entityId`, `actionUrl`, `isRead`, `readAt` | Compound Index: `{ userId: 1, isRead: 1, createdAt: -1 }` | Enum `NotificationType` |
| 20 | `notification_preferences` | Embed inside `users` or keep 1 doc per user with `preferences` map | `userId` (`ObjectId`), `channels: Map<NotificationType, { inApp, email, push }>` | Unique: `userId` | Valid boolean flags |
| 21 | `author_wallets` | 1 doc per author; use `Decimal128` (`mongoose.Types.Decimal128`) for money fields! | `userId`, `totalEarnedPoints`, `availablePoints`, `pendingPoints`, `redeemedPoints`, `totalEarnings` (`Decimal128`), `availableEarnings` (`Decimal128`), `pendingWithdrawal` (`Decimal128`), `currency` | Unique: `userId` | Non-negative constraints in service/schema |
| 22 | `point_rules`, `point_transactions`, `earnings_configs`, `earnings_transactions`, `author_payment_methods`, `withdrawal_requests` | Separate collections for immutable financial/points ledgers and admin config | `authorId`, `walletId`, `type`, `points`/`amount` (`Decimal128`), `status`, `paymentMethodId`, `reviewedById`, `reference` | Unique: `point_rules.code`; Index: `{ authorId: 1, createdAt: -1 }`, `{ status: 1, createdAt: -1 }` | Enums `PointTransactionType`, `EarningsTransactionType`, `WithdrawalStatus`, `PaymentMethodType` |
| 23 | `advertisements` (`ad_providers`, `ad_placements`, `ad_campaigns`, `advertisement_settings`) | Embed `creatives[]` inside `ad_campaigns`; keep `ad_providers`, `ad_placements`, `advertisement_settings` as separate config collections | `key` (`AdPlacementKey`), `providerType`, `status`, `startAt`, `endAt`, `targetDevice`, `creatives: [{ title, imageUrl, targetUrl, htmlSnippet, weight }]` | Unique: `ad_placements.key`; Index: `{ status: 1, placementKey: 1, startAt: 1, endAt: 1 }` | Enums `AdProviderType`, `AdPlacementKey`, `AdCampaignStatus`, `AdTargetDevice` |
| 24 | `audit_logs` | Separate append-only collection (optional TTL if retention policy desired) | `userId`, `action`, `entityType`, `entityId`, `description`, `metadata` (Mixed), `ipAddress` | Index: `{ userId: 1, createdAt: -1 }`, `{ entityType: 1, entityId: 1 }` | Required `action` |

*(Note: Comments are not currently in `schema.prisma`, so if added later they can be a `comments` collection referencing `postId` and `authorId`.)*

---

## 5. Files Requiring Modification (50+ Files Audited)

### Dependencies & Config
- `apps/api/package.json` — add `mongoose`, `@nestjs/mongoose` (remove `@prisma/client`, `@prisma/adapter-pg`, `pg`, `@types/pg`, `prisma` **only after** migration is complete and verified).
- `apps/api/.env.example`, `DEPLOYMENT.md`, `DATABASE_MIGRATION.md`, `RELEASE_CHECKLIST.md`.

### Core Database Module & Health Check
- `apps/api/src/database/database.module.ts` (switch to `MongooseModule.forRootAsync`)
- `apps/api/src/database/prisma.service.ts` -> replace with Mongoose schemas & connection health service
- `apps/api/src/app.controller.ts` (`/health` check using `mongoose.connection.readyState === 1` + `db.admin().ping()`)

### Feature Services & Gateways (Using `PrismaService` / Prisma Types)
- **Auth & RBAC:** `src/auth/auth.service.ts`, `src/auth/strategies/jwt.strategy.ts`, `src/admin/roles.service.ts`, `src/admin/admin-reports.service.ts`, `src/admin/admin-reports.controller.ts`
- **Categories & Authors:** `src/categories/categories.service.ts`, `src/authors/authors.service.ts`, `src/authors/dto/*.ts`
- **CMS, Search & SEO:** `src/posts/posts.service.ts`, `src/posts/dto/*.ts`, `src/search/search.service.ts`, `src/search/dto/search-query.dto.ts`, `src/seo/seo.service.ts`
- **Community, Chat & Realtime:** `src/chat/chat.service.ts`, `src/chat/dto/chat.dto.ts`, `src/groups/groups.service.ts`, `src/groups/dto/group.dto.ts`, `src/realtime/chat.gateway.ts`
- **Notifications:** `src/notifications/notifications.service.ts`, `src/notifications/dto/notifications.dto.ts`
- **Wallet & Earnings:** `src/wallet/wallet.service.ts`, `src/wallet/admin-wallet.controller.ts`, `src/wallet/dto/wallet.dto.ts`
- **Advertisements:** `src/advertisements/advertisements.service.ts`, `src/advertisements/dto/advertisements.dto.ts`

### Scripts & Tests
- `apps/api/prisma/seed.ts` -> new Mongoose seed script (`apps/api/src/database/seed.ts`)
- `apps/api/scripts/bootstrap-admin.ts`
- **13+ Test Specs:** `auth.service.spec.ts`, `jwt.strategy.spec.ts`, `roles.service.spec.ts`, `seed.spec.ts`, `authors.service.spec.ts`, `posts.service.spec.ts`, `search.service.spec.ts`, `seo.service.spec.ts`, `chat.service.spec.ts`, `groups.service.spec.ts`, `chat.gateway.spec.ts`, `notifications.service.spec.ts`, `wallet.service.spec.ts`, `advertisements.service.spec.ts`

---

## 6. Migration Strategy

1. **Mongoose Integration:** Install `mongoose` and `@nestjs/mongoose`; configure `MongooseModule.forRootAsync` in `DatabaseModule` with `MONGODB_URI`, connection pooling, and retry settings.
2. **Schema & DTO Parity:** Create Mongoose `@Schema()` classes with `toJSON` / `toObject` virtuals mapping `_id.toString()` -> `id` so Next.js frontend types remain 100% unchanged.
3. **Transactions:** Use MongoDB Atlas replica-set sessions (`await this.connection.startSession()` + `session.withTransaction(...)`) for atomic operations:
   - User registration (`users` + `user_sessions`)
   - Post approval + revision + audit log
   - Author wallet point awards, point-to-earnings conversion, and withdrawal approval/payout (`Decimal128` + atomic `$inc` / session)
4. **Search & Filtering:** Replace PostgreSQL `ILIKE` / Prisma `contains(..., mode: 'insensitive')` with MongoDB `$text` search indexes + regex/filter pipelines and `.sort()` / `.skip()` / `.limit()`.
5. **Auth & Session Cleanup:** Replace `UserSession` relational queries with Mongoose `UserSession` + MongoDB TTL index on `expiresAt`.
6. **Seed & Bootstrap:** Port `prisma/seed.ts` and `bootstrap-admin.ts` to idempotent Mongoose `findOneAndUpdate(..., { upsert: true })`.
7. **Tests:** Update Vitest mocks from mocked `PrismaService` to mocked Mongoose `Model`s (plus optional `mongodb-memory-server` integration tests).

---

## 7. Environment Configuration Plan

Example `.env` / Render Environment Variable (no real credentials):
```env
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-url>/<database-name>?retryWrites=true&w=majority
```

### MongoDB Atlas & Render Setup
1. Create a **MongoDB Atlas** cluster (M0 Free or higher — Atlas clusters are replica sets by default, supporting multi-document transactions).
2. Create a dedicated database user with `readWrite` permissions on `<database-name>` only.
3. In **MongoDB Atlas → Network Access**, configure Render outbound IPs (or `0.0.0.0/0` temporarily if Render dynamic outbound IPs are used, paired with strong credentials and TLS).
4. In **Render Dashboard → `information-opportunity-portal` → Environment**, add `MONGODB_URI`.
5. Update Render **Build Command** to `pnpm install --frozen-lockfile && pnpm --filter api build` (no `prisma generate`) and **Start Command** to `pnpm --filter api run seed:mongo && pnpm --filter api start:prod` (or run seed once).

---

## 8. Potential Compatibility Issues, Risks & Mitigation

| Risk / Issue | Impact | Mitigation |
|---|---|---|
| **UUID vs ObjectId (`id` format)** | Existing API routes validate UUIDs (`@IsUUID()`) in DTOs/params! | Either update DTO validators from `@IsUUID()` to `@IsMongoId()` across `apps/api/src/**/dto/*.ts` OR store string UUID `_id`s if keeping `@IsUUID()`. Updating to `@IsMongoId()` is standard for Mongoose. |
| **Monetary Precision (`Decimal` -> `Decimal128`)** | Wallet/earnings calculations currently use Prisma `Decimal` (`decimal.js`). | Use `mongoose.Types.Decimal128` + `decimal.js` in `WalletService` to avoid IEEE-754 floating-point rounding bugs. |
| **Transactions on Standalone MongoDB** | Local standalone `mongod` without replica set throws `Transaction numbers are only allowed on a replica set member`. | Use MongoDB Atlas (replica set built-in) or local single-node replica set (`rs.initiate()`). |
| **No `ON DELETE CASCADE`** | Deleting a User, Group, or Post does not auto-delete child documents in MongoDB. | Implement explicit cleanup inside service transactions or soft-delete (`deletedAt` / `status`). |
| **Existing Production Data** | `information-portal-db` currently has test/initial PostgreSQL data. | Export any needed PostgreSQL records (`pg_dump` / JSON script) and import into MongoDB before switching traffic. |

---

## 9. Recommended Implementation Sequence

1. **Phase 1 — Dependencies & Connection:** Install `mongoose` & `@nestjs/mongoose`; set up `DatabaseModule` with `MONGODB_URI` and update `/health`.
2. **Phase 2 — Schemas:** Define Mongoose schemas (with `id` virtuals & indexes) for all modules.
3. **Phase 3 — Core Auth & RBAC:** Migrate `AuthService`, `JwtStrategy`, `RolesService`, `seed`, and `bootstrap-admin`.
4. **Phase 4 — CMS, Categories, Authors, Search & SEO:** Migrate `CategoriesService`, `AuthorsService`, `PostsService`, `SearchService`, `SeoService`, and update `@IsUUID()` -> `@IsMongoId()` where needed.
5. **Phase 5 — Community, Chat, Realtime & Notifications:** Migrate `ChatService`, `GroupsService`, `ChatGateway`, `NotificationsService`.
6. **Phase 6 — Wallet & Advertisements:** Migrate `WalletService` (with `Decimal128` + transactions) and `AdvertisementsService`.
7. **Phase 7 — Tests, Build & Cutover:** Update all Vitest specs, run `lint` / `test` / `build`, deploy to Render with `MONGODB_URI`, verify live endpoints, and only then remove Prisma/PostgreSQL dependencies.
