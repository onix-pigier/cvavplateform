"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";

/**
 * Confirmation modale native (<dialog> + showModal) : page inerte, Échap et
 * retour du focus au déclencheur assurés par le navigateur ; focus initial
 * sur l'annulation (action sûre) via autoFocus.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = "Annuler",
  tone = "primary",
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function handleClose() {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // Échap ne pose aucune valeur : seul le bouton de confirmation vaut accord.
    const confirmed = dialog.returnValue === "confirm";
    dialog.returnValue = "";
    if (confirmed) onConfirm();
    else onCancel();
  }

  return <dialog
    ref={dialogRef}
    aria-labelledby={titleId}
    aria-describedby={descriptionId}
    onClose={handleClose}
    className="m-auto w-[calc(100%-2rem)] max-w-md overscroll-contain rounded-[28px_28px_28px_8px] bg-sable-50 p-6 text-marine-900 shadow-floating backdrop:bg-marine-950/60"
  >
    <h2 id={titleId} className="text-balance text-[21px] font-extrabold leading-tight tracking-[-0.02em] text-marine-950">{title}</h2>
    <div id={descriptionId} className="mt-3 space-y-2 text-[15px] leading-6">{children}</div>
    <form method="dialog" className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button autoFocus type="submit" value="cancel" className={secondaryButtonClass}>{cancelLabel}</button>
      <button type="submit" value="confirm" className={tone === "danger" ? `${toolButtonClass} !bg-laterite-700 hover:!bg-laterite-800` : toolButtonClass}>{confirmLabel}</button>
    </form>
  </dialog>;
}
