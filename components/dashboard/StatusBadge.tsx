import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "info" | "positive" | "warning" | "danger";

const toneClasses: Record<BadgeTone, string> = {
  neutral: "text-on-surface-variant ring-1 ring-inset ring-outline-variant",
  info: "bg-surface-container-high text-on-surface",
  positive: "bg-primary-fixed text-on-primary-fixed",
  warning: "bg-tertiary-fixed text-on-tertiary-fixed",
  danger: "bg-error-container text-on-error-container",
};

/** Pastille d'état sobre : libellé en clair, teinte selon le sens de l'état. */
export function StatusBadge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${toneClasses[tone]}`}>{children}</span>;
}
