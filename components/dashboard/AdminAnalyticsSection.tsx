import { Panel } from "@/components/admin/AdminUi";

type Point = { month: string; memberships: number; activities: number; presences: number };
const series = [
  { key: "memberships", title: "Nouveaux membres", unit: "membres", shape: "b" },
  { key: "activities", title: "Activités", unit: "activités", shape: "c" },
  { key: "presences", title: "Présences", unit: "présences", shape: "d" },
] as const;

/** Trois mesures, trois échelles : chacune a son relevé mensuel, lisible sans légende. */
export function AdminAnalyticsSection({ points }: { points: Point[] }) {
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      {series.map(({ key, title, unit, shape }) => {
        const max = Math.max(1, ...points.map((point) => point[key]));
        const total = points.reduce((sum, point) => sum + point[key], 0);
        return (
          <Panel key={key} id={`mois-${key}`} title={title} shape={shape} intro={total ? `${total.toLocaleString("fr-FR")} sur la période, par mois.` : "Rien d’enregistré sur la période."}>
            {total > 0 && <ul className="grid gap-2">{points.map((point) => (
              <li key={point.month} className="grid grid-cols-[4.5rem_minmax(0,1fr)_3rem] items-center gap-3 text-[14px]">
                <span>{point.month}</span>
                <span aria-hidden="true" className="h-3 rounded-full bg-marine-900/10"><span className="block h-full rounded-full bg-marine-900" style={{ width: `${(point[key] / max) * 100}%` }} /></span>
                <span className="text-right font-bold tabular-nums text-marine-950">{point[key].toLocaleString("fr-FR")}<span className="sr-only"> {unit}</span></span>
              </li>
            ))}</ul>}
          </Panel>
        );
      })}
    </div>
  );
}
