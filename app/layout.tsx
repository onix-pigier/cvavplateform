import type { Metadata, Viewport } from "next";
import { Epilogue } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { NavigationProgress } from "@/components/NavigationProgress";

// Epilogue en police variable (un seul fichier pour toutes les graisses).
// Espace privé : titres en 600, texte courant en pile système.
// Portail public : titres et texte, graisses 400 à 800 (voir DESIGN.md).
// next/font auto-héberge Epilogue au build : aucune requête vers Google à l’exécution.
// `subsets` ne choisit que le fichier préchargé : « latin » couvre le français (œ compris), les autres se chargent au besoin.
const epilogue = Epilogue({ subsets: ["latin"], display: "swap", variable: "--font-epilogue" });

// La CSP porte un code propre à chaque réponse (proxy.ts) : une page figée au build perdrait ses scripts.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "CVAV Platform — Diocèse de Daloa",
  description:
    "Système d'information diocésain du mouvement Cœurs Vaillants – Âmes Vaillantes, diocèse de Daloa.",
  icons: { icon: "/assets/public/icone.png", apple: "/assets/public/icone.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" data-scroll-behavior="smooth" className={epilogue.variable}>
      <body>
        {/* Sans JavaScript, React ne remplace pas l'écran d'attente : le contenu, déjà envoyé, est montré en CSS. */}
        <noscript><style>{'template[id^="B:"]+*{display:none!important}div[hidden][id^="S:"]{display:block!important}'}</style></noscript>
        <Suspense><NavigationProgress /></Suspense>
        {children}
      </body>
    </html>
  );
}
