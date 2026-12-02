# Search & Filtering System Architecture

## Overview

The Search & Filtering System enables visitors (both Guest and Registered Users) to discover **published** opportunities and articles across the Information & Opportunity Portal using keyword search, multi-faceted filters, sorting, and autocomplete suggestions.

---

## Database Schema & Indexing

### Added `Post` Fields
Migration: `20261202141500_add_post_search_fields`
- `country` (`String?`) — Target country for international opportunities (e.g., Germany, Japan, Canada).
- `organization` (`String?`) — Hiring company, university, or issuing institution.
- `applicationDeadline` (`DateTime?`, column `application_deadline`) — Application closing date for jobs, scholarships, admissions, migration, and training.

### Indexes
- Standard B-tree indexes: `posts_country_idx`, `posts_organization_idx`, `posts_application_deadline_idx`, `posts_status_published_at_idx`, `posts_status_content_type_idx`.
- PostgreSQL GIN Full-Text Search index (`posts_fts_simple_idx`) using the `'simple'` dictionary on `title || excerpt || content`.
  - **Why `'simple'`?** English-only stemming (`'english'`) distorts Bangla Unicode tokens and non-English proper nouns. `'simple'` tokenizes both Bangla and English terms uniformly without destructive stemming.

---

## Backend API (`apps/api/src/search/`)

Rate-limited with `@Throttle({ default: { limit: 30, ttl: 60000 } })`.

### `GET /api/v1/search`
Query parameters (validated by `SearchQueryDto` via NestJS `ValidationPipe`):
- `q` — Keyword query (trimmed, whitespace-normalized, max 200 chars). Searches `title`, `excerpt`, `content`, `organization`, `sourceName`, and `postTags`.
- `category` / `categoryId` — Single or comma-separated category slugs/IDs. Automatically resolves active child categories when a parent category is selected.
- `contentType` — `JOB`, `EDUCATION`, `SCHOLARSHIP`, `MIGRATION`, `TRAINING`, `CAREER_GUIDE`, `GENERAL_ARTICLE`.
- `country` — Case-insensitive substring match.
- `organization` — Case-insensitive match across `organization` and `sourceName`.
- `language` — Content language code (`en`, `bn`, `de`).
- `datePreset` — `today`, `last_7_days`, `last_30_days`, `last_90_days`.
- `dateFrom` / `dateTo` — ISO date strings for custom publication date range.
- `deadlineStatus` — `closing_soon`, `closing_today`, `closing_7_days`, `closing_30_days`, `expired` (applied only to deadline-relevant content types: `JOB`, `EDUCATION`, `SCHOLARSHIP`, `MIGRATION`, `TRAINING`).
- `deadlineFrom` / `deadlineTo` — ISO date strings for custom deadline range.
- `featured` — `true` / `false`.
- `sortBy` — Allowlisted: `latest`, `oldest`, `relevant`, `deadline_soonest`, `deadline_latest`, `title_asc`.
- `page` (min `1`, default `1`), `limit` (min `1`, max `50`, default `12`).

**Relevance Sorting (`sortBy=relevant`):**
Uses parameterized PostgreSQL `$queryRaw` combining exact/prefix title boosts with `ts_rank_cd` over weighted `to_tsvector('simple', ...)` (`A` = title, `B` = excerpt, `C` = content).

**Public Visibility Rule:**
All queries strictly enforce `status = 'PUBLISHED'`, excluding `DRAFT`, `PENDING`, `APPROVED`, `REJECTED`, `ARCHIVED`, and pending `PostRevision`s.

### `GET /api/v1/search/suggestions`
- Query parameters: `q` (max 100 chars), `limit` (1–20, default 8).
- Returns matching `PUBLISHED` post titles/slugs and active `Category` names/slugs. No private user data is exposed.

---

## Frontend (`apps/web`)

- **Global Search Bar** (`apps/web/components/GlobalSearchBar.tsx`): Debounced (300ms) autocomplete suggestions, Bangla & English support, loading/empty/error states, clear button, and Enter-key submission to `/search`.
- **Search Results Page** (`apps/web/app/search/page.tsx` & `SearchClient.tsx`):
  - Full URL query-parameter synchronization (`useSearchParams` + `useRouter`) supporting refresh, shareable URLs, and Browser Back/Forward.
  - Desktop filter sidebar + mobile collapsible filter drawer + active filter chips + Clear All.
  - Loading skeleton, empty state, error retry state, and pagination.
  - SEO `generateMetadata` with canonical `/search` and `noindex, follow` when filter combinations are active to prevent index bloat.
- **Public Post Details** (`apps/web/app/posts/[slug]/page.tsx`): SEO-friendly public detail page linked from every search result card.
