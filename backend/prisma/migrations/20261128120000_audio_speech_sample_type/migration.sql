-- Voice-recording phase 1: persist the clinician-selected speech sample type
-- (SUSTAINED_VOWEL | AMR | SMR | READING | CONNECTED_SPEECH | OTHER) so
-- recordings are task-labelled and DSP can apply task-appropriate analysis.
-- Additive + reversible (DROP COLUMN); no data migration; no backfill needed
-- (existing rows have no recordings stored).
ALTER TABLE "AudioRecording" ADD COLUMN "speechSampleType" TEXT;
