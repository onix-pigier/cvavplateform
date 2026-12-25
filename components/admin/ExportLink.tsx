import { AdminIcon } from "@/components/admin/AdminIcons";
import { secondaryButtonClass } from "@/components/portal/form-styles";

/** Télécharge le tableau affiché, en CSV lisible par Excel. L'export est noté dans le journal. */
export function ExportLink({ href, label = "Exporter" }: { href: string; label?: string }) {
  return <a href={href} download className={secondaryButtonClass}><AdminIcon name="download" />{label}<span className="sr-only"> en fichier CSV</span></a>;
}
