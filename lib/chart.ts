type Point = { x: number; y: number };
const round = (value: number) => Math.round(value * 100) / 100;

/** Échelle entière qui part de zéro, avec quatre pas au plus. */
export function valueScale(highest: number): { max: number; ticks: number[] } {
  const raw = Math.max(1, highest) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((factor) => factor * power).find((candidate) => candidate >= raw)!);
  const count = Math.ceil(Math.max(1, highest) / step);
  return { max: count * step, ticks: Array.from({ length: count + 1 }, (_, index) => index * step) };
}

/** Courbe lissée qui passe par chaque point sans jamais dépasser ses voisins (cubique monotone de Fritsch et Carlson). */
export function curvePath(points: Point[]): string {
  const [first] = points;
  if (!first) return "";
  const slopes = points.slice(1).map((point, index) => (point.y - points[index]!.y) / (point.x - points[index]!.x));
  // À un sommet, un creux ou un palier, la tangente est plate ; ailleurs, moyenne harmonique des pentes voisines.
  const tangents = points.map((_, index) => {
    const before = slopes[index - 1], after = slopes[index];
    if (before === undefined) return after ?? 0;
    if (after === undefined) return before;
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  return points.slice(1).reduce((path, point, index) => {
    const from = points[index]!, third = (point.x - from.x) / 3;
    return `${path}C${round(from.x + third)},${round(from.y + tangents[index]! * third)} ${round(point.x - third)},${round(point.y - tangents[index + 1]! * third)} ${round(point.x)},${round(point.y)}`;
  }, `M${round(first.x)},${round(first.y)}`);
}
