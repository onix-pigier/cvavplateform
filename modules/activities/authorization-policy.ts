import type { ValidationLevel } from "@/lib/generated/prisma/client";

export type ActivityScopeType = "DIOCESE" | "DOYENNE" | "PAROISSE" | "SECTION" | "EQUIPE";

/** Niveau final attendu selon le périmètre organisateur de l'activité. */
export function authorizationPolicy(input: {
  requiresAuthorization: boolean;
  scopeType: ActivityScopeType;
}): { requiredValidationLevel: ValidationLevel; requestTypeCode: string } | null {
  if (!input.requiresAuthorization) return null;

  const levelByScope: Record<ActivityScopeType, ValidationLevel> = {
    EQUIPE: "PAROISSE",
    SECTION: "PAROISSE",
    PAROISSE: "PAROISSE",
    DOYENNE: "DOYENNE",
    DIOCESE: "DIOCESE",
  };
  const requiredValidationLevel = levelByScope[input.scopeType];
  const requestTypeCodeByLevel: Record<ValidationLevel, string> = {
    PAROISSE: "ACTIVITY_AUTHORIZATION_PARISH",
    DOYENNE: "ACTIVITY_AUTHORIZATION_DEANERY",
    DIOCESE: "ACTIVITY_AUTHORIZATION_DIOCESE",
  };

  return { requiredValidationLevel, requestTypeCode: requestTypeCodeByLevel[requiredValidationLevel] };
}
