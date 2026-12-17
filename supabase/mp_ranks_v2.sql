-- ============================================================================
-- Three.js Minecraft 1.21.1 — Rank / Ban / Mute Kalıcılığı v2
-- Supabase SQL Editor'de tek seferde çalıştırılabilir (idempotent).
-- Mevcut dosyaların (supabase_mp_servers.sql, supabase/mp_permissions.sql) ÜZERİNE ekler.
--
-- NOT (güvenlik gerçeği): Bu oyunda Supabase Auth hesabı YOKTUR; istemciler anon
-- anahtarla bağlanır ve kimlik yalnızca oyuncu adıdır. Bu tablolar KALICILIK
-- ÖNBELLEĞİDİR; çalışma zamanı otoritesi Host'un RAM'indeki rol listesidir.
-- Anon anahtarla gerçek bir yetki doğrulaması yapılamaz (RLS bunu çözemez).
-- ============================================================================

-- 1) Kalıcı sunucu anahtarı: roller dünya başına korunur (room_id her açılışta yenilenir)
alter table public.mp_servers add column if not exists server_key text;
create index if not exists idx_mp_servers_key on public.mp_servers (server_key);

-- 2) Susturma (Mute) tablosu (kodda vardı, SQL'de yoktu)
create table if not exists public.mp_room_mutes (
  room_id text not null,
  player_id text not null,
  player_name text not null,
  muted_by text,
  reason text not null default 'Susturuldu.',
  created_at timestamptz not null default now(),
  primary key (room_id, player_id)
);
create index if not exists idx_mp_mutes_room on public.mp_room_mutes (room_id);
create index if not exists idx_mp_mutes_name on public.mp_room_mutes (room_id, lower(player_name));

-- 3) Rol tablosunda host satırı için yedek indeks ve ban/mute tablolarının RLS'i
alter table public.mp_room_roles enable row level security;
alter table public.mp_room_bans enable row level security;
alter table public.mp_room_mutes enable row level security;

drop policy if exists "mp_mutes_select" on public.mp_room_mutes;
create policy "mp_mutes_select" on public.mp_room_mutes for select using (true);

drop policy if exists "mp_mutes_write" on public.mp_room_mutes;
create policy "mp_mutes_write" on public.mp_room_mutes for all using (true) with check (true);

-- 4) mp_room_settings kullanım dışı: allow_cheats tek kaynağı mp_servers.allow_cheats
comment on table public.mp_room_settings is 'KULLANIM DIŞI (v2): allow_cheats kaynağı mp_servers.allow_cheats. Host otoritesi RAM''de.';

-- 5) Doğrulama sorgusu (opsiyonel):
-- select room_id, player_name, role from public.mp_room_roles order by updated_at desc limit 20;
