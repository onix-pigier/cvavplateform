"use client";

import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import { curvePath, valueScale } from "@/lib/chart";

export type TrendPoint = { label: string; detail: string; value: number };

/**
 * Courbe d'une seule mesure. Le tracé s'étire en SVG ; textes et repères sont en HTML,
 * à taille constante du téléphone au grand écran. Souris, doigt ou flèches du clavier.
 */
export function TrendChart({ points, unit, height = 220 }: { points: TrendPoint[]; unit: string; height?: number }) {
  const gradientId = useId();
  const [active, setActive] = useState<number | null>(null);
  const { max, ticks } = valueScale(Math.max(...points.map((point) => point.value)));
  const x = (index: number) => points.length > 1 ? (index / (points.length - 1)) * 100 : 50;
  const y = (value: number) => 100 - (value / max) * 100;
  const line = curvePath(points.map((point, index) => ({ x: x(index), y: y(point.value) })));
  const labelStep = Math.ceil(points.length / 5);
  const shown = active === null ? null : points[active]!;

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setActive(Math.max(0, Math.min(points.length - 1, Math.round(((event.clientX - box.left) / box.width) * (points.length - 1)))));
  };
  const step = (event: KeyboardEvent) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    setActive((index) => Math.max(0, Math.min(points.length - 1, (index ?? points.length - (move > 0 ? 1 : 0)) + move)));
  };

  return (
    <div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 pt-3">
        <div aria-hidden="true" className="relative min-w-6 text-right text-[13px] tabular-nums text-marine-700" style={{ height }}>
          <span className="invisible">{max.toLocaleString("fr-FR")}</span>
          {ticks.map((tick) => <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(tick)}%` }}>{tick.toLocaleString("fr-FR")}</span>)}
        </div>
        <div tabIndex={0} role="group" aria-label={`Courbe : ${unit}. Flèches gauche et droite pour lire chaque point.`} onPointerMove={follow} onPointerDown={follow} onPointerLeave={() => setActive(null)} onKeyDown={step} onBlur={() => setActive(null)} className="relative mr-2 touch-pan-y rounded-sm" style={{ height }}>
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9FC4EA" stopOpacity="0.75" /><stop offset="1" stopColor="#9FC4EA" stopOpacity="0.08" /></linearGradient></defs>
            {ticks.map((tick) => <line key={tick} x1="0" x2="100" y1={y(tick)} y2={y(tick)} className="stroke-marine-900/15" vectorEffect="non-scaling-stroke" />)}
            {points.length > 1 && <><path d={`${line}L100,100L0,100Z`} fill={`url(#${gradientId})`} /><path d={line} fill="none" className="stroke-marine-900" strokeWidth="2.500" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></>}
          </svg>
          {points.length === 1 && active === null && <span aria-hidden="true" className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-marine-900" style={{ left: "50%", top: `${y(points[0]!.value)}%` }} />}
          {shown && <>
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-marine-900/40" style={{ left: `${x(active!)}%` }} />
            <span aria-hidden="true" className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-sable-50 bg-foulard-500" style={{ left: `${x(active!)}%`, top: `${y(shown.value)}%` }} />
            {/* La bulle se cale du côté où il reste de la place. */}
            <span className="pointer-events-none absolute top-0 z-10 w-max max-w-[12rem] rounded-2xl bg-marine-900 px-3 py-2 text-sable-50 shadow-pose" style={{ left: `${x(active!)}%`, transform: `translateX(${x(active!) > 50 ? "calc(-100% - 10px)" : "10px"})` }}>
              <strong className="block text-[17px] font-extrabold tabular-nums leading-tight">{shown.value.toLocaleString("fr-FR")}</strong><span className="block text-[13px] text-ciel-200">{shown.detail}</span>
            </span>
          </>}
          <span role="status" className="sr-only">{shown && `${shown.detail} : ${shown.value.toLocaleString("fr-FR")} ${unit}`}</span>
        </div>
        <div aria-hidden="true" className="relative col-start-2 mr-2 mt-2 h-5 text-[13px] text-marine-700">
          {points.map((point, index) => (points.length - 1 - index) % labelStep === 0 && <span key={index} className={`absolute whitespace-nowrap ${((points.length - 1 - index) / labelStep) % 2 ? "hidden sm:block" : ""}`} style={{ left: `${x(index)}%`, transform: `translateX(${points.length === 1 ? "-50%" : index === 0 ? "0" : index === points.length - 1 ? "-100%" : "-50%"})` }}>{point.label}</span>)}
        </div>
      </div>
      <details className="group mt-4">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-[15px] font-semibold text-marine-950 underline decoration-marine-900/30 decoration-2 underline-offset-4">Voir les chiffres</summary>
        <table className="mt-2 w-full max-w-md text-left text-[15px]">
          <thead className="sr-only"><tr><th scope="col">Période</th><th scope="col">{unit}</th></tr></thead>
          <tbody className="divide-y divide-marine-900/10">{points.map((point, index) => <tr key={index}><th scope="row" className="py-2 pr-4 font-normal">{point.detail}</th><td className="py-2 text-right font-bold tabular-nums text-marine-950">{point.value.toLocaleString("fr-FR")}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}
