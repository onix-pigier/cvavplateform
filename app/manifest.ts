import type { MetadataRoute } from "next";

/** iPhone et iPad n'acceptent les alertes que pour un site ajouté à l'écran d'accueil, ce qui demande ce fichier. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CV-AV Daloa", short_name: "CV-AV", lang: "fr", start_url: "/", display: "standalone", background_color: "#F5EADB", theme_color: "#F5EADB",
    icons: [{ src: "/assets/public/icone.png", sizes: "180x180", type: "image/png" }],
  };
}
