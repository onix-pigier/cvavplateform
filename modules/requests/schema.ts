import { z } from "zod";

/** Une cérémonie se décrit toujours : date souhaitée, lieu, personnes concernées. */
export const CEREMONY_REQUEST_CODE = "CEREMONY";
export const ACTIVITY_REQUEST_PREFIX = "ACTIVITY_AUTHORIZATION_";
export const individualRequestTypeWhere = { OR: [{ code: null }, { code: { not: { startsWith: ACTIVITY_REQUEST_PREFIX } } }] };

export const createCertificateRequestSchema = z.object({
  /** Rôle actif de l'auteur : une personne qui en a plusieurs choisit lequel demande. */
  role: z.string().min(1).max(40),
  scopeId: z.string().min(1).max(200),
  requestTypeId: z.string({ error: "Choisissez le type de demande." }).min(1, "Choisissez le type de demande.").max(200),
  requesterId: z.string({ error: "Choisissez la personne concernée." }).min(1, "Choisissez la personne concernée.").max(200),
  details: z.string().trim().max(2000, "Limitez les précisions à 2000 caractères.").optional(),
}).strict();

export const rejectCertificateRequestSchema = z.object({
  reason: z.string().trim().min(3).max(1000),
}).strict();

export const overrideCertificateRequestSchema = z.object({
  reason: z.string().trim().min(10).max(1000),
}).strict();
