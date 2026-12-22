"use client";

import { useState } from "react";
import { ScopeInputs } from "@/components/admin/AdminUi";
import { fieldClass, labelClass, toolButtonClass } from "@/components/portal/form-styles";

/** Choix de période (GET) des activités et des statistiques. Les dates n'apparaissent que si on les choisit. */
export function PeriodForm({ assignment, value, from, to }: { assignment: { roleCode: string; scopeId: string | null }; value: string; from: string; to: string }) {
  const [period, setPeriod] = useState(value);
  return (
    <form className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
      <ScopeInputs assignment={assignment} />
      <div className="sm:w-56"><label htmlFor="periode" className={labelClass}>Période</label><select id="periode" name="period" value={period} onChange={(event) => setPeriod(event.target.value)} className={fieldClass()}><option value="30d">30 derniers jours</option><option value="90d">90 derniers jours</option><option value="12m">12 derniers mois</option><option value="year">Depuis janvier</option><option value="custom">Choisir les dates</option></select></div>
      {period === "custom" && <>
        <div><label htmlFor="periode-debut" className={labelClass}>Du</label><input id="periode-debut" type="date" name="from" required defaultValue={from} className={fieldClass()} /></div>
        <div><label htmlFor="periode-fin" className={labelClass}>Au</label><input id="periode-fin" type="date" name="to" required defaultValue={to} className={fieldClass()} /></div>
      </>}
      <button className={`${toolButtonClass} min-h-12`}>Afficher</button>
    </form>
  );
}
