-- ThreeJS Minecraft — Supabase Çok Oyunculu Sunucu Listesi Tablosu
-- Yeni oluşturduğun "ThreeJS Minecraft" Supabase projesinde SQL Editor'e yapıştırıp çalıştır.

create table if not exists public.mp_servers (
  id uuid primary key default gen_random_uuid(),
  room_id text unique not null,
  server_name text not null,
  host_name text not null,
  world_name text not null,
  world_type text not null default 'normal',
  seed text not null,
  gamemode text not null default 'survival',
  max_players int not null default 10 check (max_players >= 2 and max_players <= 10),
  current_players int not null default 1 check (current_players >= 0 and current_players <= 10),
  last_heartbeat timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_mp_servers_heartbeat on public.mp_servers (last_heartbeat desc);

alter table public.mp_servers enable row level security;

-- Anon istemcilerin sunucu listesini okuyup kendi sunucusunu ekleyip/güncelleyip/kapatabilmesi için
drop policy if exists "mp_servers_select" on public.mp_servers;
create policy "mp_servers_select" on public.mp_servers
  for select using (true);

drop policy if exists "mp_servers_insert" on public.mp_servers;
create policy "mp_servers_insert" on public.mp_servers
  for insert with check (true);

drop policy if exists "mp_servers_update" on public.mp_servers;
create policy "mp_servers_update" on public.mp_servers
  for update using (true) with check (true);

drop policy if exists "mp_servers_delete" on public.mp_servers;
create policy "mp_servers_delete" on public.mp_servers
  for delete using (true);

-- v22 Genişletmesi: Hile izni & Hardcore bayrağı (mevcut tabloyu bozmadan ekler)
alter table public.mp_servers add column if not exists allow_cheats boolean not null default true;
alter table public.mp_servers add column if not exists hardcore boolean not null default false;
