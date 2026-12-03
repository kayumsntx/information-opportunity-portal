-- AlterTable: Add focusKeyword, ogImage, and imageAlt to posts and post_revisions
ALTER TABLE "posts"
ADD COLUMN "focus_keyword" TEXT,
ADD COLUMN "og_image" TEXT,
ADD COLUMN "image_alt" TEXT;

ALTER TABLE "post_revisions"
ADD COLUMN "focus_keyword" TEXT,
ADD COLUMN "og_image" TEXT,
ADD COLUMN "image_alt" TEXT;
