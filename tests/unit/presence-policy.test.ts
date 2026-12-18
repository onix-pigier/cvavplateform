import assert from "node:assert/strict";
import test from "node:test";
import { closeAttendanceSchema, recordPresenceSchema } from "../../modules/activities/schema";
import { attendanceStatusFromLegacyBoolean, legacyPresenceBoolean } from "../../modules/activities/roster-policy";

test("all four attendance statuses are accepted and map to the legacy Boolean projection", () => {
  const cases = [
    { status: "PRESENT", present: true },
    { status: "LATE", present: true },
    { status: "ABSENT", present: false },
    { status: "EXCUSED", present: false },
  ] as const;
  for (const item of cases) {
    const parsed = recordPresenceSchema.safeParse({ participantId: "d2719e2c-9a5b-4e3c-9203-df64a9f0fba1", status: item.status, ...(item.status === "EXCUSED" ? { justification: "Motif de test." } : {}) });
    assert.equal(parsed.success, true, item.status);
    assert.equal(legacyPresenceBoolean(item.status), item.present);
  }
});

test("EXCUSED requires a non-empty trimmed justification", () => {
  const participantId = "d2719e2c-9a5b-4e3c-9203-df64a9f0fba1";
  assert.equal(recordPresenceSchema.safeParse({ participantId, status: "EXCUSED" }).success, false);
  assert.equal(recordPresenceSchema.safeParse({ participantId, status: "EXCUSED", justification: "   " }).success, false);
  assert.equal(recordPresenceSchema.safeParse({ participantId, status: "EXCUSED", justification: "Motif valable" }).success, true);
  assert.equal(recordPresenceSchema.safeParse({ participantId, status: "ABSENT" }).success, true);
  assert.equal(recordPresenceSchema.safeParse({ participantId, status: "LATE" }).success, true);
  assert.equal(recordPresenceSchema.safeParse({ participantId, status: "PRESENT" }).success, true);
});

test("legacy Boolean reads are interpreted without writing a status", () => {
  assert.equal(attendanceStatusFromLegacyBoolean(true), "PRESENT");
  assert.equal(attendanceStatusFromLegacyBoolean(false), "ABSENT");
});

test("attendance closing requires an explicit confirmation", () => {
  assert.equal(closeAttendanceSchema.safeParse({}).success, false);
  assert.equal(closeAttendanceSchema.safeParse({ confirm: false }).success, false);
  assert.equal(closeAttendanceSchema.safeParse({ confirm: true }).success, true);
});
