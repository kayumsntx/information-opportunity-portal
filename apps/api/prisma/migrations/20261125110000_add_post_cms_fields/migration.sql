-- AlterTable
ALTER TABLE "posts" ADD COLUMN "canonical_url" TEXT,
ADD COLUMN "additional_images" JSONB,
ADD COLUMN "attachments" JSONB,
ADD COLUMN "source_name" TEXT,
ADD COLUMN "source_url" TEXT,
ADD COLUMN "source_publication_date" TIMESTAMP(3),
ADD COLUMN "last_verified_date" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "post_revisions" ADD COLUMN "canonical_url" TEXT,
ADD COLUMN "additional_images" JSONB,
ADD COLUMN "attachments" JSONB,
ADD COLUMN "source_name" TEXT,
ADD COLUMN "source_url" TEXT,
ADD COLUMN "source_publication_date" TIMESTAMP(3),
ADD COLUMN "last_verified_date" TIMESTAMP(3),
ADD COLUMN "content_type" "ContentType",
ADD COLUMN "language" TEXT DEFAULT 'en',
ADD COLUMN "categories_snapshot" JSONB,
ADD COLUMN "tags_snapshot" JSONB;
