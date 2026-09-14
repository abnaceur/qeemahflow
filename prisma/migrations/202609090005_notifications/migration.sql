ALTER TABLE "Notification" ADD COLUMN "readBy" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Membership" ADD COLUMN "notificationPreferences" JSONB NOT NULL DEFAULT '{}';
