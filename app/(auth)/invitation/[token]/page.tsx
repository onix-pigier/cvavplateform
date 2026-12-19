import Link from "next/link";
import { findValidInvitation } from "@/lib/google-auth/invitations";
import { AuthFrame, AuthTitle } from "@/components/auth/AuthFrame";

export const dynamic = "force-dynamic";

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Abidjan" });

/** Accueil du lien d'invitation : rappelle l'adresse attendue avant de partir vers Google. */
export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invitation = await findValidInvitation(token);
  return <AuthFrame>
    {invitation ? <>
      <AuthTitle>Bonjour {invitation.firstName}</AuthTitle>
      <p className="mt-4 text-[17px] leading-relaxed text-marine-800">Vous êtes invité à vous connecter à CV-AV avec votre compte Google <strong className="text-marine-950">{invitation.email}</strong>. Choisissez exactement ce compte à l’étape suivante.</p>
      <p className="mt-2 text-[15px] text-marine-700">Invitation valable jusqu’au {dateFormat.format(invitation.expiresAt)}, une seule fois.</p>
      <a href={`/auth/google/start?invitation=${encodeURIComponent(token)}`} className="mt-7 inline-flex min-h-[52px] items-center rounded-full bg-marine-900 px-6 font-semibold text-sable-50 hover:bg-marine-700">Continuer avec Google</a>
    </> : <>
      <AuthTitle>Invitation non valable</AuthTitle>
      <p className="mt-4 text-[17px] leading-relaxed text-marine-800">Ce lien a déjà été utilisé, a expiré ou a été annulé. Demandez une nouvelle invitation à votre responsable.</p>
      <Link href="/login" className="mt-7 inline-flex min-h-12 items-center rounded-full border-2 border-marine-900/20 px-5 font-semibold text-marine-900">Aller à la connexion</Link>
    </>}
  </AuthFrame>;
}
