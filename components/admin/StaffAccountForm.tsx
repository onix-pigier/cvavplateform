"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { createStaffAccountAction, type StaffAccountState } from "@/app/admin/acces/actions";
import { AccountCreated } from "@/components/admin/AccountCreated";
import { Notice, Panel, ScopeInputs } from "@/components/admin/AdminUi";
import { FormField, IdentityFields } from "@/components/admin/FormField";
import { keepValues } from "@/components/admin/submit";
import { secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";
import { adminHref } from "@/lib/admin/nav";

type RoleOption = { code: string; label: string; places: { id: string; label: string }[] };
const idle: StaffAccountState = { status: "idle" };

/** Sans `person`, la personne est nouvelle et son identité est demandée ici. */
export function StaffAccountForm({ assignment, person, roles }: { assignment: { roleCode: string; scopeId: string | null }; person?: { id: string }; roles: RoleOption[] }) {
  const [state, action, pending] = useActionState(createStaffAccountAction, idle);
  const [roleCode, setRoleCode] = useState(roles.length === 1 ? roles[0]!.code : "");
  const { created, fieldErrors: errors } = state;
  const listHref = adminHref(assignment, "/admin/acces");
  if (created) return <AccountCreated title={created.temporaryPassword ? "Compte créé" : "Rôle donné"} intro={state.message ?? `${created.name} a maintenant ce rôle.`} name={created.name} username={created.username} temporaryPassword={created.temporaryPassword} invitationUrl={created.invitationUrl}>
    <Link href={listHref} className={toolButtonClass}>Voir les comptes</Link>
    {/* Lien ordinaire : recharger la page vide le formulaire et efface les secrets. */}
    <a href={adminHref(assignment, "/admin/acces/nouveau")} className={secondaryButtonClass}>Créer un autre compte</a>
  </AccountCreated>;

  // Avant le choix du rôle, et sans JavaScript, tous les lieux sont proposés, rangés par rôle.
  const shown = roleCode ? roles.filter((role) => role.code === roleCode) : roles;
  const places = shown.flatMap((role) => role.places);
  return <form action={action} onSubmit={keepValues(action)}>
    <ScopeInputs assignment={assignment} />
    {person && <input type="hidden" name="personId" value={person.id} />}
    <div className="grid gap-6">
      {!person && <Panel id="identite" title="Personne nouvelle" shape="b"><IdentityFields errors={errors} /></Panel>}
      <Panel id="role" title="Rôle et connexion" shape="c">
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField name="targetRole" label="Rôle" errors={errors}>{(props) => <select {...props} required value={roleCode} onChange={(event) => setRoleCode(event.target.value)}><option value="" disabled>Choisir un rôle</option>{roles.map((role) => <option key={role.code} value={role.code}>{role.label}</option>)}</select>}</FormField>
          <FormField name="targetScopeId" label="Lieu" errors={errors}>{(props) => <select key={roleCode} {...props} required defaultValue={places.length === 1 ? places[0]!.id : ""}><option value="" disabled>Choisir un lieu</option>{shown.map((role) => <optgroup key={role.code} label={role.label}>{role.places.map((place) => <option key={place.id} value={place.id}>{place.label}</option>)}</optgroup>)}</select>}</FormField>
          <FormField name="googleEmail" label="Adresse Google" optional errors={errors} className="sm:col-span-2" hint="Avec cette adresse, un lien de connexion est créé tout de suite, à transmettre à la personne.">{(props) => <input {...props} type="email" inputMode="email" maxLength={160} autoComplete="off" placeholder="prenom.nom@gmail.com" />}</FormField>
        </div>
        {state.status === "error" && <Notice tone="error" className="mt-5">{state.message ?? "Vérifiez les champs signalés."}{state.reauth && <> <Link href="/login?next=/admin/acces" className="font-semibold underline">Se reconnecter</Link></>}</Notice>}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row"><button disabled={pending} className={toolButtonClass}>{pending ? "Enregistrement…" : person ? "Donner ce rôle" : "Créer le compte"}</button><Link href={listHref} className={secondaryButtonClass}>Annuler</Link></div>
      </Panel>
    </div>
  </form>;
}
