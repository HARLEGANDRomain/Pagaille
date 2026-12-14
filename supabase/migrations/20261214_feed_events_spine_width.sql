-- 14/12/2026 : épaisseur de tranche réglable + fil « Ce qui s'est passé » refait en vrai fil d'événements.
-- Additif : rien n'est supprimé, `circle_feed` reste (l'étagère de la pièce du cercle s'en sert).

-- 1. Épaisseur de la tranche en px, null = automatique (d'après le nombre de pages).
alter table public.user_books add column if not exists spine_width smallint
  check (spine_width is null or spine_width between 12 and 90);

-- 2. Fil d'événements du cercle.
-- Avant : seuls les livres terminés / abandonnés apparaissaient. Un membre qui ajoute des livres
-- sans en finir un (cas du testeur de Romain) n'apparaissait jamais.
-- Événements : ajout, debut (commencé), fini, abandon, lecture (sessions d'un jour regroupées par livre),
-- serie (palier de série récupéré), missions (mission finale de la semaine).
-- Règles de visibilité : un titre de livre n'est donné que si le membre partage sa bibliothèque
-- ET que le livre est sur une étagère montrée (shelf_visible). Sinon, ajout/début/fin sont omis,
-- et une lecture apparaît sans titre (les pages et minutes sont déjà visibles via les stats de la semaine).
create or replace function public.circle_events(p_circle uuid, p_limit integer default 40)
returns table(
  id text, kind text, user_id uuid, display_name text,
  user_book_id uuid, work_title text, at timestamptz,
  n integer, minutes integer, with_circle boolean,
  cheer_count bigint, cheered_by_me boolean
)
language sql stable security definer set search_path to 'public'
as $$
  with mem as (
    select m.user_id, p.display_name, p.share_library
    from circle_members m join profiles p on p.id = m.user_id
    where m.circle_id = p_circle and public.is_circle_member(p_circle)
  ),
  vis as (
    select ub.*, w.title, mem.display_name
    from user_books ub
    join mem on mem.user_id = ub.user_id and mem.share_library
    join works w on w.id = ub.work_id
    where public.shelf_visible(ub.user_id, ub.status, ub.shelves)
  ),
  ev as (
    select 'a:' || v.id, 'ajout', v.user_id, v.display_name, v.id, v.title, v.added_at, null::int, null::int, false
      from vis v
    union all
    select 'd:' || v.id, 'debut', v.user_id, v.display_name, v.id, v.title, v.started_at, null, null, false
      from vis v where v.started_at is not null and v.started_at > v.added_at + interval '1 minute'
    union all
    select 'c:' || v.id, v.status, v.user_id, v.display_name, v.id, v.title, v.closed_at, null, null, false
      from vis v where v.closed_at is not null and v.status in ('fini', 'abandon')
    union all
    select 'l:' || s.user_id || ':' || coalesce(s.user_book_id::text, '-') || ':' || s.day,
           'lecture', s.user_id, mem.display_name,
           case when v.id is not null then s.user_book_id end, v.title,
           max(s.created_at), sum(s.pages_read)::int, sum(s.minutes)::int, bool_or(s.circle_id is not null)
      from reading_sessions s
      join mem on mem.user_id = s.user_id
      left join vis v on v.id = s.user_book_id
      group by s.user_id, mem.display_name, s.user_book_id, s.day, v.id, v.title
    union all
    select 's:' || l.id, 'serie', l.user_id, mem.display_name, null, null, l.created_at,
           nullif(split_part(l.key, ':', 3), '')::int, null, false
      from signet_ledger l join mem on mem.user_id = l.user_id
      where l.key like 'streak:%' and split_part(l.key, ':', 3) ~ '^[0-9]+$'
    union all
    select 'm:' || l.id, 'missions', l.user_id, mem.display_name, null, null, l.created_at, null, null, false
      from signet_ledger l join mem on mem.user_id = l.user_id
      where l.key like 'mission:%:final'
  )
  select e.*,
    case when e.user_book_id is null then 0 else (select count(*) from cheers c where c.user_book_id = e.user_book_id) end,
    case when e.user_book_id is null then false else exists (select 1 from cheers c where c.user_book_id = e.user_book_id and c.user_id = auth.uid()) end
  from ev e(id, kind, user_id, display_name, user_book_id, work_title, at, n, minutes, with_circle)
  where e.at is not null
  order by e.at desc
  limit least(coalesce(p_limit, 40), 100);
$$;

revoke all on function public.circle_events(uuid, integer) from public, anon;
grant execute on function public.circle_events(uuid, integer) to authenticated;

notify pgrst, 'reload schema';
