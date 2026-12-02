# Information & Opportunity Portal

A full-stack monorepo portal for verified jobs, scholarships, education notices, migration guides, vocational training, and career articles, built with Next.js, NestJS, PostgreSQL, Prisma 7, and Socket.IO.

## Tech Stack

- **Monorepo:** `pnpm` workspace (`apps/web`, `apps/api`)
- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Backend:** NestJS 12, TypeScript (ESM), Helmet, Throttler, Socket.IO (`/realtime`)
- **Database & ORM:** PostgreSQL + Prisma 7 (`@prisma/adapter-pg`)
- **Authentication & RBAC:** JWT Access/Refresh Tokens (Argon2id hashing) + Role-Based Access Control (`SUPER_ADMIN`, `CATEGORY_AUTHOR`, `REGISTERED_USER`)

## Implemented Modules

- Authentication, Registration, Sessions, & Refresh Token Rotation
- RBAC & Audit Logging
- Category & Author Management
- Content Management System (CMS) with Approval & Revision Workflow
- Global Search & Multi-Faceted Filtering (`/search`)
- Private 1-on-1 Chat, Public/Private Groups, Moderation & Socket.IO (`/chat`, `/community`)
- Real-Time Notification Center & Preferences (`/notifications`, `/settings/notifications`)
- Author Points, Earnings & Withdrawal System (`/author/dashboard`, `/admin/wallet`)
- Advertisement & Google AdSense Management (`/admin/advertisements`, `/ads.txt`)
- Technical SEO & Performance (`/sitemap.xml`, `/robots.txt`, JSON-LD)

## Local Development

```powershell
# 1. Install dependencies
pnpm install

# 2. Generate Prisma Client
pnpm --filter api run prisma:generate

# 3. Apply database migrations (requires PostgreSQL)
pnpm --filter api exec prisma migrate deploy

# 4. Run API tests
pnpm --filter api test

# 5. Start API (port 3001) and Web (port 3000)
pnpm dev
```

## Documentation

- [DEPLOYMENT.md](./DEPLOYMENT.md) — Render Frontend, Backend & PostgreSQL deployment guide
- [PRODUCTION_ENVIRONMENT.md](./PRODUCTION_ENVIRONMENT.md) — Exact production environment variables checklist
- [DATABASE_MIGRATION.md](./DATABASE_MIGRATION.md) — Safe Prisma 7 migration & backup procedures
- [RELEASE_CHECKLIST.md](./RELEASE_CHECKLIST.md) — Smoke tests, monitoring, & incident response checklist
