/*
  Warnings:

  - A unique constraint covering the columns `[participantId]` on the table `presences` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "ActivityRosterMode" AS ENUM ('AUTOMATIC', 'EXPLICIT');

-- CreateEnum
CREATE TYPE "ActivityRosterStatus" AS ENUM ('NOT_OPEN', 'OPEN', 'FROZEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "RosterCompleteness" AS ENUM ('COMPLETE', 'PARTIAL', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "ParticipantStatus" AS ENUM ('EXPECTED', 'REGISTERED', 'CONFIRMED', 'WITHDRAWN', 'REMOVED');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED');

-- AlterTable
ALTER TABLE "activities" ADD COLUMN     "rosterClosedAt" TIMESTAMP(3),
ADD COLUMN     "rosterClosedByAccountId" TEXT,
ADD COLUMN     "rosterCompleteness" "RosterCompleteness",
ADD COLUMN     "rosterDeadlineAt" TIMESTAMP(3),
ADD COLUMN     "rosterFrozenAt" TIMESTAMP(3),
ADD COLUMN     "rosterFrozenByAccountId" TEXT,
ADD COLUMN     "rosterMode" "ActivityRosterMode",
ADD COLUMN     "rosterStatus" "ActivityRosterStatus";

-- AlterTable
ALTER TABLE "activity_types" ADD COLUMN     "closureDelayMinutes" INTEGER,
ADD COLUMN     "defaultRosterMode" "ActivityRosterMode";

-- AlterTable
ALTER TABLE "presences" ADD COLUMN     "participantId" TEXT,
ADD COLUMN     "status" "AttendanceStatus",
ADD COLUMN     "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "activity_participants" (
    "id" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "sourceMembershipId" TEXT,
    "status" "ParticipantStatus" NOT NULL,
    "registeredAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "withdrawnAt" TIMESTAMP(3),
    "territorySnapshotAt" TIMESTAMP(3),
    "dioceseId" TEXT,
    "deaneryId" TEXT,
    "parishId" TEXT,
    "sectionId" TEXT,
    "teamId" TEXT,
    "dioceseNameSnapshot" TEXT,
    "deaneryNameSnapshot" TEXT,
    "parishNameSnapshot" TEXT,
    "sectionNameSnapshot" TEXT,
    "teamNameSnapshot" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "activity_participants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "activity_participants_activityId_status_idx" ON "activity_participants"("activityId", "status");

-- CreateIndex
CREATE INDEX "activity_participants_personId_createdAt_idx" ON "activity_participants"("personId", "createdAt");

-- CreateIndex
CREATE INDEX "activity_participants_sourceMembershipId_idx" ON "activity_participants"("sourceMembershipId");

-- CreateIndex
CREATE INDEX "activity_participants_activityId_dioceseId_idx" ON "activity_participants"("activityId", "dioceseId");

-- CreateIndex
CREATE INDEX "activity_participants_activityId_deaneryId_idx" ON "activity_participants"("activityId", "deaneryId");

-- CreateIndex
CREATE INDEX "activity_participants_activityId_parishId_idx" ON "activity_participants"("activityId", "parishId");

-- CreateIndex
CREATE INDEX "activity_participants_activityId_sectionId_idx" ON "activity_participants"("activityId", "sectionId");

-- CreateIndex
CREATE INDEX "activity_participants_activityId_teamId_idx" ON "activity_participants"("activityId", "teamId");

-- CreateIndex
CREATE UNIQUE INDEX "activity_participants_activityId_personId_key" ON "activity_participants"("activityId", "personId");

-- CreateIndex
CREATE UNIQUE INDEX "presences_participantId_key" ON "presences"("participantId");

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_rosterFrozenByAccountId_fkey" FOREIGN KEY ("rosterFrozenByAccountId") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_rosterClosedByAccountId_fkey" FOREIGN KEY ("rosterClosedByAccountId") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "presences" ADD CONSTRAINT "presences_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "activity_participants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_participants" ADD CONSTRAINT "activity_participants_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "activities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_participants" ADD CONSTRAINT "activity_participants_personId_fkey" FOREIGN KEY ("personId") REFERENCES "persons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_participants" ADD CONSTRAINT "activity_participants_sourceMembershipId_fkey" FOREIGN KEY ("sourceMembershipId") REFERENCES "memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;
