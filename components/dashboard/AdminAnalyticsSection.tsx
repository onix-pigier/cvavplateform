import { Panel } from "@/components/admin/AdminUi";
import { TrendChart } from "@/components/dashboard/TrendChart";

type Point = { label: string; detail: string; memberships: number; activities: number; presences: number };
const series = [
  { key: "memberships", title: "Nouveaux membres", unit: "nouveaux membres", shape: "b", wide: true },
  { key: "activities", title: "Activités", unit: "activités", shape: "c", wide: false },
  { key: "presences", title: "Présences", unit: "présences", shape: "d", wide: false },
] as const;

/** Trois mesures, trois échelles : chacune a sa courbe, lisible sans légende. */
export function AdminAnalyticsSection({ points }: { points: Point[] }) {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      {series.map(({ key, title, unit, shape, wide }) => {
        const total = points.reduce((sum, point) => sum + point[key], 0);
        return (
          <Panel key={key} id={`courbe-${key}`} title={title} shape={shape} className={wide ? "xl:col-span-2" : ""} action={total > 0 && <p className="leading-none sm:text-right"><strong className="text-[34px] font-extrabold tabular-nums tracking-[-0.03em] text-marine-950">{total.toLocaleString("fr-FR")}</strong><span className="mt-1 block text-[14px]">sur la période</span></p>}>
            {total > 0 ? <TrendChart unit={unit} height={wide ? 260 : 200} points={points.map((point) => ({ label: point.label, detail: point.detail, value: point[key] }))} /> : <p className="text-[15px] leading-6">Rien d’enregistré sur la période.</p>}
          </Panel>
        );
      })}
    </div>
  );
}
