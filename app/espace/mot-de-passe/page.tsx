import { redirect } from "next/navigation";
import { AccountShell } from "@/components/account/AccountShell";
import { PasswordForm } from "@/components/account/PasswordForm";
import { Panel } from "@/components/admin/AdminUi";
import { getSession } from "@/lib/auth";
import { passwordLoginBlocked } from "@/lib/password-login";

export const dynamic = "force-dynamic";

export default async function OwnPasswordPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const blocked = await passwordLoginBlocked(session);
  return (
    <AccountShell session={session} current="/espace/mot-de-passe" title="Mon mot de passe" intro={blocked ? "Vous vous connectez avec Google." : "Après le changement, vos autres appareils devront se reconnecter."}>
      {blocked
        ? <Panel id="google" title="Aucun mot de passe à changer"><p className="max-w-xl text-[15px] leading-6">Votre fonction utilise la connexion avec Google : le portail n’accepte plus de mot de passe pour ce compte. Pour changer celui de Google, passez par les réglages de votre compte Google.</p></Panel>
        : <Panel id="changer" title="Changer mon mot de passe"><PasswordForm username={session.username} /></Panel>}
    </AccountShell>
  );
}
