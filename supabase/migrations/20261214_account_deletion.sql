-- Étape 3 de la mise en conformité (14/12/2026) : supprimer son compte, comptes inactifs.
-- Additive sauf les deux clés étrangères modifiées (cascade → mise à NULL) et le nettoyage des cercles vides.

-- 1. Supprimer un compte ne doit jamais emporter le cercle (ni la lecture commune) des autres.
--    Avant : circles.created_by et buddy_reads.created_by en ON DELETE CASCADE → tout le cercle disparaissait.
alter table public.circles alter column created_by drop not null;
alter table public.circles drop constraint if exists circles_created_by_fkey;
alter table public.circles add constraint circles_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;

alter table public.buddy_reads alter column created_by drop not null;
alter table public.buddy_reads drop constraint if exists buddy_reads_created_by_fkey;
alter table public.buddy_reads add constraint buddy_reads_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;

-- 2. Quand un membre part (il quitte le cercle ou son compte est supprimé) :
--    cercle vide → supprimé ; plus de propriétaire → le membre le plus ancien le devient.
create or replace function public.circle_after_member_left()
returns trigger language plpgsql security definer set search_path = public as $$
declare heir uuid;
begin
  if not exists (select 1 from circles where id = old.circle_id) then return null; end if; -- cercle en cours de suppression
  if not exists (select 1 from circle_members where circle_id = old.circle_id) then
    delete from circles where id = old.circle_id;
  elsif not exists (select 1 from circle_members where circle_id = old.circle_id and role = 'owner') then
    select user_id into heir from circle_members where circle_id = old.circle_id order by joined_at, user_id limit 1;
    update circle_members set role = 'owner' where circle_id = old.circle_id and user_id = heir;
  end if;
  return null;
end $$;
revoke all on function public.circle_after_member_left() from public, anon, authenticated;

drop trigger if exists circle_member_left on public.circle_members;
create trigger circle_member_left after delete on public.circle_members
  for each row execute function public.circle_after_member_left();

-- Cercles déjà vides (laissés par d'anciens départs) : invisibles de tous, on les retire.
delete from public.circles c where not exists (select 1 from public.circle_members m where m.circle_id = c.id);
-- Cercles sans propriétaire : le plus ancien membre le devient.
update public.circle_members m set role = 'owner'
where (m.circle_id, m.user_id) in (
  select distinct on (circle_id) circle_id, user_id from public.circle_members x
  where not exists (select 1 from public.circle_members o where o.circle_id = x.circle_id and o.role = 'owner')
  order by circle_id, joined_at, user_id);

-- 3. Confidentialité par défaut (RGPD, art. 25) : un nouveau compte ne montre pas sa bibliothèque tant qu'il ne l'a pas choisi.
alter table public.profiles alter column share_library set default false;

-- 4. Comptes inactifs : un compte sans activité depuis 2 ans est supprimé, après un e-mail d'avertissement un mois avant.
--    Jamais de suppression sans avertissement envoyé (et enregistré ici) ; toute activité après l'avertissement l'annule.
create table if not exists public.account_inactivity_notices (
  user_id uuid primary key references auth.users(id) on delete cascade,
  warned_at timestamptz not null default now(),
  delete_after timestamptz not null
);
alter table public.account_inactivity_notices enable row level security; -- aucune règle : invisible depuis l'appli

/** Dernière activité connue : création, connexion, session rafraîchie (l'appli garde la session ouverte),
    lecture enregistrée, livre modifié, message envoyé. */
create or replace function public.inactivity_report(p_warn interval default interval '23 months', p_delete interval default interval '2 years')
returns table (user_id uuid, email text, last_active timestamptz, warned_at timestamptz, delete_after timestamptz, action text)
language sql stable security definer set search_path = public, auth as $$
  with act as (
    select u.id, u.email::text as email,
      greatest(
        u.created_at, u.last_sign_in_at,
        (select max(greatest(s.updated_at, s.refreshed_at::timestamptz)) from auth.sessions s where s.user_id = u.id),
        (select max(r.created_at) from public.reading_sessions r where r.user_id = u.id),
        (select max(b.updated_at) from public.user_books b where b.user_id = u.id),
        (select max(m.created_at) from public.circle_messages m where m.user_id = u.id)
      ) as last_active
    from auth.users u
  )
  select a.id, a.email, a.last_active, n.warned_at, n.delete_after,
    case
      when n.warned_at is not null and n.warned_at >= a.last_active and now() >= n.delete_after and a.last_active < now() - p_delete then 'delete'
      when a.last_active < now() - p_warn and (n.warned_at is null or n.warned_at < a.last_active) then 'warn'
    end
  from act a left join public.account_inactivity_notices n on n.user_id = a.id
  where a.last_active < now() - p_warn;
$$;
revoke all on function public.inactivity_report(interval, interval) from public, anon, authenticated;
grant execute on function public.inactivity_report(interval, interval) to service_role;
