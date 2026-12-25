export type PeriodFilter = { from: Date; to: Date; label: string; value: string };

const DAY = 24 * 60 * 60 * 1000;

export function parsePeriod(params: URLSearchParams, now = new Date()): PeriodFilter {
  const preset = params.get("period") ?? "90d";
  const end = new Date(now);
  end.setUTCHours(23, 59, 59, 999);
  let from = new Date(now);
  let label = "90 derniers jours";
  if (preset === "30d") {
    from = new Date(now.getTime() - 29 * DAY);
    label = "30 derniers jours";
  } else if (preset === "12m") {
    from.setUTCMonth(from.getUTCMonth() - 11, 1);
    from.setUTCHours(0, 0, 0, 0);
    label = "12 derniers mois";
  } else if (preset === "year") {
    from = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    label = "Depuis le début de l’année";
  } else if (preset === "custom") {
    const startInput = params.get("from");
    const endInput = params.get("to");
    const startDate = startInput ? new Date(`${startInput}T00:00:00.000Z`) : null;
    const endDate = endInput ? new Date(`${endInput}T23:59:59.999Z`) : null;
    const validDate = (value: Date | null, input: string | null) => Boolean(value && input && Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === input);
    if (validDate(startDate, startInput) && validDate(endDate, endInput) && startDate! <= endDate! && endDate!.getTime() - startDate!.getTime() <= 366 * DAY) {
      from = startDate!;
      end.setTime(endDate!.getTime());
      label = "Période personnalisée";
    }
  } else {
    from = new Date(now.getTime() - 89 * DAY);
  }
  from.setUTCHours(0, 0, 0, 0);
  return { from, to: end, label, value: preset };
}

export type PeriodBucket = { start: Date; end: Date; label: string; detail: string };

/**
 * Découpe d'une période en points de courbe : des semaines jusqu'à 100 jours, des mois au-delà.
 * Les semaines sont comptées depuis la fin : la dernière est entière, une chute en bout de courbe n'est jamais due au calendrier.
 */
export function periodBuckets({ from, to }: Pick<PeriodFilter, "from" | "to">): PeriodBucket[] {
  const day = (date: Date, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) => date.toLocaleDateString("fr-FR", { ...options, timeZone: "UTC" });
  const days = Math.round((to.getTime() + 1 - from.getTime()) / DAY);
  const buckets: PeriodBucket[] = [];
  if (days <= 100) {
    for (let count = Math.ceil(days / 7); count > 0; count--) {
      const start = new Date(Math.max(from.getTime(), to.getTime() + 1 - count * 7 * DAY));
      const end = new Date(to.getTime() - (count - 1) * 7 * DAY);
      buckets.push({ start, end, label: day(start), detail: day(start) === day(end) ? `le ${day(start)}` : `du ${day(start)} au ${day(end)}` });
    }
    return buckets;
  }
  for (let start = from; start <= to;) {
    const next = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    buckets.push({ start, end: new Date(Math.min(next.getTime() - 1, to.getTime())), label: day(start, { month: "short", year: "2-digit" }), detail: day(start, { month: "long", year: "numeric" }) });
    start = next;
  }
  return buckets;
}
