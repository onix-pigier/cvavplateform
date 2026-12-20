import { getSession } from "@/lib/auth";
import { jsonData, jsonError, UNAUTHENTICATED } from "@/lib/http";
import { logger } from "@/lib/logger";
import { ActivitiesAuthorizationPendingError, ActivitiesForbiddenError, ActivitiesValidationError, getActivityRoster } from "@/modules/activities/service";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return UNAUTHENTICATED();
  try {
    return jsonData(await getActivityRoster((await params).id));
  } catch (error) {
    logger.error("activity_roster_read_failed", { error });
    if (error instanceof ActivitiesAuthorizationPendingError) return jsonError("ACTIVITY_AUTHORIZATION_PENDING", error.message, 423, req);
    if (error instanceof ActivitiesValidationError) return jsonError("VALIDATION_ERROR", error.message, 422, req);
    if (error instanceof ActivitiesForbiddenError) return jsonError("FORBIDDEN_SCOPE", error.message, 403, req);
    return jsonError("ACTIVITY_ROSTER_UNAVAILABLE", "Impossible de charger la liste des participants.", 500, req);
  }
}
