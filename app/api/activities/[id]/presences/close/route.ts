import { getSession } from "@/lib/auth";
import { jsonData, jsonError, UNAUTHENTICATED, readJsonBody } from "@/lib/http";
import { logger } from "@/lib/logger";
import { ActivitiesAuthorizationPendingError, ActivitiesForbiddenError, ActivitiesValidationError, closeActivityAttendance } from "@/modules/activities/service";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return UNAUTHENTICATED();
  try {
    return jsonData(await closeActivityAttendance((await params).id, await readJsonBody(req)));
  } catch (error) {
    logger.error("activity_attendance_close_failed", { error });
    if (error instanceof ActivitiesAuthorizationPendingError) return jsonError("ACTIVITY_AUTHORIZATION_PENDING", error.message, 423, req);
    if (error instanceof ActivitiesValidationError) return jsonError("VALIDATION_ERROR", error.message, 422, req);
    if (error instanceof ActivitiesForbiddenError) return jsonError("FORBIDDEN_SCOPE", error.message, 403, req);
    return jsonError("ACTIVITY_ATTENDANCE_CLOSE_FAILED", "Impossible de clôturer la feuille de présence.", 500, req);
  }
}
