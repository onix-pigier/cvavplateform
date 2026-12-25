# Corriger ou retirer une migration

Règle n° 1 : **sauvegarde avant toute opération**, et opérations dans l'ordre inverse de l'application.
Règle n° 2 : une migration déjà fusionnée sur `main` ou appliquée sur une autre base ne se modifie **jamais** et ne se supprime pas : on écrit une **nouvelle** migration corrective.

## Sauvegarder et restaurer

```bash
mkdir -p ~/cvav-backups
# Sauvegarde complète (format custom, compressé)
pg_dump -Fc -d "postgresql://USER@localhost:5432/cvav" -f ~/cvav-backups/avant-NOM-$(date +%F-%H%M).dump
# Restauration COMPLÈTE de la base à cet état (écrase tout ce qui a changé depuis)
pg_restore --clean --if-exists --no-owner -d "postgresql://USER@localhost:5432/cvav" ~/cvav-backups/avant-NOM-AAAA-MM-JJ-HHMM.dump
# Vérifier
npx prisma migrate status
```

La restauration est la voie la plus sûre si rien d'important n'a été saisi depuis la sauvegarde.

## Quel cas ?

| Situation | Que faire |
| --- | --- |
| **A.** Migration seulement dans une PR non fusionnée, jamais appliquée | Corriger `migration.sql` ou supprimer le dossier, dans la PR. Rien à faire en base. |
| **B.** Appliquée sur ta base locale, PR non fusionnée | Sauvegarde → script `down` → effacer sa ligne dans `_prisma_migrations` → corriger ou supprimer le dossier → `npx prisma migrate deploy`. Ou restaurer la sauvegarde prise avant. |
| **C.** Fusionnée sur `main` ou appliquée ailleurs | Ne pas toucher au dossier. Nouvelle migration qui corrige. Retour arrière (cas B) seulement en urgence, base par base. |
| **D.** `migrate deploy` a échoué en cours de route | `npx prisma migrate status` montre la migration en échec. Soit défaire la partie appliquée puis `npx prisma migrate resolve --rolled-back NOM` et relancer `deploy` ; soit terminer à la main puis `npx prisma migrate resolve --applied NOM`. |

`prisma migrate resolve` ne marche **que** sur une migration en échec (cas D). Pour une migration réussie (cas B), on efface sa ligne :

```bash
npx prisma db execute --stdin <<'SQL'
DELETE FROM "_prisma_migrations" WHERE migration_name = 'NOM_DE_LA_MIGRATION';
SQL
```

## Cas B pas à pas

```bash
pg_dump -Fc -d "$DATABASE_URL" -f ~/cvav-backups/avant-retour-$(date +%F-%H%M).dump
npx prisma db execute --file prisma/rollback/NOM.down.sql
npx prisma db execute --stdin <<'SQL'
DELETE FROM "_prisma_migrations" WHERE migration_name = 'NOM';
SQL
# Revenir au code d'avant la migration (branche ou commit), puis :
npx prisma generate
npx prisma migrate status   # NOM doit apparaître « non appliquée »
```

## Scripts de retour arrière disponibles

Chaque migration ajoutée depuis le cadrage V1 livre son script dans `prisma/rollback/`, testé sur PostgreSQL 17 (montée, descente, remontée).

| Migration | Script | Effet du retour arrière |
| --- | --- | --- |
| `20261219120000_server_sessions` (PR #7) | `prisma/rollback/20261219120000_server_sessions.down.sql` | Supprime la table `sessions` : tout le monde se reconnecte. Exige le code d'avant la PR #7. |
| `20261219140000_google_identities` (PR #8) | `prisma/rollback/20261219140000_google_identities.down.sql` | Supprime liaisons Google, invitations et réglages de domaine (exporter d'abord, voir le script). Exige le code d'avant la PR #8. À retirer **avant** celle des sessions. |
| `20261220120000_organisation_management` | `prisma/rollback/20261220120000_organisation_management.down.sql` | Retire à l'administrateur diocésain l'ajout et la correction des doyennés et paroisses, et remet le libellé « Chef de Section ». Les lieux déjà ajoutés restent. |
| `20261220130000_parish_sections` | `prisma/rollback/20261220130000_parish_sections.down.sql` | Retire les sections créées d'office pour les paroisses qui n'en avaient pas, sauf celles déjà utilisées. |
| `20261220140000_section_leads` | `prisma/rollback/20261220140000_section_leads.down.sql` | Rend à chaque responsable son équipe d'origine (table `_section_leads_backup`, conservée). Ceux nommés depuis au niveau section sont à renommer. Exige le code d'avant. |
| `20261220150000_member_registration` | `prisma/rollback/20261220150000_member_registration.down.sql` | Retire au diocèse et aux doyennés l'inscription directe d'un membre. Les membres déjà inscrits restent. |
| `20261220160000_diocesan_requests` | `prisma/rollback/20261220160000_diocesan_requests.down.sql` | Remet les anciens niveaux de validation et retire les droits ajoutés. La colonne `details` et son contenu restent. |
| `20261220090000_recovery_access` | `prisma/rollback/20261220090000_recovery_access.down.sql` | Révoque les sessions de secours ouvertes, retire le rôle `CHEF_TERRAIN` et la table `recovery_accesses` (codes perdus, à redélivrer). Exige le code d'avant cette PR. À retirer **avant** celle de Google. |
| `20261219150000_fusion_saint_benoit_sinfra` (PR #6) | `prisma/rollback/20261219150000_fusion_saint_benoit_sinfra.down.sql` | Remet chaque valeur sauvegardée par la fusion (table `_fusion_saint_benoit_backup`) et réactive le doublon. Le seed actuel ne recrée pas le doublon : revenir aussi au seed d'avant si besoin. |

`20261225180000_push_subscriptions`, `20261225220000_person_photos` et `20261225230000_public_pages` ne font qu'ajouter des tables : le code d'avant marche sans y toucher. Pour revenir en arrière, on remet le code et on laisse les tables.

Les migrations plus anciennes (octobre 2026) n'ont pas de script : pour elles, restaurer une sauvegarde.

## Avant d'appliquer une migration sur ta base

1. `pg_dump` (ci-dessus).
2. Lire le `migration.sql`.
3. `npx prisma migrate deploy`, puis `npx prisma migrate status`.
4. Garder la sauvegarde au moins jusqu'à la fin du pilote.
