ALTER TABLE "FinancialImport" ADD CONSTRAINT "FinancialImport_document_scope" FOREIGN KEY ("documentId","tenantId","caseId") REFERENCES "Document"("id","tenantId","caseId");
ALTER TABLE "RequirementReview" ADD CONSTRAINT "RequirementReview_document_scope" FOREIGN KEY ("documentId","tenantId","caseId") REFERENCES "Document"("id","tenantId","caseId");
ALTER TABLE "CalculationRun" ADD CONSTRAINT "CalculationRun_resource" FOREIGN KEY ("resourceId") REFERENCES "RegulatoryResource"("id");
CREATE FUNCTION retention_authorised(case_id uuid) RETURNS boolean AS $$
 SELECT EXISTS(SELECT 1 FROM "DeletionRequest" d JOIN "IcvCase" c ON c.id=d."caseId" WHERE c.id=case_id AND NOT c."legalHold" AND c.status IN ('WITHDRAWN','EXPIRED') AND d.status='PENDING' AND d."executeAfter"<=now());
$$ LANGUAGE sql;
CREATE FUNCTION protect_snapshot_content() RETURNS trigger AS $$
BEGIN
 IF TG_OP='DELETE' THEN
   IF retention_authorised(OLD."caseId") THEN RETURN OLD; END IF;
   RAISE EXCEPTION 'Review snapshots are immutable outside authorised retention';
 END IF;
 IF (to_jsonb(OLD)-'stage') IS DISTINCT FROM (to_jsonb(NEW)-'stage') THEN RAISE EXCEPTION 'Snapshot content is immutable'; END IF;
 RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER snapshot_content_immutable BEFORE UPDATE OR DELETE ON "CaseSnapshot" FOR EACH ROW EXECUTE FUNCTION protect_snapshot_content();
CREATE FUNCTION protect_calculation_content() RETURNS trigger AS $$
BEGIN
 IF TG_OP='DELETE' AND retention_authorised(OLD."caseId") THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'Calculation runs are immutable';
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER calculation_content_immutable BEFORE UPDATE OR DELETE ON "CalculationRun" FOR EACH ROW EXECUTE FUNCTION protect_calculation_content();
CREATE FUNCTION protect_resource_content() RETURNS trigger AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Resources cannot be deleted'; END IF;
 IF OLD.status<>'DRAFT' AND (to_jsonb(OLD)-'status') IS DISTINCT FROM (to_jsonb(NEW)-'status') THEN RAISE EXCEPTION 'Reviewed resource content is immutable'; END IF;
 RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER resource_content_immutable BEFORE UPDATE OR DELETE ON "RegulatoryResource" FOR EACH ROW EXECUTE FUNCTION protect_resource_content();
CREATE OR REPLACE FUNCTION protect_document_original() RETURNS trigger AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Use the retention tombstone workflow'; END IF;
 IF NEW.status='DELETED' AND NEW.name='[retained evidence hash]' AND retention_authorised(OLD."caseId") THEN RETURN NEW; END IF;
 IF (OLD."tenantId",OLD."caseId",OLD."requirementKey",OLD."sha256",OLD."objectKey",OLD."version",OLD."bytes",OLD."name",OLD."mime",OLD."uploadedBy",OLD."createdAt") IS DISTINCT FROM
    (NEW."tenantId",NEW."caseId",NEW."requirementKey",NEW."sha256",NEW."objectKey",NEW."version",NEW."bytes",NEW."name",NEW."mime",NEW."uploadedBy",NEW."createdAt") THEN RAISE EXCEPTION 'Original evidence metadata is immutable'; END IF;
 RETURN NEW;
END; $$ LANGUAGE plpgsql;
