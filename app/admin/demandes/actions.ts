"use server";

import { revalidatePath } from "next/cache";
import { errorCode, logger } from "@/lib/logger";
import { createCertificateRequest, RequestForbiddenError, RequestValidationError } from "@/modules/requests/service";

export type CreateRequestState = { status: "idle" | "error" | "success"; message?: string; fieldErrors?: Record<string, string> };

export async function createRequestAction(_previous: CreateRequestState, formData: FormData): Promise<CreateRequestState> {
  const value = (name: string) => String(formData.get(name) ?? "");
  try {
    await createCertificateRequest({ role: value("role"), scopeId: value("scopeId"), requestTypeId: value("requestTypeId"), requesterId: value("beneficiaryId"), details: value("details") });
  } catch (error) {
    if (error instanceof RequestValidationError) {
      const { requesterId, ...fieldErrors } = error.fieldErrors ?? {};
      return { status: "error", message: error.message, fieldErrors: { ...fieldErrors, ...(requesterId ? { beneficiaryId: requesterId } : {}) } };
    }
    if (error instanceof RequestForbiddenError) return { status: "error", message: error.message };
    logger.error("request_create_failed", { code: errorCode(error) });
    return { status: "error", message: "La demande n’a pas pu être envoyée. Réessayez." };
  }
  revalidatePath("/admin/demandes");
  return { status: "success", message: "La demande est envoyée à l’administrateur diocésain." };
}
