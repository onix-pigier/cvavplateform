import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "info" | "positive" | "warning" | "danger";

const toneClasses: Record<BadgeTone, string> = {
  neutral: "bg-sable-100 text-marine-900",
  info: "bg-ciel-200 text-marine-950",
  positive: "bg-feuille-700 text-sable-50",
  warning: "bg-caramel-300 text-marine-950",
  danger: "bg-laterite-700 text-sable-50",
};

/** Pastille d'état sobre : libellé en clair, teinte selon le sens de l'état. */
export function StatusBadge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return <span className={`inline-flex min-h-7 items-center whitespace-nowrap rounded-full px-3 py-0.5 text-[13px] font-semibold ${toneClasses[tone]}`}>{children}</span>;
}
