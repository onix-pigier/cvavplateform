import "./(public)/portail.css";
import Link from "next/link";
import { secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";
import { StatusPage } from "@/components/portal/StatusPage";

export default function NotFound() {
  return <StatusPage title="Page introuvable" action={<><Link href="/" className={toolButtonClass}>Aller à l’accueil</Link><Link href="/paroisses" className={secondaryButtonClass}>Chercher une paroisse</Link></>}><p>Cette page n’existe pas ou n’est plus disponible.</p></StatusPage>;
}
