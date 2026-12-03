# PostgreSQL & Prisma Reference Guide

> **Purpose:** Preserved reference of PostgreSQL (`psql`), Prisma 7, backup/restore, and Render PostgreSQL commands for the **Information & Opportunity Portal**.  
> **Safety Note:** Never commit real passwords or `DATABASE_URL` connection strings to Git. Use environment variables or masked terminal input (`Read-Host -AsSecureString` in PowerShell).

---

## 1. Connect to PostgreSQL Using `psql`

### Local PostgreSQL
```bash
# Connect to a local PostgreSQL database with username, host, port, and database name
psql -h localhost -p 5432 -U postgres -d information_portal
```
- `-h`: Database host (`localhost`)
- `-p`: Port (`5432`, PostgreSQL default)
- `-U`: PostgreSQL username (`postgres`)
- `-d`: Target database name (`information_portal`)

### Connect Using a Connection URI
```bash
# Connect using a DATABASE_URL environment variable (recommended)
psql "$DATABASE_URL"
```

---

## 2. Create a Database

```sql
-- Inside an active psql session (connected as a superuser or user with CREATEDB):
CREATE DATABASE information_portal;
```

Or from the shell using `createdb`:
```bash
createdb -h localhost -p 5432 -U postgres information_portal
```

---

## 3. List All Databases

Inside `psql`:
```sql
\l
```
Or using SQL:
```sql
SELECT datname FROM pg_database WHERE datistemplate = false ORDER BY datname;
```

---

## 4. List All Tables

Inside `psql` (for the currently connected database):
```sql
-- List all tables in the default public schema
\dt
```
Or include all schemas / row-level metadata:
```sql
\dt *.*
```
Or via SQL:
```sql
SELECT table_schema, table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;
```

---

## 5. View Table Structures

Inside `psql`:
```sql
-- Describe columns, types, nullability, defaults, indexes, and foreign keys
\d users
\d+ user_profiles
```
- `\d <table_name>`: Shows columns, types, constraints, and indexes.
- `\d+ <table_name>`: Includes storage, descriptions, and extended details.

---

## 6. View Table Records

```sql
-- View the 10 most recent users (always avoid selecting password_hash in shared logs)
SELECT id, email, status, email_verified, created_at
FROM users
ORDER BY created_at DESC
LIMIT 10;

-- View all seeded RBAC roles
SELECT id, name, is_system, created_at FROM roles;

-- View Prisma migration history
SELECT migration_name, finished_at, rolled_back_at, applied_steps_count
FROM _prisma_migrations
ORDER BY started_at ASC;
```

---

## 7. Insert, Update, and Delete Records

```sql
-- Insert a record
INSERT INTO tags (id, name, slug, created_at, updated_at)
VALUES (gen_random_uuid(), 'Scholarships', 'scholarships', NOW(), NOW());

-- Update a record (always include a specific WHERE clause)
UPDATE tags
SET name = 'Global Scholarships', updated_at = NOW()
WHERE slug = 'scholarships';

-- Delete a record (always verify with SELECT first before running DELETE)
DELETE FROM tags
WHERE slug = 'scholarships';
```

---

## 8. Check Prisma Migration Status

Run from the monorepo root (`H:\information-opportunity-portal`):
```bash
# Inspects _prisma_migrations vs apps/api/prisma/migrations/ (read-only)
pnpm --filter api exec prisma migrate status
```
- Reports applied, pending, or failed migrations (`P3005` if non-empty schema lacks `_prisma_migrations`, `P3009` if a previous migration failed).

---

## 9. Deploy Database Migrations

```bash
# Applies pending migrations safely without resetting or dropping data
pnpm --filter api run prisma:migrate:deploy
```
*(Defined in `apps/api/package.json` as `"prisma:migrate:deploy": "prisma migrate deploy"`.)*

### Idempotent RBAC Seed
```bash
# Seeds SUPER_ADMIN, CATEGORY_AUTHOR, REGISTERED_USER roles and 36 permissions via upsert
pnpm --filter api run seed
```

---

## 10. Generate Prisma Client

```bash
# Generates Prisma Client into apps/api/src/generated/prisma
pnpm --filter api run prisma:generate
```
*(Also runs automatically as part of `pnpm --filter api run build`.)*

---

## 11. Backup a Database Using `pg_dump`

### Custom Format Backup (Recommended for `pg_restore`)
```bash
# Creates a compressed binary archive (.dump)
pg_dump -Fc --no-owner --no-acl -h localhost -p 5432 -U postgres -d information_portal -f backup_information_portal.dump
```

### Plain SQL Backup
```bash
# Creates a human-readable SQL dump
pg_dump --no-owner --no-acl "$DATABASE_URL" > backup_information_portal.sql
```
- `-Fc`: Custom compressed archive format compatible with `pg_restore`.
- `--no-owner --no-acl`: Avoids role/permission mismatch when restoring to another server or Render PostgreSQL.

---

## 12. Restore a Database Using `pg_restore` or `psql`

### Restore from `.dump` using `pg_restore`
```bash
# Restore into an existing target database
pg_restore --no-owner --no-acl -h localhost -p 5432 -U postgres -d information_portal backup_information_portal.dump
```
*(Add `--clean --if-exists` only when intentionally replacing existing objects in a non-production or recovery target.)*

### Restore from `.sql` using `psql`
```bash
psql "$DATABASE_URL" -f backup_information_portal.sql
```

---

## 13. Connect to a Render PostgreSQL Database

1. Open **Render Dashboard → PostgreSQL service (`information-portal-db`) → Connect**.
2. Choose **External Database URL** (for local terminal access) or **Internal Database URL** (for Render backend services in the same region).
3. In PowerShell (masking input so credentials are not echoed or saved):
   ```powershell
   $sec = Read-Host "Paste Render External Database URL" -AsSecureString
   $env:DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
   ```
4. Connect or run `psql` / `pg_dump` / Prisma commands:
   ```powershell
   # Connect with psql (Render requires SSL; External Database URL includes ?sslmode=require or SSL negotiation)
   psql "$env:DATABASE_URL"

   # Or check Prisma migration status
   pnpm --filter api exec prisma migrate status

   # Clear the temporary environment variable when done
   Remove-Item Env:DATABASE_URL
   ```
