"use server";

import { revalidatePath } from "next/cache";
import { errorCode, logger } from "@/lib/logger";
import { markMyNotificationRead } from "@/modules/notifications/service";

/** Un avis lu quitte l'accueil du panel. */
export async function markNotificationReadAction(formData: FormData) {
  try {
    await markMyNotificationRead({ notificationId: String(formData.get("notificationId") ?? "") });
  } catch (error) {
    logger.error("notification_read_failed", { code: errorCode(error) });
  }
  revalidatePath("/admin/dashboard");
}
