# Équipe d'agents CV-AV

Les définitions sont dans `.claude/agents/`. Tous travaillent à partir de `docs/CADRAGE_V1.md` (périmètre, décisions, lot en cours). Les commandes destructrices (reset, clean, push forcé, `migrate reset`, `db push`, seed) et la lecture des `.env` sont bloquées pour tous dans `.claude/settings.json`. Chaque agent a un périmètre strict, une condition d'arrêt et termine par une section **Relais** qui nomme l'agent suivant. Les agents ne se parlent pas directement : la session principale lit les relais et transmet.

| Agent | Rôle | Écrit du code ? |
|---|---|---|
| `architecte-produit` | Règles métier, périmètre V1, découpage et attribution des tâches | Non (courtes décisions dans `docs/`) |
| `designer-frontend` | Interface, animations, responsive 360 px, accessibilité | Oui : `app/` (pages), `components/` |
| `dev-fullstack` | Services, routes API, server actions, branchement des écrans | Oui : `modules/`, `app/api/`, `lib/` |
| `data-prisma` | Schéma, migrations, index, requêtes, seed | Oui : `prisma/`, `repository.ts` |
| `qa-testeur` | Parcours Playwright, tests d'intégration et fonctionnels | Oui : `tests/` uniquement |
| `relecteur-code` | Correction, sobriété, clarté, conventions | Non (lecture seule) |
| `securite` | Accès, sessions, entrées, données personnelles, secrets | Non (lecture seule) |

## Circuit habituel

1. **architecte-produit** découpe le chantier, seulement s'il touche plusieurs couches ou si une règle est floue.
2. **data-prisma**, si le modèle change.
3. **dev-fullstack** et **designer-frontend**, qui s'échangent le contrat entre données et écran.
4. **qa-testeur**, qui joue le parcours en navigateur sur `app_test`.
5. **relecteur-code**, puis **securite** si l'auth, les rôles, les périmètres ou des données personnelles sont touchés.
6. Les corrections reviennent à l'agent concerné, en une boucle au maximum, puis le commit est fait par l'utilisateur.

Pour une petite tâche, on saute les étapes inutiles : une correction de libellé ne demande ni l'architecte ni la sécurité.
