import { z } from "zod";

/** Règle commune au premier mot de passe et aux changements suivants. */
export const newPasswordSchema = z.object({
  password: z.string().min(12, "Le nouveau mot de passe doit contenir au moins 12 caractères.").max(128, "Le nouveau mot de passe est trop long (128 caractères au plus)."),
  confirmation: z.string(),
}).refine((value) => value.password === value.confirmation, {
  message: "Les deux mots de passe ne correspondent pas.",
  path: ["confirmation"],
});
