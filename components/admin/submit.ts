import { startTransition, type FormEvent } from "react";

/**
 * React 19 vide un formulaire après son action, même refusée. Passé en `onSubmit`
 * à côté de `action`, ceci garde la saisie ; sans JavaScript, `action` suffit.
 */
export const keepValues = (action: (data: FormData) => void) => (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
  startTransition(() => action(data));
};
