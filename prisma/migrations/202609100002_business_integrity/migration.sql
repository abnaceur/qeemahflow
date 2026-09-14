ALTER TABLE "Certificate"
  ADD COLUMN "lifecycleStatus" TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "origin" TEXT NOT NULL DEFAULT 'EXISTING_EXTERNAL',
  ADD COLUMN "replacesId" UUID,
  ADD COLUMN "verificationEvidenceId" UUID,
  ADD COLUMN "verificationUrl" TEXT,
  ADD COLUMN "verifiedAt" TIMESTAMP(3),
  ADD COLUMN "revokedReason" TEXT;
-- Preserve all historical records. Only the newest confirmed certificate is current.
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "caseId" ORDER BY "issueDate" DESC, "createdAt" DESC, id DESC) AS position
  FROM "Certificate" WHERE verification = 'CB_CONFIRMED_EXTERNAL_ISSUANCE'
)
UPDATE "Certificate" c SET "lifecycleStatus" = CASE WHEN r.position = 1 THEN 'CURRENT' ELSE 'SUPERSEDED' END
FROM ranked r WHERE c.id = r.id;
CREATE UNIQUE INDEX "Certificate_one_current_per_case" ON "Certificate" ("caseId") WHERE "lifecycleStatus" = 'CURRENT';
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_lifecycle_check" CHECK ("lifecycleStatus" IN ('PENDING', 'CURRENT', 'SUPERSEDED', 'REVOKED'));
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_origin_check" CHECK (origin IN ('EXISTING_EXTERNAL', 'WORKFLOW'));
