import { z } from "zod";
import { normalizeSearchText } from "@/lib/portal/directory";

// Règles pures de l'identité d'une personne, partagées par l'inscription d'un membre et la création d'un compte.

const blankToUndefined = (value: unknown) => value == null || (typeof value === "string" && !value.trim()) ? undefined : value;
const requiredText = (message: string, max = 80) => z.string({ error: message }).trim().min(1, message).max(max, `Limitez ce champ à ${max} caractères.`);
const phone = z.string().trim().min(8, "Saisissez un numéro de téléphone valide, 8 chiffres au moins.").max(24, "Saisissez un numéro de téléphone valide.").regex(/^[+0-9 ()-]+$/, "Saisissez un numéro de téléphone valide.");

export const optionalText = (max: number) => z.preprocess(blankToUndefined, requiredText("", max).optional());
export const optionalPhone = z.preprocess(blankToUndefined, phone.optional());
export const optionalEmail = z.preprocess(blankToUndefined, z.string().trim().toLowerCase().email("Saisissez une adresse e-mail valide, ou laissez le champ vide.").max(160, "Saisissez une adresse e-mail valide.").optional());

const BIRTH_DATE_MESSAGE = "Indiquez une date de naissance valide.";
export const identitySchema = z.object({
  firstName: requiredText("Indiquez le prénom."),
  lastName: requiredText("Indiquez le nom."),
  birthDate: z.string({ error: BIRTH_DATE_MESSAGE }).regex(/^\d{4}-\d{2}-\d{2}$/, BIRTH_DATE_MESSAGE)
    .refine((value) => {
      const date = new Date(`${value}T00:00:00.000Z`);
      return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && date <= new Date() && date.getUTCFullYear() >= 1900;
    }, BIRTH_DATE_MESSAGE)
    .transform((value) => new Date(`${value}T00:00:00.000Z`)),
  sex: z.enum(["M", "F"], { error: "Choisissez le sexe." }),
  phone: optionalPhone,
  email: optionalEmail,
});

/** Premier message de chaque champ. */
export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
  return fieldErrors;
}

/** Même nom, aux accents, à la casse et à l'ordre des mots près : « KOUASSI Awa » = « Awa Kouassi ». */
export function isSamePersonName(a: { firstName: string; lastName: string }, b: { firstName: string; lastName: string }): boolean {
  const key = (person: typeof a) => normalizeSearchText(`${person.firstName} ${person.lastName}`).split(/\s+/).sort().join(" ");
  return key(a) === key(b);
}
