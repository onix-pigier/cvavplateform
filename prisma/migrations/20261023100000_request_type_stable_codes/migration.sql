ALTER TABLE "request_types"
  ADD COLUMN "code" TEXT;

UPDATE "request_types"
SET "code" = CASE "name"
  WHEN 'Autorisation d’activité paroissiale' THEN 'ACTIVITY_AUTHORIZATION_PARISH'
  WHEN 'Autorisation d’activité de doyenné' THEN 'ACTIVITY_AUTHORIZATION_DEANERY'
  WHEN 'Autorisation d’activité diocésale' THEN 'ACTIVITY_AUTHORIZATION_DIOCESE'
  ELSE "code"
END
WHERE "name" IN (
  'Autorisation d’activité paroissiale',
  'Autorisation d’activité de doyenné',
  'Autorisation d’activité diocésale'
);

CREATE UNIQUE INDEX "request_types_code_key" ON "request_types"("code");
