"use server";

import { revalidatePath } from "next/cache";
import { resubmitActivityAuthorization as resubmitService, ActivitiesForbiddenError, ActivitiesValidationError } from "@/modules/activities/service";

export async function resubmitActivityAuthorizationAction(input: {
  activityId: string;
  name: string;
  startDate: string;
  endDate: string;
  location: string | null;
}) {
  try {
    const result = await resubmitService(input);
    revalidatePath(`/admin/activites/${input.activityId}`);
    revalidatePath("/admin/activites");
    revalidatePath("/admin/demandes");
    return { success: true as const, message: "La nouvelle demande a été soumise.", requestId: result.requestId };
  } catch (error) {
    if (error instanceof ActivitiesForbiddenError || error instanceof ActivitiesValidationError) {
      return { success: false as const, message: error.message };
    }
    return { success: false as const, message: "La demande n’a pas pu être resoumise. Réessayez." };
  }
}
