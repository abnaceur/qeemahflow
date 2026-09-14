CREATE TABLE "AiReview" (
  "id" UUID NOT NULL PRIMARY KEY,
  "tenantId" UUID NOT NULL,
  "caseId" UUID NOT NULL,
  "cbTenantId" UUID NOT NULL,
  "createdBy" TEXT NOT NULL,
  "caseVersion" INTEGER NOT NULL,
  "inputHash" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "modelDigest" TEXT,
  "skillVersion" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'RUNNING',
  "context" JSONB NOT NULL,
  "result" JSONB,
  "decisions" JSONB NOT NULL DEFAULT '{}',
  "error" TEXT,
  "durationMs" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "AiReview_case_scope" FOREIGN KEY ("caseId", "tenantId") REFERENCES "IcvCase" ("id", "tenantId"),
  CONSTRAINT "AiReview_cb_scope" FOREIGN KEY ("cbTenantId") REFERENCES "Tenant" ("id"),
  CONSTRAINT "AiReview_status_check" CHECK ("status" IN ('RUNNING','COMPLETED','FAILED'))
);
CREATE INDEX "AiReview_tenantId_caseId_cbTenantId_createdAt_idx" ON "AiReview" ("tenantId", "caseId", "cbTenantId", "createdAt");
CREATE INDEX "AiReview_status_createdAt_idx" ON "AiReview" ("status", "createdAt");
