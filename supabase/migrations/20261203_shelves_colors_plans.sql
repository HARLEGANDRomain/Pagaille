-- Étagères personnalisées, couleur des tranches, étagères montrées au cercle, lectures communes planifiées (03/12/2026).
-- À appliquer en une fois. Sans elle, l'appli continue de marcher : étagères et couleurs ne s'enregistrent pas.

-- 1. Couleur de tranche et étagères personnalisées d'un exemplaire ----------------------------------------
alter table public.user_books
  add column if not exists spine_color text,
  add column if not exists shelves text[] not null default '{}';

alter table public.user_books drop constraint if exists user_books_spine_color_check;
alter table public.user_books add constraint user_books_spine_color_check
  check (spine_color is null or spine_color ~ '^#[0-9A-Fa-f]{6}$');

alter table public.user_books drop constraint if exists user_books_shelves_check;
alter table public.user_books add constraint user_books_shelves_check
  check (cardinality(shelves) <= 30);

-- 2. Ordre, noms et visibilité des étagères (une liste par personne) --------------------------------------
--    [{ "id": "cours" | "lire" | "fini" | "aside" | "c-…", "name": "SF", "shown": true }, …]
--    null = disposition par défaut : tout est montré.
alter table public.profiles add column if not exists shelf_layout jsonb;

alter table public.profiles drop constraint if exists profiles_shelf_layout_check;
alter table public.profiles add constraint profiles_shelf_layout_check
  check (shelf_layout is null or (jsonb_typeof(shelf_layout) = 'array' and jsonb_array_length(shelf_layout) <= 40 and octet_length(shelf_layout::text) <= 8000));

-- Un livre est visible des amis si au moins une des étagères où il se trouve est montrée.
create or replace function public.shelf_visible(p_owner uuid, p_status text, p_shelves text[])
returns boolean
language sql stable security definer set search_path = public
as $$
  with lay as (select shelf_layout l from profiles where id = p_owner)
  select coalesce((select l from lay) is null, true)
      or exists (
        select 1 from lay, jsonb_array_elements((select l from lay)) e
        where coalesce((e->>'shown')::boolean, true)
          and (e->>'id' = case when p_status in ('pause', 'abandon') then 'aside' else p_status end
               or e->>'id' = any (coalesce(p_shelves, '{}')))
      )
      -- étagère de statut absente de la liste (liste ancienne) : montrée par défaut
      or not exists (
        select 1 from lay, jsonb_array_elements((select l from lay)) e
        where e->>'id' = case when p_status in ('pause', 'abandon') then 'aside' else p_status end
      );
$$;
revoke all on function public.shelf_visible(uuid, text, text[]) from public, anon;
grant execute on function public.shelf_visible(uuid, text, text[]) to authenticated;

drop policy if exists user_books_select on public.user_books;
create policy user_books_select on public.user_books for select
  using (user_id = auth.uid() or (public.can_view_library(user_id) and public.shelf_visible(user_id, status, shelves)));

-- 3. Lectures communes planifiées ---------------------------------------------------------------------------
create table if not exists public.circle_plans (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  starts_at timestamptz not null,
  minutes smallint not null default 30 check (minutes between 5 and 240),
  note text check (note is null or char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists circle_plans_circle_starts on public.circle_plans (circle_id, starts_at);
alter table public.circle_plans enable row level security;

drop policy if exists plans_select on public.circle_plans;
create policy plans_select on public.circle_plans for select using (public.is_circle_member(circle_id));
drop policy if exists plans_insert on public.circle_plans;
create policy plans_insert on public.circle_plans for insert
  with check (created_by = auth.uid() and public.is_circle_member(circle_id) and starts_at > now() - interval '1 hour' and starts_at < now() + interval '1 year');
drop policy if exists plans_delete on public.circle_plans;
create policy plans_delete on public.circle_plans for delete using (created_by = auth.uid() or public.is_circle_owner(circle_id));

create table if not exists public.circle_plan_rsvps (
  plan_id uuid not null references public.circle_plans(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);
alter table public.circle_plan_rsvps enable row level security;

drop policy if exists rsvps_select on public.circle_plan_rsvps;
create policy rsvps_select on public.circle_plan_rsvps for select
  using (exists (select 1 from public.circle_plans p where p.id = plan_id and public.is_circle_member(p.circle_id)));
drop policy if exists rsvps_insert on public.circle_plan_rsvps;
create policy rsvps_insert on public.circle_plan_rsvps for insert
  with check (user_id = auth.uid() and exists (select 1 from public.circle_plans p where p.id = plan_id and public.is_circle_member(p.circle_id)));
drop policy if exists rsvps_delete on public.circle_plan_rsvps;
create policy rsvps_delete on public.circle_plan_rsvps for delete using (user_id = auth.uid());

grant select, insert, delete on public.circle_plans, public.circle_plan_rsvps to authenticated;

notify pgrst, 'reload schema';
