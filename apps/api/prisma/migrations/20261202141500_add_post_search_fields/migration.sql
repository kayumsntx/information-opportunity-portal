-- AlterTable: Add search and filtering fields to posts
ALTER TABLE "posts"
ADD COLUMN "country" TEXT,
ADD COLUMN "organization" TEXT,
ADD COLUMN "application_deadline" TIMESTAMP(3);

-- CreateIndex: Standard B-tree indexes for frequently filtered columns
CREATE INDEX "posts_country_idx" ON "posts"("country");
CREATE INDEX "posts_organization_idx" ON "posts"("organization");
CREATE INDEX "posts_application_deadline_idx" ON "posts"("application_deadline");
CREATE INDEX "posts_status_published_at_idx" ON "posts"("status", "published_at");
CREATE INDEX "posts_status_content_type_idx" ON "posts"("status", "content_type");

-- CreateIndex: PostgreSQL Full-Text Search GIN index using 'simple' dictionary
-- 'simple' tokenizes both English and Bangla/Unicode cleanly without English-only stemming distortion.
CREATE INDEX "posts_fts_simple_idx" ON "posts"
USING GIN (to_tsvector('simple', coalesce("title", '') || ' ' || coalesce("excerpt", '') || ' ' || coalesce("content", '')));
