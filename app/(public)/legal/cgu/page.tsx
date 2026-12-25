import type { Metadata } from "next";
import Link from "next/link";
import { PublicDocumentLayout, type DocumentSection } from "@/components/portal/PublicDocumentLayout";

export const metadata: Metadata = { title: "Conditions d’utilisation · CV-AV Daloa", robots: { index: false, follow: true } };

const essentials = [
  { title: "Un service du diocèse", text: "Pour informer, inscrire et suivre la vie du mouvement CV-AV." },
  { title: "Un compte par personne", text: "Votre numéro et votre mot de passe ne se partagent pas." },
  { title: "Le respect de chacun", text: "Rien sur une autre personne sans son autorisation." },
];

const sections: DocumentSection[] = [
  { id: "service", title: "Le service", body: <p>La plateforme est un service numérique du Diocèse de Daloa. Elle informe le public et aide les responsables à gérer les inscriptions, les activités et les demandes du mouvement CV-AV.</p> },
  { id: "compte", title: "Votre compte", body: <>
    <p>Chaque compte est personnel. Il est interdit de partager ses identifiants ou de chercher à voir des informations qui ne vous sont pas destinées.</p>
    <p>Si vous pensez que quelqu’un d’autre utilise votre compte, changez votre mot de passe et déconnectez vos autres appareils depuis « Mon compte », puis prévenez votre responsable.</p>
  </> },
  { id: "autres", title: "Informations sur les autres", body: <p>Il est interdit de publier des données ou des photos concernant une autre personne sans autorisation. Voir aussi la <Link href="/legal/confidentialite">politique de confidentialité</Link>.</p> },
  { id: "annuaire", title: "L’annuaire public", body: <p>Il est tenu à jour par les responsables CV-AV. Pour signaler une erreur, écrivez au diocèse depuis le <Link href="/#contact">formulaire de contact</Link>.</p> },
];

export default function CguPage() {
  return <PublicDocumentLayout title="Conditions d’utilisation" intro="Quelques règles simples pour utiliser le portail et votre espace personnel." essentials={essentials} sections={sections} updated="25 décembre 2026" />;
}
