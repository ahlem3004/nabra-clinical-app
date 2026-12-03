-- Additive migration: per-user, per-clinic dismissals for clinical workflow notifications.
-- Hides dismissed notifications for the user without deleting underlying clinical records.

CREATE TABLE IF NOT EXISTS "NotificationDismissal" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "notificationKey" VARCHAR(160) NOT NULL,
    "dismissedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationDismissal_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "NotificationDismissal_userId_clinicId_notificationKey_key"
    ON "NotificationDismissal"("userId", "clinicId", "notificationKey");

CREATE INDEX IF NOT EXISTS "NotificationDismissal_userId_clinicId_idx"
    ON "NotificationDismissal"("userId", "clinicId");

ALTER TABLE "NotificationDismissal"
    ADD CONSTRAINT "NotificationDismissal_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "NotificationDismissal"
    ADD CONSTRAINT "NotificationDismissal_clinicId_fkey"
    FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
