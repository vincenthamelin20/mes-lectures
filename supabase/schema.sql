-- Ex Libris : carnet privé. À coller dans Supabase > SQL Editor, puis « Run ».
-- Peut être relancé sans risque : n'efface aucune donnée.
begin;

create table if not exists public.lectures (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  support text not null default 'Livre' check (support in ('Livre', 'Article')),
  titre text not null default '',
  auteur text not null default '',
  date_fin date,
  note smallint check (note between 0 and 5),
  commentaire text not null default '',
  citations jsonb not null default '[]'::jsonb check (jsonb_typeof(citations) = 'array'),
  modifie timestamptz not null,
  supprime boolean not null default false,
  primary key (user_id, id)
);

alter table public.lectures
  add column if not exists categorie text not null default '' check (categorie in ('','Fiction','Non-fiction')),
  add column if not exists edition text not null default '',
  add column if not exists image text not null default '';
alter table public.lectures drop constraint if exists lectures_support_check;
alter table public.lectures add constraint lectures_support_check check (support in ('Livre','Article','Film'));

create table if not exists public.notes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  lecture_id text not null,
  texte text not null default '',
  page text not null default '',
  date timestamptz not null,
  modifie timestamptz not null,
  supprime boolean not null default false,
  primary key (user_id, id),
  foreign key (user_id, lecture_id) references public.lectures (user_id, id) on delete cascade
);
create index if not exists notes_par_lecture on public.notes (user_id, lecture_id);

-- Chaque compte ne voit et ne modifie que ses propres lignes.
alter table public.lectures enable row level security;
alter table public.notes enable row level security;

drop policy if exists "mes lectures" on public.lectures;
create policy "mes lectures" on public.lectures for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "mes notes" on public.notes;
create policy "mes notes" on public.notes for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Une IA autorisée (jeton portant un « client_id ») peut lire et ajouter, mais pas supprimer.
drop policy if exists "les ia ne suppriment pas" on public.lectures;
create policy "les ia ne suppriment pas" on public.lectures as restrictive for update to authenticated
  using (true) with check ((select auth.jwt()) ->> 'client_id' is null or not supprime);
drop policy if exists "les ia ne modifient pas les notes" on public.notes;
create policy "les ia ne modifient pas les notes" on public.notes as restrictive for update to authenticated
  using ((select auth.jwt()) ->> 'client_id' is null);

-- Sans connexion : aucun accès. Une suppression est un marquage, d'où l'absence de droit « delete ».
revoke all on public.lectures, public.notes from public, anon, authenticated;
grant select, insert, update on public.lectures, public.notes to authenticated;

-- Un appareil en retard ne peut pas écraser une version plus récente.
create or replace function public.garder_plus_recent() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.modifie < old.modifie then return null; end if;
  return new;
end $$;
revoke all on function public.garder_plus_recent() from public, anon, authenticated;

drop trigger if exists plus_recent on public.lectures;
create trigger plus_recent before update on public.lectures for each row execute function public.garder_plus_recent();
drop trigger if exists plus_recent on public.notes;
create trigger plus_recent before update on public.notes for each row execute function public.garder_plus_recent();

commit;
notify pgrst, 'reload schema';
