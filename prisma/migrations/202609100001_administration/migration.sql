ALTER TABLE "Tenant" ADD COLUMN "directoryResourceId" UUID, ADD COLUMN "directoryBodyName" TEXT, ADD COLUMN "verificationReference" TEXT;
CREATE TABLE "SupportGrant" (
 "id" UUID PRIMARY KEY, "tenantId" UUID NOT NULL REFERENCES "Tenant"("id"),
 "caseId" UUID NOT NULL, "requestedBy" UUID NOT NULL REFERENCES "Membership"("id"),
 "reason" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING',
 "approvedBy" UUID REFERENCES "Membership"("id"), "approvedAt" TIMESTAMP(3),
 "expiresAt" TIMESTAMP(3) NOT NULL, "revokedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY ("caseId", "tenantId") REFERENCES "IcvCase"("id", "tenantId"),
 CHECK ("status" IN ('PENDING','ACTIVE','REVOKED','DECLINED'))
);
CREATE INDEX "SupportGrant_tenantId_caseId_idx" ON "SupportGrant"("tenantId", "caseId");
CREATE INDEX "SupportGrant_requestedBy_status_idx" ON "SupportGrant"("requestedBy", "status");
CREATE INDEX "AuditEvent_createdAt_id_idx" ON "AuditEvent"("createdAt", "id");
CREATE INDEX "AuditEvent_action_idx" ON "AuditEvent"("action");
CREATE INDEX "JobRun_status_updatedAt_idx" ON "JobRun"("status", "updatedAt");
