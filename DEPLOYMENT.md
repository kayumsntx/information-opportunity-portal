# Render Production Deployment Guide

Repository: `https://github.com/kayumsntx/information-opportunity-portal`

---

## 1. Render PostgreSQL Database

1. Create a **Render PostgreSQL** instance in the same region as your backend service.
2. Copy the **Internal Database URL** for the backend `DATABASE_URL` environment variable.
3. Enable automated daily backups in the Render PostgreSQL dashboard.

---

## 2. Render Backend (`information-portal-api`)

- **Service Type:** Web Service
- **Service Name:** `information-portal-api`
- **Root Directory:** `.` (repository root)
- **Runtime:** Node (20+)
- **Build Command:**
  ```bash
  pnpm install --frozen-lockfile && pnpm --filter api build
  ```
- **Start Command:**
  ```bash
  pnpm --filter api start:prod
  ```
- **Health Check Path:** `/health`
- **Binding:** NestJS listens on `0.0.0.0` and `process.env.PORT` (`apps/api/src/main.ts`).

---

## 3. Render Frontend (`information-portal-web`)

- **Service Type:** Web Service
- **Service Name:** `information-portal-web`
- **Root Directory:** `.` (repository root)
- **Runtime:** Node (20+)
- **Build Command:**
  ```bash
  pnpm install --frozen-lockfile && pnpm --filter web build
  ```
- **Start Command:**
  ```bash
  pnpm --filter web start
  ```
- **Binding:** `next start` automatically reads `process.env.PORT`.

---

## 4. Custom Domains, HTTPS & WebSockets

1. Add your primary frontend domain (e.g. `yourdomain.com` / `www.yourdomain.com`) in Render **information-portal-web → Settings → Custom Domains** and configure the exact `A` / `CNAME` DNS records shown by Render.
2. Add your API subdomain (e.g. `api.yourdomain.com`) in Render **information-portal-api → Settings → Custom Domains** and add the `CNAME` record shown by Render.
3. Wait for Render to issue TLS/SSL certificates (HTTPS & `wss://` Socket.IO are automatic once DNS propagates).
4. Set `FRONTEND_URL` on `information-portal-api` to your exact HTTPS frontend origin(s), e.g. `https://yourdomain.com,https://www.yourdomain.com`.
5. Set `NEXT_PUBLIC_API_URL` on `information-portal-web` to `https://api.yourdomain.com` and `NEXT_PUBLIC_SITE_URL` to `https://yourdomain.com`.

---

## 5. Persistent File Storage Note

Render's local container filesystem is **ephemeral** (files written to `apps/api/uploads` are lost on redeploy or restart).
Before accepting production user uploads (CMS images or chat attachments), configure an external object store (Cloudflare R2 or Amazon S3) implementing `IStorageService` (`apps/api/src/storage/storage.interface.ts`) and switch `StorageModule` via `STORAGE_PROVIDER`.
