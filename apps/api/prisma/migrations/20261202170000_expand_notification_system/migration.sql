-- AlterEnum: Add CMS, Author, Chat, Group, and Moderation NotificationType values
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'POST_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'POST_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'POST_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'POST_PUBLISHED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'POST_REVISION_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'POST_REVISION_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'POST_REVISION_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'AUTHOR_APPLICATION_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'AUTHOR_APPLICATION_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'AUTHOR_APPLICATION_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'AUTHOR_SUSPENDED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'AUTHOR_REACTIVATED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'UNREAD_MESSAGE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MEMBER_ADDED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MODERATOR_REMOVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'GROUP_OWNERSHIP_TRANSFERRED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'WARNING_RECEIVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CONTENT_REMOVED';

-- AlterTable: Expand notifications with actor, entity, actionUrl, updatedAt
ALTER TABLE "notifications"
ADD COLUMN "actor_id" TEXT,
ADD COLUMN "entity_type" TEXT,
ADD COLUMN "entity_id" TEXT,
ADD COLUMN "action_url" TEXT,
ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "notifications_user_id_type_idx" ON "notifications"("user_id", "type");
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable: notification_preferences
CREATE TABLE "notification_preferences" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "notification_type" "NotificationType" NOT NULL,
  "in_app_enabled" BOOLEAN NOT NULL DEFAULT true,
  "email_enabled" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "notification_preferences_user_id_notification_type_key" ON "notification_preferences"("user_id", "notification_type");
CREATE INDEX "notification_preferences_user_id_idx" ON "notification_preferences"("user_id");
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
