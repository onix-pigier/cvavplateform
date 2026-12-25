import type { AdminFrameData } from "@/components/dashboard/AdminFrame";

/**
 * Dernier cadre du panel affiché, repris par l'écran d'attente (app/admin/loading.tsx) :
 * l'en-tête et le menu ne bougent pas d'une page à l'autre. À écrire depuis un `useEffect`
 * seulement : sur le serveur, il passerait d'une personne à l'autre.
 */
let lastFrame: AdminFrameData | null = null;
export const getLastAdminFrame = () => lastFrame;
export const rememberAdminFrame = (frame: AdminFrameData) => { lastFrame = frame; };
/** À la page de connexion : la personne suivante ne doit pas voir le menu de la précédente. */
export const forgetAdminFrame = () => { lastFrame = null; };
