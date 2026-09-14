CREATE FUNCTION protect_document_original() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Original evidence deletion requires an approved retention workflow';
  END IF;
  IF (OLD."tenantId", OLD."caseId", OLD."requirementKey", OLD."sha256", OLD."objectKey", OLD."version", OLD."bytes", OLD."name", OLD."mime", OLD."uploadedBy", OLD."createdAt") IS DISTINCT FROM
     (NEW."tenantId", NEW."caseId", NEW."requirementKey", NEW."sha256", NEW."objectKey", NEW."version", NEW."bytes", NEW."name", NEW."mime", NEW."uploadedBy", NEW."createdAt") THEN
    RAISE EXCEPTION 'Original evidence metadata is immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER document_original_immutable BEFORE UPDATE OR DELETE ON "Document"
FOR EACH ROW EXECUTE FUNCTION protect_document_original();
