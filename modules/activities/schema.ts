import { z } from "zod";
import { placeId } from "@/modules/organisation/schema";

const scopeTypeSchema = z.enum(["DIOCESE", "DOYENNE", "PAROISSE", "SECTION", "EQUIPE"]);

export const createActivitySchema = z.object({
  name: z.string().trim().min(2).max(160),
  activityTypeId: z.string().uuid(),
  rosterMode: z.enum(["AUTOMATIC", "EXPLICIT"]).optional(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  location: z.string().trim().max(240).optional().nullable(),
  scopeType: scopeTypeSchema,
  scopeId: placeId(),
}).superRefine((value, ctx) => {
  if (value.endDate < value.startDate) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endDate"], message: "La fin doit être postérieure au début." });
  }
});

export const recordPresenceSchema = z.object({
  participantId: z.string().uuid(),
  status: z.enum(["PRESENT", "ABSENT", "LATE", "EXCUSED"]),
  justification: z.string().trim().max(500).optional().nullable(),
}).superRefine((value, ctx) => {
  if (value.status === "EXCUSED" && !value.justification?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["justification"], message: "Une justification est obligatoire pour une absence excusée." });
  }
});

export const closeAttendanceSchema = z.object({ confirm: z.literal(true) });

export const resubmitActivityAuthorizationSchema = z.object({
  activityId: z.string().uuid(),
  name: z.string().trim().min(2).max(160),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  location: z.string().trim().max(240).optional().nullable(),
}).superRefine((value, ctx) => {
  if (value.endDate < value.startDate) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endDate"], message: "La fin doit être postérieure au début." });
  }
});

export const rosterParticipantSchema = z.object({
  personId: z.string().uuid(),
});

export const rosterParticipantActionSchema = z.object({
  action: z.enum(["CONFIRM", "WITHDRAW"]),
});

export const freezeRosterSchema = z.object({
  completeness: z.enum(["COMPLETE", "PARTIAL"]).optional(),
  reason: z.string().trim().min(5).max(500).optional(),
}).superRefine((value, ctx) => {
  if (value.completeness === "PARTIAL" && !value.reason) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reason"], message: "Un motif est obligatoire pour une liste partielle." });
  }
});

export type CreateActivityInput = z.infer<typeof createActivitySchema>;
export type RecordPresenceInput = z.infer<typeof recordPresenceSchema>;
export type CloseAttendanceInput = z.infer<typeof closeAttendanceSchema>;
export type ResubmitActivityAuthorizationInput = z.infer<typeof resubmitActivityAuthorizationSchema>;
export type FreezeRosterInput = z.infer<typeof freezeRosterSchema>;
