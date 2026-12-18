export type ActivityRosterMode = "AUTOMATIC" | "EXPLICIT";
export type InitialActivityRosterStatus = "NOT_OPEN" | "OPEN";
export type AttendanceStatusValue = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";

/** A configured type default is authoritative; otherwise a creator choice is required. */
export function resolveActivityRosterMode(
  defaultMode: ActivityRosterMode | null,
  requestedMode: ActivityRosterMode | undefined,
): ActivityRosterMode | null {
  return defaultMode ?? requestedMode ?? null;
}

/** The existing authorization decision controls whether roster operations can begin. */
export function initialActivityRosterStatus(authorizationPending: boolean): InitialActivityRosterStatus {
  return authorizationPending ? "NOT_OPEN" : "OPEN";
}

/**
 * Membership dates use a half-open interval [startDate, endDate). An open
 * interval is eligible only while its current membership flag remains active;
 * a recorded end date is sufficient to evaluate historical activity dates.
 */
export function isMembershipEligibleAt(
  membership: { startDate: Date; endDate: Date | null; isActive: boolean },
  activityStart: Date,
): boolean {
  if (membership.startDate > activityStart) return false;
  if (membership.endDate) return activityStart < membership.endDate;
  return membership.isActive;
}

/** Temporary compatibility projection for legacy consumers of Presence.present. */
export function legacyPresenceBoolean(status: AttendanceStatusValue): boolean {
  return status === "PRESENT" || status === "LATE";
}

/** Read-only interpretation of a legacy Boolean row; it does not backfill status. */
export function attendanceStatusFromLegacyBoolean(present: boolean): "PRESENT" | "ABSENT" {
  return present ? "PRESENT" : "ABSENT";
}
