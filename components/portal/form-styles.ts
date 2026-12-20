/**
 * Classes partagées des formulaires du portail public (pré-inscription,
 * contact). Champs à 16 px (pas de zoom iOS), 48 px de haut, bord de 2 px ;
 * le focus clavier garde l'anneau orange commun de `.portail`.
 */
export const labelClass = "block text-[15px] font-semibold leading-snug text-marine-950";

export function fieldClass(invalid = false) {
  return [
    "mt-2 block min-h-12 w-full rounded-2xl border-2 bg-sable-50 px-4 py-2.5 text-base leading-6 text-marine-950",
    "placeholder:text-marine-700/75 transition-colors focus:bg-white",
    invalid ? "border-laterite-700" : "border-marine-900/20 hover:border-marine-900/40 focus:border-marine-900",
  ].join(" ");
}

export const errorTextClass = "mt-2 text-[14px] font-medium leading-snug text-laterite-700";

export const checkboxClass = "mt-0.5 h-6 w-6 shrink-0 accent-marine-900";

/** Bouton principal : pastille orange avec flèche, comme sur l'accueil. */
export const primaryButtonClass =
  "inline-flex min-h-[52px] shrink-0 items-center justify-between gap-3 rounded-full bg-marine-900 pl-6 pr-2 font-semibold text-sable-50 transition-colors hover:bg-marine-700 disabled:cursor-wait disabled:bg-marine-700";

/** Variante claire du bouton principal, sur fond marine. */
export const lightButtonClass =
  "inline-flex min-h-[52px] shrink-0 items-center justify-between gap-3 rounded-full bg-sable-50 pl-6 pr-2 font-semibold text-marine-950 transition-colors hover:bg-sable-100";

export const buttonDotClass = "grid h-9 w-9 place-items-center rounded-full bg-foulard-500 text-marine-950";

/** Boutons des écrans de travail (panel d'administration) : 44 px, sans pastille. */
const toolButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-1.5 text-center text-[15px] font-semibold leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-55";
export const toolButtonClass = `${toolButton} bg-marine-900 text-sable-50 hover:bg-marine-700`;
export const secondaryButtonClass = `${toolButton} border-2 border-marine-900/20 bg-sable-50 text-marine-950 hover:border-marine-900/50`;
export const dangerButtonClass = `${toolButton} border-2 border-laterite-700/40 bg-transparent text-laterite-700 hover:border-laterite-700 hover:bg-laterite-700 hover:text-sable-50`;

/** Lien dans un texte ou une ligne : souligné, jamais signalé par la seule couleur. */
export const textLinkClass = "font-semibold text-marine-950 underline decoration-marine-900/30 decoration-2 underline-offset-4 hover:decoration-foulard-500";
