"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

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
    className="m-auto w-[calc(100%-2rem)] max-w-md overscroll-contain rounded-card bg-surface-container-lowest p-6 text-on-surface shadow-floating backdrop:bg-primary/50"
  >
    <h2 id={titleId} className="font-headline-sm text-headline-sm text-balance text-primary">{title}</h2>
    <div id={descriptionId} className="mt-3 space-y-2 text-sm leading-6 text-on-surface-variant">{children}</div>
    <form method="dialog" className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button autoFocus type="submit" value="cancel" className="min-h-11 rounded-full border border-outline px-5 text-sm font-semibold text-primary hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">{cancelLabel}</button>
      <button type="submit" value="confirm" className={`min-h-11 rounded-full px-5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${tone === "danger" ? "bg-error text-on-error hover:bg-error/90 focus-visible:outline-error" : "bg-primary text-on-primary hover:bg-primary/90 focus-visible:outline-primary"}`}>{confirmLabel}</button>
    </form>
  </dialog>;
}
