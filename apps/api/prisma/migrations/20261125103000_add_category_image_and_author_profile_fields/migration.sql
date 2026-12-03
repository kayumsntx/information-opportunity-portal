-- AlterTable
ALTER TABLE "categories" ADD COLUMN "image_url" TEXT;

-- AlterTable
ALTER TABLE "author_profiles" ADD COLUMN "language" TEXT DEFAULT 'en',
ADD COLUMN "website" TEXT,
ADD COLUMN "social_links" JSONB;
