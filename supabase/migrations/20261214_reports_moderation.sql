-- Étape 4 de la mise en conformité (14/12/2026) : signalement des contenus et modération (DSA, art. 16 et 17).
-- Contenus signalables : message du cercle, profil d'un membre (prénom, photo), nom d'un cercle, mot d'une lecture prévue.
-- Les décisions passent par la fonction serveur « moderation » (réservée à l'éditeur, app_metadata.is_admin = true).

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  reporter_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('message', 'profile', 'circle', 'plan')),
  target_id text not null,
  target_user uuid references auth.users(id) on delete set null,
  circle_id uuid references public.circles(id) on delete set null,
  reason text not null check (reason in ('haine', 'sexuel', 'violence', 'vie_privee', 'droit_auteur', 'spam', 'autre')),
  details text check (details is null or char_length(details) <= 1000),
  snapshot jsonb not null, -- le contenu tel qu'il était au moment du signalement
  status text not null default 'open' check (status in ('open', 'removed', 'kept')),
  decision_reason text check (decision_reason is null or char_length(decision_reason) <= 1000),
  handled_at timestamptz
);
create index if not exists reports_open on public.reports (created_at) where status = 'open';
alter table public.reports enable row level security;
drop policy if exists reports_select_own on public.reports;
create policy reports_select_own on public.reports for select to authenticated using (reporter_id = auth.uid());

-- Avis envoyés dans l'appli : à l'auteur d'un contenu retiré (exposé des motifs) et à la personne qui a signalé (suite donnée).
create table if not exists public.moderation_notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  report_id uuid references public.reports(id) on delete set null,
  role text not null check (role in ('author', 'reporter')),
  title text not null,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists notices_unread on public.moderation_notices (user_id) where read_at is null;
alter table public.moderation_notices enable row level security;
drop policy if exists notices_select_own on public.moderation_notices;
create policy notices_select_own on public.moderation_notices for select to authenticated using (user_id = auth.uid());

create or replace function public.mark_notice_read(p_notice uuid)
returns void language sql security definer set search_path = public as $$
  update moderation_notices set read_at = coalesce(read_at, now()) where id = p_notice and user_id = auth.uid();
$$;
revoke all on function public.mark_notice_read(uuid) from public, anon;
grant execute on function public.mark_notice_read(uuid) to authenticated;

/** Signaler un contenu. Vérifie que la personne voit bien ce contenu (membre du même cercle) et qu'il n'est pas le sien,
    garde une copie du contenu, limite à 20 signalements par 24 h, et ne crée pas de doublon tant que le premier est ouvert.
    Erreurs : non_connecte, motif_inconnu, introuvable, pas_le_tien, trop_de_signalements. */
create or replace function public.report_content(p_kind text, p_target text, p_reason text, p_details text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  v_user uuid; v_circle uuid; v_snap jsonb; v_id uuid;
begin
  if me is null then raise exception 'non_connecte'; end if;
  if p_reason not in ('haine', 'sexuel', 'violence', 'vie_privee', 'droit_auteur', 'spam', 'autre') then raise exception 'motif_inconnu'; end if;

  if p_kind = 'message' then
    select m.user_id, m.circle_id, jsonb_build_object('body', m.body, 'created_at', m.created_at, 'circle', c.name)
      into v_user, v_circle, v_snap
      from circle_messages m join circles c on c.id = m.circle_id
      where m.id::text = p_target and is_circle_member(m.circle_id);
  elsif p_kind = 'profile' then
    select p.id, null, jsonb_build_object('display_name', p.display_name, 'avatar_url', p.avatar_url)
      into v_user, v_circle, v_snap
      from profiles p where p.id::text = p_target and shares_circle(p.id);
  elsif p_kind = 'circle' then
    select (select user_id from circle_members where circle_id = c.id and role = 'owner' limit 1), c.id, jsonb_build_object('name', c.name)
      into v_user, v_circle, v_snap
      from circles c where c.id::text = p_target and is_circle_member(c.id);
  elsif p_kind = 'plan' then
    select p.created_by, p.circle_id, jsonb_build_object('note', p.note, 'starts_at', p.starts_at, 'circle', c.name)
      into v_user, v_circle, v_snap
      from circle_plans p join circles c on c.id = p.circle_id
      where p.id::text = p_target and is_circle_member(p.circle_id);
  end if;
  if v_snap is null then raise exception 'introuvable'; end if;
  if v_user = me then raise exception 'pas_le_tien'; end if;

  select id into v_id from reports where reporter_id = me and kind = p_kind and target_id = p_target and status = 'open';
  if v_id is not null then return v_id; end if;
  if (select count(*) from reports where reporter_id = me and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'trop_de_signalements';
  end if;

  insert into reports (reporter_id, kind, target_id, target_user, circle_id, reason, details, snapshot)
  values (me, p_kind, p_target, v_user, v_circle, p_reason, nullif(left(btrim(coalesce(p_details, '')), 1000), ''), v_snap)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.report_content(text, text, text, text) from public, anon;
grant execute on function public.report_content(text, text, text, text) to authenticated;

-- Conservation : signalements traités et avis lus gardés 1 an (appelé par la tâche quotidienne).
create or replace function public.cleanup_moderation()
returns void language sql security definer set search_path = public as $$
  delete from moderation_notices where read_at < now() - interval '1 year';
  delete from reports where status <> 'open' and handled_at < now() - interval '1 year';
$$;
revoke all on function public.cleanup_moderation() from public, anon, authenticated;
grant execute on function public.cleanup_moderation() to service_role;
