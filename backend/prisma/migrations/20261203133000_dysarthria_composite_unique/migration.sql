-- Additive index matching Prisma 7 composite one-to-one relation requirement on DysarthriaClassification(assessmentId, clinicId).
CREATE UNIQUE INDEX IF NOT EXISTS "DysarthriaClassification_assessmentId_clinicId_key"
    ON "DysarthriaClassification"("assessmentId", "clinicId");
