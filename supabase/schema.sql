-- Greenline Studio (Plan Studio) database (Supabase). Staff only.
-- Every saved thing (job index, full job, plant list shards) is one row in `docs`,
-- keyed by collection + id, the same way the app already saves.

create table if not exists public.staff (
  email text primary key,
  name text,
  added_at timestamptz not null default now()
);

create table if not exists public.docs (
  collection text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text default (auth.jwt() ->> 'email'),
  primary key (collection, id)
);

-- Every change keeps the old copy, so a bad save can always be undone by hand.
create table if not exists public.docs_history (
  hist_id bigint generated always as identity primary key,
  collection text not null,
  id text not null,
  data jsonb,
  changed_at timestamptz not null default now(),
  changed_by text,
  action text not null
);

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

create or replace function public.am_i_staff() returns boolean
language sql stable security definer set search_path = public as $$ select public.is_staff(); $$;

create or replace function public.docs_keep_history() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.docs_history (collection, id, data, changed_by, action)
  values (old.collection, old.id, old.data, auth.jwt() ->> 'email', lower(tg_op));
  return coalesce(new, old);
end $$;

drop trigger if exists docs_history_trg on public.docs;
create trigger docs_history_trg before update or delete on public.docs
for each row execute function public.docs_keep_history();

alter table public.staff enable row level security;
alter table public.docs enable row level security;
alter table public.docs_history enable row level security;

drop policy if exists "staff read docs" on public.docs;
create policy "staff read docs" on public.docs for select to authenticated using (public.is_staff());
drop policy if exists "staff add docs" on public.docs;
create policy "staff add docs" on public.docs for insert to authenticated with check (public.is_staff());
drop policy if exists "staff change docs" on public.docs;
create policy "staff change docs" on public.docs for update to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists "staff delete docs" on public.docs;
create policy "staff delete docs" on public.docs for delete to authenticated using (public.is_staff());
-- staff and docs_history have no policies: only the owner (Supabase dashboard) can read or edit them.

revoke all on function public.is_staff() from public, anon;
revoke all on function public.am_i_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.am_i_staff() to authenticated;

-- live updates when someone else saves
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when others then null; end $$;

-- photos and builder's plans
insert into storage.buckets (id, name, public) values ('assets', 'assets', false)
on conflict (id) do nothing;

drop policy if exists "staff read assets" on storage.objects;
create policy "staff read assets" on storage.objects for select to authenticated using (bucket_id = 'assets' and public.is_staff());
drop policy if exists "staff add assets" on storage.objects;
create policy "staff add assets" on storage.objects for insert to authenticated with check (bucket_id = 'assets' and public.is_staff());
drop policy if exists "staff replace assets" on storage.objects;
create policy "staff replace assets" on storage.objects for update to authenticated using (bucket_id = 'assets' and public.is_staff()) with check (bucket_id = 'assets' and public.is_staff());
