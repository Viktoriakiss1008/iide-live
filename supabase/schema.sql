create table if not exists public.trips (
  id text primary key,
  trip jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.trips enable row level security;

grant select, insert, update, delete on public.trips to anon;

drop policy if exists "Public can manage trips" on public.trips;
create policy "Public can manage trips"
  on public.trips
  for all
  to anon
  using (true)
  with check (true);
