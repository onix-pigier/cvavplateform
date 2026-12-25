"use server";

import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { clientIp } from "@/lib/client-ip";
import { errorCode, logger } from "@/lib/logger";
import { PUBLIC_DIRECTORY_TAG } from "@/modules/organisation/public-page";
import * as service from "@/modules/organisation/service";

export type OrganisationFormState = { status: "idle" | "error" | "success"; message?: string; fieldErrors?: Record<string, string> };

async function submit(
  formData: FormData,
  write: (raw: unknown, ipAddress: string | null) => Promise<{ name: string }>,
  done: (name: string) => string,
): Promise<OrganisationFormState> {
  let name: string;
  try {
    ({ name } = await write(Object.fromEntries(formData), clientIp(await headers())));
  } catch (error) {
    if (error instanceof service.ValidationError) return { status: "error", message: error.message, fieldErrors: error.fieldErrors };
    if (error instanceof service.ForbiddenError) return { status: "error", message: error.message };
    logger.error("organisation_write_failed", { code: errorCode(error) });
    return { status: "error", message: "L’enregistrement n’a pas abouti. Réessayez." };
  }
  updateTag(PUBLIC_DIRECTORY_TAG);
  return { status: "success", message: done(name) };
}

export async function createDeaneryAction(_previous: OrganisationFormState, formData: FormData) {
  return submit(formData, service.createDeanery, (name) => `${name} est ajouté.`);
}

export async function updateDeaneryAction(_previous: OrganisationFormState, formData: FormData) {
  return submit(formData, service.updateDeanery, (name) => `${name} est à jour.`);
}

export async function createParishAction(_previous: OrganisationFormState, formData: FormData) {
  return submit(formData, service.createParish, (name) => `La paroisse ${name} et sa section CV-AV sont ajoutées.`);
}

export async function updateParishAction(_previous: OrganisationFormState, formData: FormData) {
  return submit(formData, service.updateParish, (name) => `La paroisse ${name} est à jour.`);
}
