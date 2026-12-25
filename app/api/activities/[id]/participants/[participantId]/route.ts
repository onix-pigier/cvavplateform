import { getSession } from "@/lib/auth";
import { jsonData, jsonError, UNAUTHENTICATED, readJsonBody } from "@/lib/http";
import { logger } from "@/lib/logger";
import { ActivitiesAuthorizationPendingError, ActivitiesForbiddenError, ActivitiesValidationError, updateRosterParticipant, withdrawOwnRosterParticipation } from "@/modules/activities/service";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; participantId: string }> }) {
  if (!(await getSession())) return UNAUTHENTICATED();
  try {
    const { id, participantId } = await params;
    const body = await readJsonBody(req) as { action?: string };
    try {
      return jsonData(await updateRosterParticipant(id, participantId, body));
    } catch (error) {
      if (body.action !== "WITHDRAW" || !(error instanceof ActivitiesForbiddenError)) throw error;
      return jsonData(await withdrawOwnRosterParticipation(id, participantId));
    }
  } catch (error) {
    logger.error("activity_participant_update_failed", { error });
    if (error instanceof ActivitiesAuthorizationPendingError) return jsonError("ACTIVITY_AUTHORIZATION_PENDING", error.message, 423, req);
    if (error instanceof ActivitiesValidationError) return jsonError("VALIDATION_ERROR", error.message, 422, req);
    if (error instanceof ActivitiesForbiddenError) return jsonError("FORBIDDEN_SCOPE", error.message, 403, req);
    return jsonError("ACTIVITY_PARTICIPANT_UPDATE_FAILED", "Impossible de modifier cette inscription.", 500, req);
  }
}
