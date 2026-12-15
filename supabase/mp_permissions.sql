-- ============================================================================
-- Three.js Minecraft 1.21.1 (v24.0) — Çok Oyunculu Yetki, Ban ve Oda Ayarları
-- Supabase SQL Editor'de tek seferde çalıştırılabilir.
-- ============================================================================

-- 1. Oda Rolleri (Host = Kurucu OP, OP, Moderatör, Üye)
CREATE TABLE IF NOT EXISTS public.mp_room_roles (
  room_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('host', 'op', 'mod', 'member')),
  granted_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, player_id)
);

-- 2. Oda Yasaklama (Ban) Listesi
CREATE TABLE IF NOT EXISTS public.mp_room_bans (
  room_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT 'Sunucudan yasaklandın.',
  banned_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, player_id)
);

-- 3. Oda Yetki ve Oyun Ayarları
CREATE TABLE IF NOT EXISTS public.mp_room_settings (
  room_id TEXT PRIMARY KEY,
  host_player_id TEXT NOT NULL,
  allow_cheats BOOLEAN NOT NULL DEFAULT false,
  pvp_enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- İndeksler
CREATE INDEX IF NOT EXISTS idx_mp_roles_room ON public.mp_room_roles (room_id);
CREATE INDEX IF NOT EXISTS idx_mp_roles_name ON public.mp_room_roles (room_id, lower(player_name));
CREATE INDEX IF NOT EXISTS idx_mp_bans_room ON public.mp_room_bans (room_id);
CREATE INDEX IF NOT EXISTS idx_mp_bans_name ON public.mp_room_bans (room_id, lower(player_name));

-- Row Level Security (RLS)
ALTER TABLE public.mp_room_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_room_bans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_room_settings ENABLE ROW LEVEL SECURITY;

-- Mevcut anonim istemci + Host otoritesi mimarisiyle uyumlu RLS politikaları
DROP POLICY IF EXISTS "mp_roles_select" ON public.mp_room_roles;
CREATE POLICY "mp_roles_select" ON public.mp_room_roles
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "mp_roles_write" ON public.mp_room_roles;
CREATE POLICY "mp_roles_write" ON public.mp_room_roles
  FOR ALL USING (true) WITH CHECK (role IN ('host', 'op', 'mod', 'member'));

DROP POLICY IF EXISTS "mp_bans_select" ON public.mp_room_bans;
CREATE POLICY "mp_bans_select" ON public.mp_room_bans
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "mp_bans_write" ON public.mp_room_bans;
CREATE POLICY "mp_bans_write" ON public.mp_room_bans
  FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "mp_settings_select" ON public.mp_room_settings;
CREATE POLICY "mp_settings_select" ON public.mp_room_settings
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "mp_settings_write" ON public.mp_room_settings;
CREATE POLICY "mp_settings_write" ON public.mp_room_settings
  FOR ALL USING (true) WITH CHECK (true);
