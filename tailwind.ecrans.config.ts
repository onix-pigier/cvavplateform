import type { Config } from "tailwindcss";
import base from "./tailwind.config";

/** Styles des maquettes /ecrans, à part : ils pesaient 250 ko sur chaque page. Limités à `.ecrans`, ils ne touchent aucune autre page. */
export default {
  ...base,
  important: ".ecrans",
  content: ["./app/ecrans/**/*.{ts,tsx}", "./components/ecrans/**/*.{ts,tsx}"],
} satisfies Config;
