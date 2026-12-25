import type { Metadata } from "next";
import Link from "next/link";
import { PublicDocumentLayout, type DocumentSection } from "@/components/portal/PublicDocumentLayout";

export const metadata: Metadata = { title: "Confidentialité · CV-AV Daloa", description: "Ce que le portail CV-AV du Diocèse de Daloa enregistre, qui peut le voir et comment le faire corriger." };

const essentials = [
  { title: "Rien n’est vendu", text: "Aucune publicité, aucune mesure d’audience, aucune revente." },
  { title: "Chacun voit sa part", text: "Un responsable ne voit que les membres des lieux qu’il gère." },
  { title: "Les mineurs d’abord", text: "Pas de photo d’un jeune sans l’accord écrit d’un parent ou du responsable légal." },
  { title: "Vous gardez la main", text: "Vous pouvez demander à voir, corriger ou supprimer vos informations." },
];

const sections: DocumentSection[] = [
  { id: "informations", title: "Ce que nous enregistrons", body: <>
    <p>Seulement ce qui sert à la vie du mouvement :</p>
    <ul>
      <li><strong>Pré-inscription :</strong> nom, date de naissance, sexe, coordonnées, paroisse souhaitée et, pour un mineur, les coordonnées du responsable légal.</li>
      <li><strong>Fiche de membre :</strong> paroisse, section, équipe, branche, fonctions, présences aux activités, demandes d’attestation et cotisations.</li>
      <li><strong>Compte :</strong> numéro de membre, mot de passe chiffré que personne ne peut lire, appareils connectés et, si vous l’ajoutez, une photo.</li>
      <li><strong>Message de contact :</strong> votre nom, votre adresse e-mail et votre message.</li>
    </ul>
  </> },
  { id: "acces", title: "Qui peut les voir", body: <>
    <p>Vous, et les responsables chargés de votre section, de votre paroisse, de votre doyenné ou du diocèse. Chacun voit seulement les lieux qui lui sont confiés.</p>
    <p>Les actions importantes, comme la création d’un compte, une correction ou un export, sont notées dans un journal que le diocèse peut consulter.</p>
  </> },
  { id: "public", title: "Ce qui est public", body: <p>L’annuaire montre les doyennés, les paroisses, les sections, les activités publiées et le nom des responsables. Chaque paroisse, chaque doyenné et le diocèse peuvent aussi présenter leur équipe de responsables, avec une photo : seulement des adultes, avec leur accord. Pour être retiré, il suffit de le demander à la paroisse ou au diocèse. Les autres membres, leurs coordonnées et leur âge n’y figurent jamais.</p> },
  { id: "photos", title: "Photos", body: <>
    <p>La photo d’un compte n’est jamais publiée. Elle est visible par la personne et par les responsables qui gèrent sa fiche. Les informations cachées dans le fichier, comme le lieu de prise de vue, sont effacées à l’envoi.</p>
    <p>Avant 18 ans, seule la paroisse peut l’ajouter, après l’accord écrit d’un parent ou du responsable légal. Le membre peut la supprimer lui-même à tout moment.</p>
  </> },
  { id: "services", title: "Services extérieurs", body: <ul>
    <li><strong>Cloudflare Turnstile</strong> protège les formulaires publics contre les robots. Il reçoit des informations techniques de votre navigateur, dont votre adresse IP, jamais le contenu de votre message.</li>
    <li><strong>Google</strong> intervient seulement si vous choisissez de vous connecter avec votre compte Google. Il nous confirme alors votre identité et votre adresse e-mail.</li>
  </ul> },
  { id: "appareil", title: "Sur votre appareil", body: <p>Un cookie garde votre connexion ouverte et disparaît quand vous vous déconnectez. Le site retient aussi votre choix sur le bandeau de confidentialité. Il n’y a rien d’autre.</p> },
  { id: "droits", title: "Vos droits", body: <>
    <p>La loi ivoirienne n° 2013-450 du 19 juin 2013 vous permet de demander à voir vos informations, de les faire corriger et de demander leur suppression. Pour un mineur, un parent ou le responsable légal fait la demande.</p>
    <p>Écrivez au diocèse par le <Link href="/#contact">formulaire de contact</Link>. Si vous avez un compte, vous modifiez vous-même vos coordonnées dans « Mon profil et ma photo ».</p>
  </> },
];

export default function ConfidentialitePage() {
  return <PublicDocumentLayout title="Politique de confidentialité" intro="Le portail suit la vie du mouvement dans les paroisses du diocèse de Daloa. Voici, simplement, ce qu’il sait de vous et ce qu’il en fait." essentials={essentials} sections={sections} updated="25 décembre 2026" />;
}
