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
