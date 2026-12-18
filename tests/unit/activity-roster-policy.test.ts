import assert from "node:assert/strict";
import test from "node:test";
import { initialActivityRosterStatus, isMembershipEligibleAt, resolveActivityRosterMode } from "../../modules/activities/roster-policy";

test("a configured type default takes precedence over a submitted mode", () => {
  assert.equal(resolveActivityRosterMode("EXPLICIT", "AUTOMATIC"), "EXPLICIT");
});

test("a type without a default requires and accepts either supported mode", () => {
  assert.equal(resolveActivityRosterMode(null, "AUTOMATIC"), "AUTOMATIC");
  assert.equal(resolveActivityRosterMode(null, "EXPLICIT"), "EXPLICIT");
  assert.equal(resolveActivityRosterMode(null, undefined), null);
});

test("the initial roster status follows the existing authorization decision", () => {
  assert.equal(initialActivityRosterStatus(true), "NOT_OPEN");
  assert.equal(initialActivityRosterStatus(false), "OPEN");
});

test("membership eligibility uses the half-open interval at the activity start", () => {
  const start = new Date("2026-11-05T09:00:00.000Z");
  assert.equal(isMembershipEligibleAt({ startDate: start, endDate: null, isActive: true }, start), true);
  assert.equal(isMembershipEligibleAt({ startDate: new Date(start.getTime() + 1), endDate: null, isActive: true }, start), false);
  assert.equal(isMembershipEligibleAt({ startDate: new Date(start.getTime() - 1), endDate: start, isActive: false }, start), false);
  assert.equal(isMembershipEligibleAt({ startDate: new Date(start.getTime() - 1), endDate: new Date(start.getTime() + 1), isActive: false }, start), true);
  assert.equal(isMembershipEligibleAt({ startDate: new Date(start.getTime() - 1), endDate: null, isActive: false }, start), false);
});
