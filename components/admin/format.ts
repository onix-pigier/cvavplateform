import type { BadgeTone } from "@/components/dashboard/StatusBadge";
import { stripDeaneryPrefix } from "@/lib/portal/directory";

const timeZone = "Africa/Abidjan";
const longDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone });
const shortDateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone });
const dayTime = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone });
const time = new Intl.DateTimeFormat("fr-FR", { timeStyle: "short", timeZone });

/** Dates du panel : toujours à l'heure d'Abidjan, sur le serveur comme dans le navigateur. */
export const formatDate = (date: Date) => longDate.format(date).replace(/^1 /, "1er ");
export const formatDateTime = (date: Date) => shortDateTime.format(date);
export const formatDayTime = (date: Date) => dayTime.format(date);

/** « 20 décembre 2026, 09:00 à 11:00 », ou deux dates complètes si l'activité dure plusieurs jours. */
export function formatPeriod(start: Date, end: Date) {
  return formatDate(start) === formatDate(end)
    ? `${formatDate(start)}, ${time.format(start)} à ${time.format(end)}`
    : `du ${formatDate(start)}, ${time.format(start)} au ${formatDate(end)}, ${time.format(end)}`;
}

export const isToday = (date: Date, now = new Date()) => formatDate(date) === formatDate(now);

/** Les noms en base portent parfois déjà le préfixe : un seul « Doyenné » à l'écran. */
export const deaneryLabel = (name: string) => `Doyenné ${stripDeaneryPrefix(name)}`;

type Badge = { label: string; tone: BadgeTone };

/** Étapes d'une demande, d'une attestation ou d'une autorisation d'activité. */
export const requestStatusBadges: Record<"PENDING" | "SECTION_APPROVED" | "DOYENNE_APPROVED" | "APPROVED" | "ISSUED" | "REJECTED", Badge> = {
  PENDING: { label: "Attend la paroisse", tone: "warning" },
  SECTION_APPROVED: { label: "Attend le doyenné", tone: "warning" },
  DOYENNE_APPROVED: { label: "Attend le diocèse", tone: "warning" },
  APPROVED: { label: "Validée", tone: "positive" },
  ISSUED: { label: "Attestation délivrée", tone: "positive" },
  REJECTED: { label: "Refusée", tone: "danger" },
};

export const personStatusBadges: Record<"ACTIVE" | "SUSPENDED" | "ARCHIVED", Badge> = {
  ACTIVE: { label: "Actif", tone: "positive" },
  SUSPENDED: { label: "Suspendu", tone: "danger" },
  ARCHIVED: { label: "Archivé", tone: "neutral" },
};

/** Responsabilité dans une équipe (LEADER ou ASSISTANT). */
export const leadershipLabel = (role: string) => role === "LEADER" ? "Responsable" : "Assistant";

/** Bouton d'une activité à venir : l'appel n'est proposé que si elle est autorisée. */
export function callAction(activity: { authorized: boolean; status: string; startDate: Date }) {
  const now = activity.authorized && (activity.status === "ONGOING" || isToday(activity.startDate));
  return { now, label: !activity.authorized ? "Voir l’activité" : now ? "Faire l’appel" : "Préparer l’appel" };
}
