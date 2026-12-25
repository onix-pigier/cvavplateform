import { getSession } from "@/lib/auth";
import { jsonData, jsonError, UNAUTHENTICATED, readJsonBody } from "@/lib/http";
import { logger } from "@/lib/logger";
import { ActivitiesAuthorizationPendingError, ActivitiesForbiddenError, ActivitiesValidationError, registerRosterParticipant } from "@/modules/activities/service";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return UNAUTHENTICATED();
  try {
    return jsonData(await registerRosterParticipant((await params).id, await readJsonBody(req)), undefined, { status: 201 });
  } catch (error) {
    logger.error("activity_participant_register_failed", { error });
    if (error instanceof ActivitiesAuthorizationPendingError) return jsonError("ACTIVITY_AUTHORIZATION_PENDING", error.message, 423, req);
    if (error instanceof ActivitiesValidationError) return jsonError("VALIDATION_ERROR", error.message, 422, req);
    if (error instanceof ActivitiesForbiddenError) return jsonError("FORBIDDEN_SCOPE", error.message, 403, req);
    return jsonError("ACTIVITY_PARTICIPANT_REGISTER_FAILED", "Impossible d’inscrire ce participant.", 500, req);
  }
}
