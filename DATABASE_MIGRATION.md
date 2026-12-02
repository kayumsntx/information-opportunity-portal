# Database Migration Guide (PostgreSQL + Prisma 7)

## Safe Production Migration Command

Run this from the repository root (or as a Render Pre-Deploy Command on `information-portal-api`) **only after** verifying your database backup:

```bash
pnpm --filter api exec prisma migrate deploy
```

> **NEVER** run `prisma migrate reset`, `prisma db push --force-reset`, or delete existing migration folders in production.

---

## Current Migrations (Chronological Order)

1. `20261122144500_init_core_schema` — Users, Profiles, Sessions, RBAC, Categories, Posts, AuditLog
2. `20261125103000_add_category_image_and_author_profile_fields` — Category `imageUrl`, AuthorProfile fields
3. `20261125110000_add_post_cms_fields` — Post & PostRevision CMS fields
4. `20261202141500_add_post_search_fields` — `country`, `organization`, `application_deadline`, GIN FTS index
5. `20261202143500_add_community_chat_system` — Private chat, Groups, Attachments, Reports, Notifications
6. `20261202170000_expand_notification_system` — Notification types & `notification_preferences`
7. `20261202173000_add_author_points_earnings` — Author wallets, Point rules/ledgers, Earnings, Withdrawals
8. `20261202175000_add_advertisement_system` — Ad providers, placements, campaigns, settings, `ads.txt`
9. `20261202182500_add_post_seo_fields` — `focus_keyword`, `og_image`, `image_alt` on `posts` and `post_revisions`

---

## Backup & Restore Procedure

1. **Before deploying migrations:** Take a manual snapshot/backup in the Render PostgreSQL dashboard (or `pg_dump` via External Database URL).
2. **Check status:**
   ```bash
   pnpm --filter api exec prisma migrate status
   ```
3. **Apply pending migrations:**
   ```bash
   pnpm --filter api exec prisma migrate deploy
   ```
4. **Seed RBAC & Bootstrap Super Admin (first deploy only):**
   ```bash
   pnpm --filter api run seed
   ```
5. **Restore on failure:** Restore from the Render PostgreSQL snapshot in the Render dashboard before rolling back the service release.
