# Content Management System (CMS) Architecture

## Overview

The Content Management System (CMS) powers all editorial and opportunity listings in the Information & Opportunity Portal, supporting multi-category assignment, editorial approval workflows, revision tracking, SEO metadata, source attribution, and file/image uploads.

---

## Content Types

Supported via the `ContentType` Prisma enum:

| Type | Examples |
| --- | --- |
| `JOB` | Government Job, Private Job, Bank Job, NGO Job, Remote Job |
| `EDUCATION` | University Admission, Exam Notice, Academic Calendar, Result |
| `SCHOLARSHIP` | Fully Funded Scholarship, Merit Fellowship, Exchange Program |
| `MIGRATION` | Germany Ausbildung, Germany Chancenkarte, Japan SSW, Korea EPS, Overseas Work Permit |
| `TRAINING` | Vocational Training, Language Course, Certification Bootcamp |
| `CAREER_GUIDE` | Resume Writing, Interview Preparation, Career Roadmap |
| `GENERAL_ARTICLE` | Platform Announcements, Policy Updates, Editorial Guides |

---

## Post Data Model & Fields

- **Core:** `id`, `title`, `slug` (unique, auto-deduplicated), `excerpt`, `content`, `featuredImage`, `contentType`, `language` (default `"en"`), `isFeatured`, `viewsCount`, `hasPendingRevision`
- **Status & Lifecycle:** `status` (`DRAFT`, `PENDING`, `APPROVED`, `PUBLISHED`, `REJECTED`, `ARCHIVED`), `publishedAt`
- **Source Attribution:** `sourceName`, `sourceUrl`, `sourcePublicationDate`, `lastVerifiedDate`
- **Media:** `additionalImages` (`Json?`), `attachments` (`Json?`)
- **SEO:** `seoTitle`, `seoDescription`, `canonicalUrl`
- **Relations:** `author` (`User`), `authorProfile` (`AuthorProfile`), `categories` (`PostCategory[]` with `isPrimary`), `tags` (`PostTag[]`), `revisions` (`PostRevision[]`), `approvals` (`PostApproval[]`), `sources` (`PostSource[]`)

---

## Editorial & Approval Workflows

### Author Workflow

```
[Create Draft (DRAFT)]
        │
        ▼ (edit / save)
[Submit for Review] ──► Creates PostRevision (PENDING_REVIEW) + PostApproval (SUBMITTED)
        │                Sets Post.status = PENDING, hasPendingRevision = true
        ▼
  ┌─────┴──────────────────────────┐
  ▼                                ▼
[REJECTED / CHANGES_REQUESTED]   [APPROVED]
  │                                │
  └──► Author edits & re-submits   └──► Admin publishes ──► [PUBLISHED]
```

### Admin Approval Workflow

- **Approve (`POST /api/v1/admin/posts/:id/approve`):** Marks pending `PostRevision` as `APPROVED`, sets `Post.status = APPROVED`, records `PostApproval` (`APPROVED`), and logs `POST_APPROVED` in `AuditLog`.
- **Reject (`POST /api/v1/admin/posts/:id/reject`):** Requires `rejectionReason`. Marks pending `PostRevision` as `REJECTED`, sets `Post.status = REJECTED`, records `PostApproval` (`REJECTED`), and logs `POST_REJECTED`.
- **Request Changes (`POST /api/v1/admin/posts/:id/request-changes`):** Requires `comment`. Returns post to `DRAFT` and records `PostApproval` (`CHANGES_REQUESTED`).
- **Publish (`POST /api/v1/admin/posts/:id/publish`):** Requires `Post.status === APPROVED`. Sets `Post.status = PUBLISHED` and `publishedAt = now()`.
- **Unpublish (`POST /api/v1/admin/posts/:id/unpublish`):** Moves `PUBLISHED` back to `APPROVED`.
- **Archive (`POST /api/v1/admin/posts/:id/archive`):** Sets `Post.status = ARCHIVED` and logs `POST_ARCHIVED`.

---

## Revision Management Rules

- Every submission creates a new immutable `PostRevision` snapshot (`revisionNumber` increments sequentially) preserving `title`, `slug`, `excerpt`, `content`, `featuredImage`, `contentType`, `language`, `seoTitle`, `seoDescription`, `canonicalUrl`, `additionalImages`, `attachments`, source fields, `categoriesSnapshot`, and `tagsSnapshot`.
- When an Admin edits a `PUBLISHED` post and modifies `title`, `content`, or `excerpt`, a new `PostRevision` (`PENDING_REVIEW`) is created so the previous published snapshot remains preserved in revision history.

---

## File Upload & Storage Architecture

- **Abstraction:** `IStorageService` (`apps/api/src/storage/storage.interface.ts`) with `uploadFile(file, folder)` and `deleteFile(key)` injected via the `STORAGE_SERVICE` token.
- **Current Provider (`LocalStorageService`):** Stores files under `apps/api/uploads/<folder>/<uuid><ext>` with path-traversal protection and returns `/uploads/<folder>/<uuid><ext>`.
- **Validation (`POST /api/v1/upload`):**
  - Protected by `JwtAuthGuard`.
  - Allowed MIME types: `image/jpeg`, `image/png`, `image/webp` (max 10 MB), `application/pdf` (max 20 MB).
- **Environment Variables:**
  - `STORAGE_PROVIDER=local` (default for local development; future `s3` or `r2`).
- **Cloud Storage Migration Path:** Implement `S3StorageService` or `R2StorageService` satisfying `IStorageService` and switch the `STORAGE_SERVICE` provider in `StorageModule` based on `STORAGE_PROVIDER`. No controller or service code changes are required.

---

## API Endpoints

### Author Endpoints (`/api/v1/author/posts`)
| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/author/posts` | `posts.create` | Create draft in assigned categories |
| `GET` | `/api/v1/author/posts` | `posts.read` | List own posts (paginated) |
| `GET` | `/api/v1/author/posts/:id` | `posts.read` | Get own post with revisions & approvals |
| `PATCH` | `/api/v1/author/posts/:id` | `posts.update_own` | Update own `DRAFT` or `REJECTED` post |
| `DELETE` | `/api/v1/author/posts/:id` | `posts.delete_own` | Delete own `DRAFT` post |
| `POST` | `/api/v1/author/posts/:id/submit` | `posts.submit` | Submit draft for review |
| `GET` | `/api/v1/author/posts/:id/revisions` | `posts.read` | View revision history of own post |
| `GET` | `/api/v1/author/posts/:id/approvals` | `posts.read` | View approval history of own post |

### Admin Endpoints (`/api/v1/admin/posts`)
| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/admin/posts` | `posts.read` | List all posts with filters |
| `GET` | `/api/v1/admin/posts/pending` | `posts.approve` | List posts awaiting review |
| `GET` | `/api/v1/admin/posts/stats` | `posts.read` | Content statistics by status & type |
| `GET` | `/api/v1/admin/posts/:id` | `posts.read` | Get full post details |
| `PATCH` | `/api/v1/admin/posts/:id` | `posts.update_any` | Update any post |
| `DELETE` | `/api/v1/admin/posts/:id` | `posts.delete_any` | Delete any post |
| `POST` | `/api/v1/admin/posts/:id/approve` | `posts.approve` | Approve pending post |
| `POST` | `/api/v1/admin/posts/:id/reject` | `posts.reject` | Reject pending post with reason |
| `POST` | `/api/v1/admin/posts/:id/request-changes` | `posts.reject` | Return pending post to draft |
| `POST` | `/api/v1/admin/posts/:id/publish` | `posts.publish` | Publish approved post |
| `POST` | `/api/v1/admin/posts/:id/unpublish` | `posts.publish` | Unpublish post back to approved |
| `POST` | `/api/v1/admin/posts/:id/archive` | `posts.archive` | Archive post |
| `GET` | `/api/v1/admin/posts/:id/revisions` | `posts.read` | View all revisions for a post |

### Public & Upload Endpoints
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/public/posts` | Public | List `PUBLISHED` posts (paginated) |
| `GET` | `/api/v1/public/posts/featured` | Public | List featured `PUBLISHED` posts |
| `GET` | `/api/v1/public/posts/:slug` | Public | Get `PUBLISHED` post by slug & increment views |
| `POST` | `/api/v1/upload` | `JwtAuthGuard` | Upload image or PDF |

---

## RBAC Rules

- **Authors (`CATEGORY_AUTHOR`):** Can only create/update/delete/submit their own posts (`authorId === userId`) and only in categories where they have an active `CategoryAuthor` assignment. Cannot approve, reject, or publish posts.
- **Admins (`SUPER_ADMIN`):** Full access via `PermissionsGuard` (`posts.read`, `posts.update_any`, `posts.delete_any`, `posts.approve`, `posts.reject`, `posts.publish`, `posts.archive`).
- **Public:** Unauthenticated access strictly limited to `PUBLISHED` posts.
