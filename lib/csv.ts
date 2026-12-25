type Cell = string | number | null | undefined;

/** Excel exécute une cellule qui commence par l'un de ces signes : une apostrophe la garde en texte. */
const cell = (value: Cell) => {
  if (typeof value === "number") return String(value);
  const text = (value ?? "").replace(/^(?=\s*[=+\-@\t\r])/, "'");
  return /[";\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** CSV pour Excel en français : point-virgule, fins de ligne Windows, marque UTF-8 pour les accents. */
export const toCsv = (rows: Cell[][]) => `\uFEFF${rows.map((row) => row.map(cell).join(";")).join("\r\n")}\r\n`;
