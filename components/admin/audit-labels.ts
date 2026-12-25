/** Le journal enregistre des codes : ici, leur sens en français, groupés pour le filtre. */
const actionGroups: Record<string, Record<string, string>> = {
  "Connexion et accès": {
    LOGIN_SUCCEEDED: "Connexion", LOGOUT: "Déconnexion", SESSION_REVOKED: "Connexion fermée", SESSIONS_REVOKED: "Toutes les connexions fermées",
    INITIAL_PASSWORD_CHANGED: "Premier mot de passe changé", OWN_PASSWORD_CHANGED: "Mot de passe changé par la personne", REGENERATE_TEMPORARY_PASSWORD: "Nouveau mot de passe donné", UPDATE_ACCOUNT_ACCESS_REQUEST: "Demande de mot de passe suivie",
    INVITATION_CREATED: "Invitation Google créée", INVITATION_REVOKED: "Invitation Google annulée", GOOGLE_LINKED_BY_INVITATION: "Compte Google lié par invitation", GOOGLE_LINKED_BY_OWNER: "Compte Google lié par la personne", UPDATE_GOOGLE_SETTINGS: "Réglages de connexion modifiés",
    CREATE_STAFF_ACCOUNT: "Compte de responsable créé", ASSIGN_STAFF_ROLE: "Rôle donné", REMOVE_STAFF_ROLE: "Rôle retiré",
    RECOVERY_ACCESS_ISSUED: "Code de secours délivré", RECOVERY_ACCESS_REVOKED: "Code de secours révoqué", RECOVERY_LOGIN_FAILED: "Échec de connexion avec un code de secours",
  },
  "Pré-inscriptions": {
    SUBMIT: "Pré-inscription envoyée", APPROVE_AND_CREATE_ACCOUNT: "Pré-inscription approuvée, compte créé", REJECT: "Pré-inscription refusée", TRANSFER_APPROVE: "Changement de paroisse validé",
    PROPOSE_PRE_REGISTRATION_MEMBERSHIP: "Section proposée", APPROVE_PRE_REGISTRATION_MEMBERSHIP_PROPOSAL: "Section proposée validée", REJECT_PRE_REGISTRATION_MEMBERSHIP_PROPOSAL: "Section proposée refusée",
    PRE_REGISTRATION_ARBITRATION_LINK_EXISTING: "Doublon confirmé", PRE_REGISTRATION_ARBITRATION_FALSE_POSITIVE: "Doublon écarté", PRE_REGISTRATION_ARBITRATION_REJECT: "Doublon possible, dossier refusé",
  },
  "Membres et fonctions": {
    REGISTER_MEMBER: "Membre inscrit, compte créé", CREATE_PERSON_RECORD: "Membre ajouté", UPDATE_PERSON_CIVIL_IDENTITY: "Identité corrigée", UPDATE_OWN_CONTACT: "Coordonnées modifiées par la personne", UPDATE_PERSON_PHOTO: "Photo ajoutée ou remplacée", DELETE_PERSON_PHOTO: "Photo supprimée", CREATE_PERSON_MEMBERSHIP: "Section attribuée",
    CREATE_MANDATE: "Fonction attribuée", END_MANDATE: "Fonction terminée", RECORD_DIOCESAN_CHAPLAIN_NOMINATION: "Aumônier diocésain nommé", ASSIGN_TEAM_LEADERSHIP: "Responsable désigné", END_TEAM_LEADERSHIP: "Responsabilité terminée",
    PROPOSE_MILITANT_GRADE: "Grade proposé", APPROVE_MILITANT_GRADE: "Grade validé", APPROVE_MILITANT_GRADE_PROPOSAL: "Grade validé", REJECT_MILITANT_GRADE_PROPOSAL: "Grade refusé",
  },
  "Activités et appel": {
    "CREATE:ACTIVITE": "Activité planifiée", "CREATE:PRESENCE": "Présence pointée", "UPDATE:PRESENCE": "Présence corrigée",
    CREATE_ACTIVITY_AUTHORIZATION_REQUEST: "Autorisation d’activité demandée", RESUBMIT_ACTIVITY_AUTHORIZATION: "Autorisation d’activité redemandée", APPROVE_ACTIVITY_AUTHORIZATION: "Activité autorisée",
    REGISTER_ACTIVITY_PARTICIPANT: "Participant inscrit", REREGISTER_ACTIVITY_PARTICIPANT: "Participant réinscrit", CONFIRM_ACTIVITY_PARTICIPANT: "Participant confirmé", WITHDRAW_ACTIVITY_PARTICIPANT: "Participant retiré",
    FREEZE_ACTIVITY_ROSTER: "Liste des participants arrêtée", CLOSE_ACTIVITY_ATTENDANCE: "Appel clôturé",
  },
  "Attestations et cérémonies": {
    CREATE_CERTIFICATE_REQUEST: "Demande envoyée", APPROVE_CERTIFICATE_REQUEST_LEVEL: "Demande validée", REJECT_CERTIFICATE_REQUEST_LEVEL: "Demande refusée", OVERRIDE_APPROVE_CERTIFICATE_REQUEST_LEVEL: "Demande validée à la place de la personne absente",
  },
  "Exports": { EXPORT_DATA: "Fichier exporté" },
  "Messages": { UPDATE_CONTACT_MESSAGE: "Message de contact suivi" },
  "Page publique": { UPDATE_PUBLIC_PAGE: "Page publique modifiée", UPDATE_PUBLIC_PHOTO: "Photo publiée sur le portail", DELETE_PUBLIC_PHOTO: "Photo retirée du portail", SAVE_PUBLIC_LEADER: "Responsable présenté au public", DELETE_PUBLIC_LEADER: "Responsable retiré du portail" },
  "Organisation": { CREATE_DEANERY: "Doyenné ajouté", UPDATE_DEANERY: "Doyenné corrigé", CREATE_PARISH: "Paroisse ajoutée", UPDATE_PARISH: "Paroisse corrigée" },
};

const actionLabels: Record<string, string> = Object.assign({}, ...Object.values(actionGroups));

const verbs: Record<string, string> = { READ: "consulter", CREATE: "ajouter", UPDATE: "modifier", REVOKE: "retirer", VALIDATE: "valider", REJECT: "refuser" };
const resources: Record<string, string> = {
  ACTIVITE: "activités", PERSONNE: "membres", DEMANDE: "demandes", RESPONSABILITE_EQUIPE: "responsables", MANDAT: "fonctions", APPARTENANCE: "sections des membres",
  PRESENCE: "appel", UTILISATEUR: "comptes", AUDIT: "journal", ORGANISATION: "paroisses et doyennés",
};

const entityLabels: Record<string, string> = {
  ACCOUNT: "Compte", ACCOUNT_ACCESS_REQUEST: "Mot de passe oublié", ACTIVITE: "Activité", ACTIVITY: "Activité", ACTIVITY_PARTICIPANT: "Participant", CERTIFICATE_REQUEST: "Demande", CONTACT_MESSAGE: "Message de contact",
  DIOCESE_SETTINGS: "Réglages du diocèse", DEANERY: "Doyenné", PARISH: "Paroisse", GRADE_HISTORY: "Grade", GRADE_PROPOSAL: "Proposition de grade", EXPORT: "Export", MANDATE: "Fonction", MEMBERSHIP: "Section d’un membre", PERSON: "Membre",
  PRE_REGISTRATION: "Pré-inscription", PRESENCE: "Appel", PUBLIC_PAGE: "Page publique", SESSION: "Connexion", TEAM_LEADERSHIP: "Responsable",
};

/** Deux codes peuvent porter le même libellé : le filtre n'en montre qu'un si l'autre le contient. */
export const auditActionGroups = Object.entries(actionGroups).map(([label, actions]) => ({
  label,
  options: Object.entries(actions).filter(([code, text]) => !Object.entries(actions).some(([other, otherText]) => other !== code && text === otherText && code.includes(other))).map(([value, text]) => ({ value, text })),
}));

export const isAuditAction = (code: string) => code in actionLabels;

export function auditActionLabel(code: string, rightsCheck: boolean) {
  const [verb = "", resource = ""] = code.split(":");
  if (rightsCheck) return `Droit vérifié : ${verbs[verb] ?? "agir"} (${resources[resource] ?? "autre"})`;
  return actionLabels[code] ?? "Autre action";
}

export const auditEntityLabel = (type: string) => entityLabels[type] ?? resources[type]?.replace(/^./, (c) => c.toUpperCase()) ?? "Autre";
