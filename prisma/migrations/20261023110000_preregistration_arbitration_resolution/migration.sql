CREATE TYPE "PreRegistrationArbitrationResolution" AS ENUM (
  'LINK_EXISTING',
  'FALSE_POSITIVE',
  'REJECTED'
);

ALTER TABLE "pre_registrations"
  ADD COLUMN "matchedPersonId" TEXT,
  ADD COLUMN "arbitrationResolution" "PreRegistrationArbitrationResolution",
  ADD COLUMN "arbitratedByAccountId" TEXT,
  ADD COLUMN "arbitratedAt" TIMESTAMP(3);

CREATE INDEX "pre_registrations_matchedPersonId_idx"
  ON "pre_registrations"("matchedPersonId");

ALTER TABLE "pre_registrations"
  ADD CONSTRAINT "pre_registrations_matchedPersonId_fkey"
    FOREIGN KEY ("matchedPersonId") REFERENCES "persons"("id")
    ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "pre_registrations_arbitratedByAccountId_fkey"
    FOREIGN KEY ("arbitratedByAccountId") REFERENCES "accounts"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
