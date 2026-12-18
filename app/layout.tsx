import type { Metadata, Viewport } from "next";
import { Epilogue } from "next/font/google";
import "./globals.css";

// Epilogue est réservée aux titres. Le texte courant utilise la pile système
// pour rester lisible et éviter de charger une police unique partout.
// next/font auto-héberge Epilogue au build : aucune requête vers Google à l’exécution.
const epilogue = Epilogue({ subsets: ["latin", "latin-ext"], weight: "600", display: "swap", variable: "--font-epilogue" });

export const metadata: Metadata = {
  title: "CVAV Platform — Diocèse de Daloa",
  description:
    "Système d'information diocésain du mouvement Cœurs Vaillants – Âmes Vaillantes, diocèse de Daloa.",
  icons: { icon: "/assets/public/logo.png", apple: "/assets/public/logo.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={epilogue.variable}>
      <body>{children}</body>
    </html>
  );
}
