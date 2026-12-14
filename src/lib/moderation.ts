/* Signalements (tout le monde), avis de décision (tout le monde), modération (l'éditeur seulement).
   Les règles d'accès sont côté base et fonction serveur ; ce module ne fait qu'appeler. */
import { supabase } from './supabase'

export type ReportKind = 'message' | 'profile' | 'circle' | 'plan'

/** Motifs proposés (mêmes clés que la contrainte de la table `reports`). */
export const REASONS: { key: string; label: string }[] = [
  { key: 'haine', label: 'Haine, harcèlement ou insulte' },
  { key: 'sexuel', label: 'Contenu à caractère sexuel' },
  { key: 'violence', label: 'Violence ou menace' },
  { key: 'vie_privee', label: 'Atteinte à la vie privée (adresse, photo…)' },
  { key: 'droit_auteur', label: 'Atteinte au droit d’auteur' },
  { key: 'spam', label: 'Spam ou arnaque' },
  { key: 'autre', label: 'Autre contenu illicite ou contraire aux règles' },
]
export const reasonLabel = (k: string) => REASONS.find((r) => r.key === k)?.label ?? k

export async function reportContent(kind: ReportKind, target: string, reason: string, details: string): Promise<string> {
  const { data, error } = await supabase.rpc('report_content', { p_kind: kind, p_target: target, p_reason: reason, p_details: details || null })
  if (error) throw error
  return data as string
}

export interface Notice { id: string; role: 'author' | 'reporter'; title: string; body: string; created_at: string }

export async function unreadNotices(): Promise<Notice[]> {
  const { data, error } = await supabase.from('moderation_notices').select('id, role, title, body, created_at').is('read_at', null).order('created_at')
  if (error) throw error
  return (data ?? []) as Notice[]
}

export async function markNoticeRead(id: string) {
  const { error } = await supabase.rpc('mark_notice_read', { p_notice: id })
  if (error) throw error
}

/* ---------- éditeur ---------- */
export interface ModReport {
  id: string; created_at: string; reporter_id: string | null; kind: ReportKind; target_id: string; target_user: string | null
  reason: string; details: string | null; snapshot: Record<string, string | null>; status: 'open' | 'removed' | 'kept'
  decision_reason: string | null; handled_at: string | null; current?: string | null
}
export interface ModList { open: ModReport[]; done: ModReport[]; people: Record<string, { name: string | null; email: string | null; banned: boolean }> }
export interface ModDecision { ok: boolean; closed: number; suspended: boolean; mail: { to: string | null; subject: string; body: string } | null }

async function mod<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('moderation', { body })
  if (error) {
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null)
    throw new Error(detail?.error ?? error.message)
  }
  if (!data) throw new Error('Le serveur n’a pas répondu.')
  return data
}
export const modList = () => mod<ModList>({ action: 'list' })
export const modDecide = (report: string, decision: 'remove' | 'keep', reason: string, suspend: boolean) =>
  mod<ModDecision>({ action: 'decide', report, decision, reason, suspend })
