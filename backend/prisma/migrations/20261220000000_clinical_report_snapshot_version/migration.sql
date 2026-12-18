-- Phase 2.2-E — report snapshot versioning.
--
-- snapshotVersion distinguishes historical (legacy) report snapshots from
-- unified snapshots WITHOUT touching any existing row:
--   * existing rows keep the default 1 = legacy snapshot, preserved verbatim,
--     never reinterpreted (legacy classification vocabulary stays legacy);
--   * new unified reports (Phase 2.2-E) are created with 2.
-- Purely additive; no data migration; no silent change to historical reports.

ALTER TABLE "ClinicalReport" ADD COLUMN IF NOT EXISTS "snapshotVersion" INTEGER NOT NULL DEFAULT 1;
