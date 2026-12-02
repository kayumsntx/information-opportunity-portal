# Production Release, Smoke Test & Monitoring Checklist

## 1. Pre-Deployment Verification

- [ ] `pnpm install --frozen-lockfile` succeeds
- [ ] `pnpm --filter api run lint` passes with 0 errors
- [ ] `pnpm --filter api test` passes all unit & security tests
- [ ] `pnpm --filter api run build` succeeds
- [ ] `pnpm --filter web run build` succeeds
- [ ] Database backup snapshot created before running `prisma migrate deploy`

---

## 2. Production Smoke Tests (Using Dedicated Test Accounts)

- [ ] **Health Check:** `GET https://<api-domain>/health` returns `200 OK` with `"database": "connected"`
- [ ] **Homepage & SEO:** `GET https://<web-domain>/` returns `200 OK`; `/sitemap.xml`, `/robots.txt`, and `/ads.txt` return valid responses
- [ ] **Auth Flow:** Register a test user, log in, refresh token, and log out
- [ ] **RBAC & Admin:** Verify non-admin cannot access `/api/v1/admin/*` (`403 Forbidden`); verify `SUPER_ADMIN` can access `/admin`
- [ ] **CMS Workflow:** Author creates draft → submits → Admin approves & publishes → visible on `/posts/[slug]` and `/search`
- [ ] **Search:** Verify keyword, Bangla, category, and deadline filters on `/search`
- [ ] **Real-Time Chat & Groups:** Connect two test accounts on `/chat` and `/community/groups`; verify Socket.IO `/realtime` `wss://` messaging and typing indicators
- [ ] **Notifications:** Verify `NotificationBell` updates live on post approval / message
- [ ] **Author Wallet & Withdrawals:** Verify points awarded on post publish, conversion, and withdrawal request/approval flow
- [ ] **File Upload:** Upload a valid PNG/PDF and verify `.exe` or spoofed MIME is rejected (`400 Bad Request`)

---

## 3. Monitoring & Incident Response

- **Health Monitoring:** Configure Render Health Check Path to `/health` on `information-portal-api` and external uptime checks on `https://<web-domain>/` and `https://<api-domain>/health`.
- **Logs:** Monitor Render service logs for `500` errors (`AllExceptionsFilter`), `429` brute-force lockouts, and rejected Socket.IO connections.
- **Incident Response:**
  1. Check Render service logs and `/health` DB status.
  2. Roll back to the previous Render deploy if a regression is detected.
  3. Rotate `JWT_SECRET` immediately if token compromise is suspected (invalidates all active sessions).
