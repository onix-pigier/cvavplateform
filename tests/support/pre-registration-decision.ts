// Script navigateur : renseigne la carte d’une pré-inscription, ouvre la
// décision par son libellé puis la confirme dans la boîte de dialogue.
// Les boutons lisent l’état React : on relance l’ouverture jusqu’à ce que la
// boîte apparaisse (le rendu suit les saisies de façon asynchrone).
export function decidePreRegistrationScript(requestId: string, fields: Record<string, string>, openLabel: string, confirmLabel: string) {
  return `(async () => {
    const form = [...document.querySelectorAll('form')].find((item) => item.querySelector('[name="requestId"]')?.value === ${JSON.stringify(requestId)});
    if (!form) throw new Error('Formulaire de décision introuvable : ' + ${JSON.stringify(requestId)});
    for (const [name, value] of Object.entries(${JSON.stringify(fields)})) {
      const field = form.querySelector('[name="' + name + '"]');
      const proto = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(field, value);
      field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    }
    const byText = (root, text) => [...root.querySelectorAll('button')].find((button) => button.textContent.trim() === text);
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const dialog = document.querySelector('dialog[open]');
      if (dialog) {
        const confirm = byText(dialog, ${JSON.stringify(confirmLabel)});
        if (!confirm) throw new Error('Confirmation introuvable : ' + ${JSON.stringify(confirmLabel)});
        confirm.click();
        return true;
      }
      const open = byText(form, ${JSON.stringify(openLabel)});
      if (!open || open.disabled) throw new Error('Décision indisponible : ' + ${JSON.stringify(openLabel)});
      open.click();
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    throw new Error('La boîte de confirmation ne s’est pas ouverte : ' + ${JSON.stringify(openLabel)});
  })()`;
}
