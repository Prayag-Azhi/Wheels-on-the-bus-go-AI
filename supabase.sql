-- Run this whole file once in Supabase: SQL Editor > New query > paste > Run

create table if not exists public.routes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  scheduled_time time not null,
  created_at timestamptz not null default now()
);

create table if not exists public.delay_reports (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.routes(id) on delete cascade,
  delay_minutes integer not null check (delay_minutes between -30 and 90),
  created_at timestamptz not null default now()
);

create index if not exists delay_reports_route_time_idx
  on public.delay_reports (route_id, created_at desc);

-- Row Level Security: the public key can only read, and only add delay reports.
alter table public.routes enable row level security;
alter table public.delay_reports enable row level security;

drop policy if exists "anyone can read routes" on public.routes;
create policy "anyone can read routes"
  on public.routes for select using (true);

drop policy if exists "anyone can read delay reports" on public.delay_reports;
create policy "anyone can read delay reports"
  on public.delay_reports for select using (true);

drop policy if exists "anyone can add a delay report" on public.delay_reports;
create policy "anyone can add a delay report"
  on public.delay_reports for insert
  with check (delay_minutes between -30 and 90);

-- No update or delete policies, so the public key cannot change or remove data.

-- Live updates in the app (optional but recommended)
alter publication supabase_realtime add table public.delay_reports;

-- Your route. Edit the name and time later in Table Editor if needed.
insert into public.routes (name, scheduled_time)
select 'My bus route', '08:00'
where not exists (select 1 from public.routes);
