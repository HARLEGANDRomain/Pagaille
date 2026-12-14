# Pagaille

Bibliothèque personnelle gamifiée + cercle d'amis. PWA (React + Vite + TypeScript + Tailwind) branchée sur Supabase.

## Lancer en local
```
npm install
cp .env.example .env   # déjà rempli avec l'URL et la clé publique du projet Supabase
npm run dev            # http://localhost:5173
npm test               # tests de la logique (vitest)
npm run build          # production -> dist/
```

## Connexion (code à 6 chiffres)
L'app utilise un code reçu par e-mail (OTP), pas un lien magique : aucune URL de redirection n'est nécessaire.
Dans Supabase → Authentication → Emails → Templates, les modèles « Magic Link » et « Confirm signup » doivent contenir `{{ .Token }}` (le code), par exemple :
```
<h2>Ton code Pagaille</h2><p>{{ .Token }}</p>
```
L'envoi d'e-mails intégré est limité en nombre : pour un usage régulier, configure un SMTP personnalisé (Authentication → SMTP Settings).

## Hébergement (nécessaire pour installer l'app sur téléphone)
Mettre le contenu de `dist/` sur GitHub Pages, Netlify ou Vercel (le build utilise `base: './'` et un routage par hash). Une fois l'URL connue, renseigne-la dans Authentication → URL Configuration (Site URL).

## Installer sur Android
Ouvrir l'URL dans Chrome → menu ⋮ → « Installer l'application ».

## Recherche de livres (fonction serveur `books`)
La recherche passe par une fonction Supabase (`supabase/functions/books`) qui interroge Google Books **avec la clé du projet** et le catalogue de la BnF, et garde les réponses en cache (table `book_cache`).
Sans clé, Google refuse presque toutes les requêtes (quota anonyme partagé par tout le monde) : la recherche ne s'appuie alors que sur la BnF et Open Library.
La clé se range dans Supabase → Edge Functions → Secrets, sous le nom `GOOGLE_BOOKS_KEY`. Elle n'apparaît jamais dans l'appli.

## Aucun appel direct vers des services tiers depuis le navigateur
Pour que l'adresse IP des lecteurs ne parte pas chez Google ou Internet Archive :
- les polices (Bricolage Grotesque, Literata, licence OFL) sont servies par l'appli (`@fontsource-variable/*`, importées dans `src/main.tsx`) ;
- Open Library passe par la fonction `books` (`{ ol: 'search', q }` et `{ ol: 'editions', work }`) ;
- les couvertures d'Open Library et de Google passent par la fonction `cover` (`src/lib/extimg.ts`).
  Une balise `<img>` n'envoie pas de jeton : cette fonction se déploie **sans vérification JWT**
  (`supabase functions deploy cover --no-verify-jwt`). Elle ne relaie que des images, depuis une liste fermée d'hôtes.

## Données personnelles (RGPD)
- **Profil → « Tes données »** : copie de ses données (JSON) et suppression du compte, via la fonction `account`
  (`supabase/functions/account`, déployée **sans vérification JWT** : elle vérifie elle-même le jeton de session).
- Supprimer un compte efface ses lignes (cascades), ses images (`avatars/<uid>/`, `covers/<uid>/`) et ses messages.
  Ses cercles continuent : le membre le plus ancien devient responsable, un cercle vide est supprimé (déclencheur `circle_member_left`).
- **Comptes inactifs** : tâche pg_cron `pagaille-purge-inactifs` (tous les jours à 03:17 UTC) → `account` `{ action: 'purge' }`.
  Avertissement par e-mail à 23 mois d'inactivité, suppression 30 jours plus tard (au plus tôt 2 ans après la dernière activité).
  **Jamais de suppression sans e-mail envoyé** : tant que `RESEND_API_KEY` et `MAIL_FROM` ne sont pas dans les secrets des
  Edge Functions, personne n'est prévenu, donc personne n'est supprimé. Secret de la tâche : `pagaille_cron_secret` dans Vault.
- Nouveau compte : bibliothèque **privée par défaut** (`profiles.share_library` = false), choix proposé à l'accueil.

## Signalement et modération (DSA)
- Bouton **« Signaler »** sur les messages, le profil d'un membre (dans sa bibliothèque), le nom d'un cercle (si on n'en est pas propriétaire)
  et le mot d'une lecture prévue : RPC `report_content` (vérifie qu'on voit le contenu et qu'il n'est pas le sien, copie du contenu,
  20 signalements / 24 h au plus). Table `reports`.
- **Éditeur** : compte avec `app_metadata.is_admin = true` (posé à la main dans la base, jamais modifiable par l'utilisateur).
  Page `#moderation` + bandeau « N signalements à traiter ». Fonction `moderation` (sans vérification JWT de la passerelle,
  jeton + rôle vérifiés dans la fonction) : retirer / garder avec un motif écrit, suspension possible.
- Chaque décision envoie des avis dans l'appli (`moderation_notices`) : exposé des motifs à l'auteur, suite donnée au signaleur.
  Un compte suspendu ne peut plus ouvrir l'appli : un e-mail pré-rempli s'ouvre pour lui envoyer les motifs.
- Signalements traités et avis lus supprimés après 1 an (tâche quotidienne, `cleanup_moderation()`).

## Garder la base éveillée
L'offre gratuite de Supabase met le projet en pause après 7 jours sans activité. Le workflow `.github/workflows/keepalive.yml` appelle la fonction `ping()` tous les 3 jours.
GitHub suspend les tâches planifiées d'un dépôt sans aucun commit pendant 60 jours : relance-la depuis l'onglet Actions si ça arrive.

## Dossier `dev/`
Scripts de test (mock Supabase, e2e Chrome headless). Non nécessaires à la production. `MOCK=1 npx vite build --outDir dist-mock` construit la version mock ; `dev/e2e.mjs` et `dev/e2e2.mjs` (v2 : grand écran, étagères, recherche, couvertures, boutique, discussion) la testent dans Chrome headless.
