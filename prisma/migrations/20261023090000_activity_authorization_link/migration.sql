ALTER TABLE "activity_types"
  ADD COLUMN "requiresAuthorization" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "activities"
  ADD COLUMN "authorizationRequired" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "authorizingRequestId" TEXT;

ALTER TABLE "certificate_requests"
  ADD COLUMN "activityId" TEXT;

CREATE UNIQUE INDEX "activities_authorizingRequestId_key"
  ON "activities"("authorizingRequestId");

CREATE INDEX "certificate_requests_activityId_createdAt_idx"
  ON "certificate_requests"("activityId", "createdAt");

ALTER TABLE "activities"
  ADD CONSTRAINT "activities_authorizingRequestId_fkey"
  FOREIGN KEY ("authorizingRequestId") REFERENCES "certificate_requests"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "certificate_requests"
  ADD CONSTRAINT "certificate_requests_activityId_fkey"
  FOREIGN KEY ("activityId") REFERENCES "activities"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
