/** Traduit les erreurs de la base en phrases qui disent quoi faire. */
export function explain(e: unknown): string {
  const err = e as { message?: string; code?: string } | null
  const m = err?.message ?? ''
  if (m.includes('code_invalide')) return 'Ce code d’invitation n’existe pas. Vérifie-le avec la personne qui te l’a donné.'
  if (m.includes('cercle_complet')) return 'Ce cercle est complet (12 membres au maximum).'
  if (m.includes('non_connecte')) return 'Ta session a expiré. Reconnecte-toi.'
  if (m.includes('siege_pris')) return 'Quelqu’un vient de s’asseoir là. Choisis une autre place.'
  if (m.includes('pas_membre')) return 'Tu ne fais plus partie de ce cercle.'
  if (m.includes('reserve_au_proprietaire')) return 'Seul le propriétaire du cercle peut faire ça.'
  if (m.includes('pas_le_tien')) return 'C’est ton propre contenu : tu peux le modifier ou le supprimer toi-même.'
  if (m.includes('introuvable')) return 'Ce contenu n’existe plus, ou tu ne fais plus partie de ce cercle.'
  if (m.includes('trop_de_signalements')) return 'Tu as envoyé beaucoup de signalements aujourd’hui. Réessaie demain, ou écris directement à l’éditeur.'
  if (m.includes('motif_inconnu')) return 'Choisis un motif dans la liste.'
  if (m.includes('jour_dans_le_futur')) return 'La date de cette lecture est dans le futur.'
  if (m.includes('edition_incoherente')) return 'Cette édition n’appartient pas à ce livre.'
  if (/mime type/i.test(m)) return 'Ce format d’image n’est pas accepté. Utilise une photo en JPEG, PNG ou WebP.'
  if (/maximum allowed size|Payload too large/i.test(m)) return 'Cette image est trop lourde, même compressée.'
  if (/could not find the function|PGRST202/i.test(m) || err?.code === 'PGRST202')
    return 'Cette fonction n’est pas encore installée sur le serveur : la mise à jour de la base est en attente.'
  // Migration du 03/12 pas encore appliquée : colonne ou table inconnue.
  if (/shelf_layout|spine_color|'shelves'|circle_plan/.test(m) && /column|schema cache|relation|does not exist|PGRST20[45]/i.test(m + (err?.code ?? '')))
    return 'Cette fonction n’est pas encore installée sur le serveur : la mise à jour de la base est en attente.'
  // Article présent dans l'appli mais pas encore dans la liste de prix de la base.
  if (m.includes('Article inconnu')) return 'Cet article n’est pas encore en vente : la mise à jour de la base est en attente.'
  if (m.includes('Pas assez de signets') || m.includes('déjà cet article') || m.includes('pas encore acheté') || m.includes('exemplaires de cet objet') || m.includes('Variante')) return m.replace(/\.$/, '') + '.'
  if (err?.code === '23505') return 'Cet élément existe déjà.'
  if (m.includes('Failed to fetch') || m.includes('NetworkError')) return 'Pas de connexion. Réessaie dès que le réseau revient.'
  if (m.includes('rate limit') || m.includes('over_email_send_rate_limit'))
    return 'Trop d’e-mails envoyés pour l’instant. Attends quelques minutes avant de redemander un code.'
  if (m.includes('Token has expired') || m.includes('invalid')) return 'Ce code est invalide ou périmé. Demande-en un nouveau.'
  return m || 'Une erreur est survenue. Réessaie.'
}
