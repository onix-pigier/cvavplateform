import "./portail.css";

// Feuille de style du portail public. La police Epilogue (variable) est
// chargée une seule fois par le layout racine (`--font-epilogue`).
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return children;
}
