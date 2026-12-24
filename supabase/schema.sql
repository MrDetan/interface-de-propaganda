-- Esquema SQL para Supabase (PostgreSQL + Storage)
-- Idempotente: puedes ejecutarlo múltiples veces sin errores en el SQL Editor de Supabase.

create table if not exists public.propaganda_pieces (
  id text primary key,
  code text not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.support_tickets (
  id text primary key,
  category text not null,
  description text not null,
  user_name text not null,
  role text not null,
  status text not null default 'enviado',
  created_at timestamptz not null default now()
);

alter table public.propaganda_pieces enable row level security;
alter table public.support_tickets enable row level security;

create table if not exists public.user_sessions (
  username text primary key,
  full_name text not null,
  role text not null,
  is_online boolean not null default true,
  current_screen text not null default 'inicio',
  active_materials text[] not null default '{}',
  last_lat double precision,
  last_lng double precision,
  last_action text,
  updated_at timestamptz not null default now()
);

alter table public.user_sessions enable row level security;

drop policy if exists "Permitir lectura propaganda" on public.propaganda_pieces;
drop policy if exists "Permitir escritura propaganda" on public.propaganda_pieces;
drop policy if exists "Permitir lectura tickets" on public.support_tickets;
drop policy if exists "Permitir escritura tickets" on public.support_tickets;
drop policy if exists "Permitir lectura sesiones" on public.user_sessions;
drop policy if exists "Permitir escritura sesiones" on public.user_sessions;

create policy "Permitir lectura propaganda" on public.propaganda_pieces for select using (true);
create policy "Permitir escritura propaganda" on public.propaganda_pieces for all using (true) with check (true);
create policy "Permitir lectura tickets" on public.support_tickets for select using (true);
create policy "Permitir escritura tickets" on public.support_tickets for all using (true) with check (true);
create policy "Permitir lectura sesiones" on public.user_sessions for select using (true);
create policy "Permitir escritura sesiones" on public.user_sessions for all using (true) with check (true);

insert into storage.buckets (id, name, public)
values ('evidencias', 'evidencias', true)
on conflict (id) do nothing;

drop policy if exists "Lectura publica evidencias" on storage.objects;
drop policy if exists "Subida evidencias" on storage.objects;
drop policy if exists "Actualizacion evidencias" on storage.objects;

create policy "Lectura publica evidencias" on storage.objects for select using (bucket_id = 'evidencias');
create policy "Subida evidencias" on storage.objects for insert with check (bucket_id = 'evidencias');
create policy "Actualizacion evidencias" on storage.objects for update using (bucket_id = 'evidencias');
