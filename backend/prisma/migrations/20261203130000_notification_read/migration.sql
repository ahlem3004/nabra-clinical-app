-- Additive migration: per-user, per-clinic read receipts for clinical workflow notifications.
-- Stores only deterministic notification keys (e.g., therapy-followup:<id>:<date>,
-- assessment-pending:<id>, dsp-job:<id>:<status>) — no PHI duplicated in this table.

CREATE TABLE "NotificationRead" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "notificationKey" VARCHAR(160) NOT NULL,
    "readAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationRead_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "NotificationRead_userId_clinicId_notificationKey_key"
    ON "NotificationRead"("userId", "clinicId", "notificationKey");

CREATE INDEX "NotificationRead_userId_clinicId_idx"
    ON "NotificationRead"("userId", "clinicId");

ALTER TABLE "NotificationRead"
    ADD CONSTRAINT "NotificationRead_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "NotificationRead"
    ADD CONSTRAINT "NotificationRead_clinicId_fkey"
    FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
