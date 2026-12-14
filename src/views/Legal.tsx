/* Pages légales : mentions légales, politique de confidentialité, conditions d'utilisation.
   Lisibles sans être connecté (#mentions, #confidentialite, #cgu), par-dessus l'écran en cours.
   Toute modification de fond des CGU ou de la politique : changer TERMS_VERSION, ce qui redemande l'accord à chacun. */
import { useEffect, useRef, type ReactNode } from 'react'

export const TERMS_VERSION = '2026-12-14'
const UPDATED = '14 décembre 2026'
const CONTACT = 'rharlegand@gmail.com'

export const LEGAL_PAGES = { mentions: 'Mentions légales', confidentialite: 'Politique de confidentialité', cgu: 'Conditions d’utilisation' } as const
export type LegalPage = keyof typeof LEGAL_PAGES
export const legalOf = (hash: string): LegalPage | null => {
  const h = hash.replace(/^#/, '')
  return h in LEGAL_PAGES ? (h as LegalPage) : null
}

/* Où revenir en quittant une page légale : le dernier écran de l'appli vu (jamais une page hors du site,
   même si la page légale a été ouverte directement par un lien). */
let returnTo = legalOf(location.hash) ? '' : location.hash
window.addEventListener('hashchange', () => { if (!legalOf(location.hash)) returnTo = location.hash })

const Mail = () => <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
const Sec = ({ title, children }: { title: string; children: ReactNode }) => <section><h2>{title}</h2>{children}</section>

/** Les trois liens, pour l'écran de connexion, le profil et l'accord aux CGU. */
export function LegalLinks({ newTab = false }: { newTab?: boolean }) {
  const t = newTab ? { target: '_blank', rel: 'noopener' } : {}
  return (
    <nav className="legal-links small" aria-label="Informations légales">
      <a href="#mentions" {...t}>Mentions légales</a>
      <a href="#confidentialite" {...t}>Confidentialité</a>
      <a href="#cgu" {...t}>Conditions d’utilisation</a>
    </nav>
  )
}

function Mentions() {
  return (
    <>
      <Sec title="Éditeur">
        <p>Pagaille est un projet personnel et gratuit, édité par <b>Romain Harlegand</b>, particulier.</p>
        <p>Contact : <Mail />. Directeur de la publication : Romain Harlegand.</p>
        <p className="muted small">Conformément à l’article 6 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l’économie numérique, l’éditeur, personne physique non professionnelle, a communiqué ses coordonnées complètes à ses hébergeurs.</p>
      </Sec>
      <Sec title="Hébergement">
        <p><b>Site (fichiers de l’application)</b> : GitHub Pages, service de GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis.</p>
        <p><b>Données et comptes</b> : Supabase, Inc., 65 Chulia Street #38-02/03, OCBC Centre, Singapour 049513. Les données sont stockées dans la région Supabase de Paris (France).</p>
      </Sec>
      <Sec title="Sources et crédits">
        <ul>
          <li>Notices de livres : catalogue général de la Bibliothèque nationale de France (données sous Licence Ouverte), Open Library (Internet Archive) et Google Books.</li>
          <li>Couvertures : Open Library et Google Books, ou photos importées par les utilisateurs pour leur propre exemplaire.</li>
          <li>Polices : Bricolage Grotesque et Literata, sous licence SIL Open Font License.</li>
        </ul>
        <p>Les titres, couvertures et textes de présentation des livres restent la propriété de leurs auteurs et éditeurs. Le reste du site (textes, dessins, code) est la propriété de l’éditeur.</p>
      </Sec>
      <Sec title="Signaler un contenu">
        <p>Dans l’appli, utilisez le bouton « Signaler » à côté du contenu. Sinon (ou sans compte), écrivez à <Mail /> en indiquant où se trouve le contenu, pourquoi il vous semble illicite, et vos coordonnées. Point de contact unique, y compris pour les autorités : <Mail /> (français ou anglais). Voir aussi l’article « Signalement et modération » des <a href="#cgu">conditions d’utilisation</a>.</p>
      </Sec>
    </>
  )
}

function Confidentialite() {
  return (
    <>
      <p>Cette page explique quelles données Pagaille utilise, pourquoi, avec qui elles sont partagées et comment exercer vos droits. Le responsable du traitement est Romain Harlegand (<Mail />).</p>

      <Sec title="Les données utilisées">
        <ul>
          <li><b>Compte</b> : adresse e-mail (pour vous envoyer le code de connexion), prénom affiché, photo de profil et couleur d’avatar si vous en choisissez.</li>
          <li><b>Lecture</b> : vos livres, leur statut, votre page, vos notes et avis, vos étagères, vos sessions de lecture (date, durée, pages), vos notes personnelles, vos goûts et objectifs.</li>
          <li><b>Jeu</b> : signets gagnés et dépensés, objets et ambiances achetés, missions et séries.</li>
          <li><b>Cercles</b> : cercles rejoints, place choisie dans la pièce, messages envoyés, lectures prévues, « bravos » donnés.</li>
          <li><b>Signalements</b> : si vous signalez un contenu, le motif, vos précisions et une copie du contenu signalé ; si votre contenu est signalé, les mêmes éléments et la décision prise.</li>
          <li><b>Présence</b> : pendant que le chrono de lecture tourne, les membres de vos cercles voient que vous lisez en ce moment. Cette information n’est pas conservée.</li>
          <li><b>Données techniques</b> : adresse IP et informations de connexion, conservées quelques jours dans les journaux techniques des hébergeurs pour la sécurité et le bon fonctionnement.</li>
        </ul>
        <p>Pagaille ne vous demande aucune donnée sensible et n’affiche aucune publicité. Vos données ne sont ni vendues ni utilisées pour du profilage.</p>
      </Sec>

      <Sec title="Pourquoi, et sur quelle base">
        <ul>
          <li>Fournir le service (compte, bibliothèque, missions, cercles, discussion) : exécution des <a href="#cgu">conditions d’utilisation</a> que vous acceptez.</li>
          <li>Mesurer la fréquentation du site de façon agrégée et assurer sa sécurité : intérêt légitime de l’éditeur.</li>
          <li>Répondre à une demande d’une autorité ou traiter un signalement : obligation légale.</li>
        </ul>
      </Sec>

      <Sec title="Qui voit quoi">
        <ul>
          <li><b>Les membres de vos cercles</b> voient votre prénom, votre avatar, vos messages, votre place dans la pièce, le fait que vous lisez en ce moment, vos pages lues dans le défi du cercle et les événements de lecture (livre commencé, terminé…). Ils ne voient votre bibliothèque que si vous l’avez rendue visible (ce n’est pas le cas par défaut), et seulement les étagères cochées.</li>
          <li><b>Personne d’autre</b> ne voit vos notes personnelles et le détail de vos sessions.</li>
          <li>Votre photo de profil et les couvertures que vous importez sont stockées à une adresse non devinable, mais accessible à quiconque la connaît.</li>
        </ul>
      </Sec>

      <Sec title="Prestataires (sous-traitants)">
        <ul>
          <li><b>Supabase</b> : base de données, comptes, envoi des e-mails de connexion, stockage des images, fonctions serveur. Données hébergées à Paris (France).</li>
          <li><b>GitHub Pages</b> (GitHub, Inc., États-Unis) : hébergement des fichiers du site ; reçoit l’adresse IP des visiteurs.</li>
          <li><b>Cloudflare Web Analytics</b> (Cloudflare, Inc., États-Unis) : statistiques de visite agrégées (pages vues, pays, type d’appareil), sans cookie et sans suivi d’un site à l’autre ; reçoit l’adresse IP des visiteurs.</li>
        </ul>
        <p>Pour la recherche de livres et les couvertures, c’est le serveur de Pagaille qui interroge la BnF, Open Library et Google Books : ces services reçoivent les mots cherchés ou l’ISBN, jamais votre adresse IP ni votre identité.</p>
        <p>Certains prestataires sont établis aux États-Unis ou y ont accès aux données. Ces transferts sont encadrés par les garanties prévues par le RGPD (décision d’adéquation « Data Privacy Framework » ou clauses contractuelles types de la Commission européenne).</p>
      </Sec>

      <Sec title="Durée de conservation">
        <ul>
          <li>Vos données de compte et de lecture : tant que votre compte existe. Un compte sans connexion pendant <b>2 ans</b> est supprimé, après un e-mail d’avertissement envoyé un mois avant.</li>
          <li>À la suppression du compte, toutes vos données sont effacées, y compris vos photos et vos messages dans les cercles. Les cercles continuent pour leurs autres membres (le plus ancien en prend la charge si besoin) ; un cercle resté vide est supprimé.</li>
          <li>Signalements et avis de modération : 1 an après la décision.</li>
          <li>Journaux techniques : quelques jours.</li>
          <li>Les résultats de recherche de livres sont gardés en cache quelques semaines, sans lien avec votre compte.</li>
        </ul>
      </Sec>

      <Sec title="Stockage sur votre appareil">
        <p>Pagaille n’utilise <b>aucun cookie</b>. Elle garde sur votre appareil (stockage local du navigateur) votre session de connexion, vos réglages d’affichage (tri, objets posés, panneaux ouverts), les lectures enregistrées hors ligne en attente d’envoi, et les polices pour un usage hors ligne. Ces éléments sont nécessaires au service que vous demandez et ne servent à aucun suivi.</p>
      </Sec>

      <Sec title="Vos droits">
        <p>Vous pouvez à tout moment accéder à vos données, les corriger, les effacer, en recevoir une copie dans un format lisible (portabilité), vous opposer à un traitement ou en demander la limitation. La plupart des corrections se font directement dans votre profil.</p>
        <p>Dans votre profil, la partie <b>« Tes données »</b> permet de télécharger une copie de toutes vos données (fichier JSON) et de supprimer votre compte, immédiatement et définitivement.</p>
        <p>Pour toute autre demande, écrivez à <Mail /> depuis l’adresse de votre compte. Une réponse vous est apportée dans un délai d’un mois.</p>
        <p>Si vous estimez que vos droits ne sont pas respectés, vous pouvez adresser une réclamation à la CNIL (<a href="https://www.cnil.fr/fr/plaintes" target="_blank" rel="noopener">cnil.fr/fr/plaintes</a>).</p>
      </Sec>

      <Sec title="Âge minimum">
        <p>Pagaille est réservée aux personnes de <b>15 ans et plus</b>.</p>
      </Sec>

      <Sec title="Sécurité">
        <p>Les accès à la base sont protégés par des règles qui limitent chaque compte à ses propres données et à celles que ses cercles peuvent voir. La connexion se fait sans mot de passe, par un code à usage unique envoyé par e-mail. En cas de violation de données présentant un risque, la CNIL et les personnes concernées sont prévenues dans les délais prévus par le RGPD.</p>
      </Sec>
    </>
  )
}

function Cgu() {
  return (
    <>
      <p>Ces conditions encadrent l’utilisation de Pagaille. En créant un compte, vous les acceptez.</p>

      <Sec title="1. Le service">
        <p>Pagaille est une bibliothèque personnelle gamifiée pour se motiver à lire, avec des cercles d’amis sur invitation. C’est un projet personnel, <b>gratuit</b>, édité par Romain Harlegand (voir les <a href="#mentions">mentions légales</a>).</p>
      </Sec>

      <Sec title="2. Accès et compte">
        <ul>
          <li>Il faut avoir <b>15 ans ou plus</b>.</li>
          <li>Un compte correspond à une personne et à une adresse e-mail. La connexion se fait par un code envoyé à cette adresse : gardez l’accès à votre messagerie pour vous.</li>
          <li>Le prénom affiché ne doit pas usurper l’identité de quelqu’un d’autre.</li>
        </ul>
      </Sec>

      <Sec title="3. Cercles et discussion">
        <p>Un cercle se rejoint avec un code d’invitation. Ce que vous y publiez (messages, notes de lecture prévue, nom du cercle) est visible par ses membres. Restez respectueux : sont interdits notamment les contenus haineux, harcelants, violents, à caractère sexuel, illicites, ou qui portent atteinte aux droits d’autrui (vie privée, droit d’auteur), ainsi que le spam.</p>
      </Sec>

      <Sec title="4. Vos contenus">
        <p>Vous restez propriétaire de ce que vous publiez (messages, avis, notes, photos). Vous autorisez seulement Pagaille à le stocker et à l’afficher aux personnes prévues par le service, le temps de son utilisation. Pour une photo importée (couverture, photo de profil), vous garantissez en avoir le droit.</p>
      </Sec>

      <Sec title="5. Signalement et modération">
        <p>Un message, un profil (prénom, photo), un nom de cercle ou le mot d’une lecture prévue peut être signalé avec le bouton <b>« Signaler »</b> placé à côté, en indiquant le motif. Tout autre contenu, ou une demande venant d’une personne sans compte, peut être signalé à <Mail />, en précisant où il se trouve, pourquoi il pose problème, et vos coordonnées. Chaque signalement reçoit un accusé de réception.</p>
        <p>Les signalements sont examinés par l’éditeur, une personne, sans décision automatisée. La personne signalée ne sait pas qui l’a signalée. L’éditeur peut retirer un contenu contraire à ces conditions ou à la loi (un message est supprimé ; un prénom, une photo ou un nom de cercle est remplacé), et suspendre un compte en cas de manquement grave ou répété.</p>
        <p>La personne concernée reçoit un avis motivé : le contenu en cause, la décision, le motif, la règle appliquée et la façon de la contester (en écrivant à <Mail />). La personne qui a signalé est informée de la suite donnée. Un compte suspendu reçoit cet avis par e-mail.</p>
      </Sec>

      <Sec title="6. Signets et boutique">
        <p>Les signets se gagnent en lisant et se dépensent dans la boutique de l’appli. Ils <b>n’ont aucune valeur monétaire</b> : ils ne s’achètent pas, ne se vendent pas, ne s’échangent pas et ne se remboursent pas. En cas de triche ou d’erreur, un solde peut être corrigé. Les objets et ambiances achetés n’existent que dans Pagaille.</p>
      </Sec>

      <Sec title="7. Disponibilité et responsabilité">
        <p>Pagaille est fournie telle quelle, sans garantie de disponibilité permanente ni d’absence d’erreur, et peut évoluer ou s’arrêter. En cas d’arrêt, vous serez prévenu à l’avance et pourrez récupérer vos données. Les informations sur les livres (résumés, nombre de pages, couvertures) viennent de sources extérieures et peuvent être inexactes.</p>
      </Sec>

      <Sec title="8. Fin d’utilisation">
        <p>Vous pouvez arrêter quand vous voulez et supprimer votre compte depuis votre profil (« Tes données »). Voir aussi la <a href="#confidentialite">politique de confidentialité</a>.</p>
      </Sec>

      <Sec title="9. Modification des conditions">
        <p>Ces conditions peuvent évoluer. En cas de changement important, l’appli vous demandera de les accepter à nouveau.</p>
      </Sec>

      <Sec title="10. Droit applicable">
        <p>Ces conditions sont soumises au droit français. En cas de difficulté, écrivez d’abord à <Mail /> pour chercher une solution amiable.</p>
      </Sec>
    </>
  )
}

/** Page légale en plein écran, par-dessus l'appli (qui reste en place dessous). */
export function LegalView({ page }: { page: LegalPage }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.scrollTo(0, 0); ref.current?.focus() }, [page])
  const back = () => { location.hash = returnTo }
  return (
    <div className="legal" ref={ref} tabIndex={-1} role="document" aria-label={LEGAL_PAGES[page]}>
      <article>
        <button type="button" className="btn ghost sm" onClick={back}>← Retour</button>
        <h1>{LEGAL_PAGES[page]}</h1>
        <p className="muted small">Dernière mise à jour : {UPDATED}</p>
        {page === 'mentions' && <Mentions />}
        {page === 'confidentialite' && <Confidentialite />}
        {page === 'cgu' && <Cgu />}
        <hr className="rule" />
        <LegalLinks />
      </article>
    </div>
  )
}
