import "../../(public)/portail.css";
import Link from "next/link";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { toolButtonClass } from "@/components/portal/form-styles";
import { StatusPage } from "@/components/portal/StatusPage";
import { findCertificateByNumber } from "@/modules/requests/repository";

export const dynamic = "force-dynamic";

export default async function VerifyCertificatePage({ params }: { params: Promise<{ number: string }> }) {
  // Next décode déjà le segment d'URL : un second decodeURIComponent planterait sur un « % » isolé.
  const { number } = await params;
  const certificate = await findCertificateByNumber(number);
  const valid = certificate?.status === "VALID";
  return (
    <StatusPage title={!certificate ? "Attestation introuvable" : valid ? "Attestation reconnue" : "Attestation révoquée"} action={<Link href="/" className={toolButtonClass}>Aller au portail</Link>}>
      {certificate && <StatusBadge tone={valid ? "positive" : "danger"}>{valid ? "Valable" : "Plus valable"}</StatusBadge>}
      <p>{!certificate ? "Aucune attestation ne correspond à ce numéro. Vérifiez qu’il est recopié en entier." : valid ? "Le numéro existe dans le registre des attestations du Diocèse de Daloa." : "Le diocèse a annulé cette attestation : elle ne doit plus être acceptée."}</p>
      {certificate && <p className="max-w-full break-all rounded-2xl bg-ciel-200 px-5 py-3 text-[17px] font-bold tabular-nums text-marine-950">{certificate.uniqueNumber}</p>}
    </StatusPage>
  );
}
