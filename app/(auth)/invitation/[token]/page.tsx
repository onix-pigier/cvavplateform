import Link from "next/link";
import { findValidInvitation } from "@/lib/google-auth/invitations";

export const dynamic = "force-dynamic";

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Abidjan" });

/** Accueil du lien d'invitation : rappelle l'adresse attendue avant de partir vers Google. */
export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invitation = await findValidInvitation(token);
  return <main className="flex min-h-screen items-center justify-center bg-sand p-4 text-on-surface">
    <section className="w-full max-w-lg rounded-feature border border-outline-variant bg-surface-container-lowest p-7">
      {invitation ? <>
        <h1 className="font-headline-lg text-headline-lg text-primary">Bonjour {invitation.firstName}</h1>
        <p className="mt-3 leading-7 text-on-surface-variant">Vous êtes invité à vous connecter à CV-AV avec votre compte Google <strong className="text-on-surface">{invitation.email}</strong>. Choisissez exactement ce compte à l’étape suivante.</p>
        <p className="mt-2 text-sm text-on-surface-variant">Invitation valable jusqu’au {dateFormat.format(invitation.expiresAt)}, une seule fois.</p>
        <a href={`/auth/google/start?invitation=${encodeURIComponent(token)}`} className="mt-6 inline-flex min-h-12 items-center rounded-full bg-primary px-6 font-semibold text-on-primary hover:bg-primary/90">Continuer avec Google</a>
      </> : <>
        <h1 className="font-headline-lg text-headline-lg text-primary">Invitation non valable</h1>
        <p className="mt-3 leading-7 text-on-surface-variant">Ce lien a déjà été utilisé, a expiré ou a été annulé. Demandez une nouvelle invitation à votre responsable.</p>
        <Link href="/login" className="mt-6 inline-flex min-h-11 items-center rounded-full border border-outline px-5 font-semibold text-primary">Aller à la connexion</Link>
      </>}
    </section>
  </main>;
}
