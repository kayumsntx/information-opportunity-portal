# Production Environment Variables Checklist

Never commit `.env` files or expose private secrets in `NEXT_PUBLIC_*` variables.

---

## Backend (`information-portal-api`)

| Variable | Required | Example / Notes |
| --- | --- | --- |
| `NODE_ENV` | Yes | `production` |
| `PORT` | Yes | Provided automatically by Render (e.g. `10000` or `3001`) |
| `DATABASE_URL` | Yes | Render PostgreSQL **Internal Database URL** |
| `FRONTEND_URL` | Yes | Exact HTTPS frontend origin(s), comma-separated (e.g. `https://yourdomain.com,https://www.yourdomain.com`) |
| `JWT_SECRET` | Yes | Strong random secret (`>= 32` chars). API refuses to start in production if missing or weak. |
| `JWT_ACCESS_EXPIRES_IN` | Optional | `15m` (default) |
| `JWT_REFRESH_EXPIRES_IN` | Optional | `7d` (default) |
| `ENABLE_SWAGGER` | Optional | `false` (disabled in production by default) |
| `STORAGE_PROVIDER` | Optional | `local` (dev) — migrate to `r2` or `s3` for persistent production uploads |
| `SUPER_ADMIN_EMAIL` | Bootstrap only | Used only when running `pnpm --filter api run bootstrap:admin` |
| `SUPER_ADMIN_PASSWORD` | Bootstrap only | Strong password for initial Super Admin bootstrap |

> Note: `AuthService` currently signs access tokens with `getJwtSecret()` (`JWT_SECRET`) and stores cryptographic hashes of opaque refresh tokens in `UserSession`.

---

## Frontend (`information-portal-web`)

| Variable | Required | Notes |
| --- | --- | --- |
| `NODE_ENV` | Yes | `production` |
| `NEXT_PUBLIC_API_URL` | Yes | Public HTTPS URL of `information-portal-api` (no trailing slash) |
| `NEXT_PUBLIC_SITE_URL` | Yes | Public HTTPS URL of `information-portal-web` (used for canonical URLs, `sitemap.xml`, `robots.txt`) |
| `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` | Optional | Google Search Console verification token |
| `NEXT_PUBLIC_BING_SITE_VERIFICATION` | Optional | Bing Webmaster Tools verification token |
