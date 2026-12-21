-- ============================================================================
-- Three.js Minecraft 1.21.1 — Supabase Moderasyon & Çok Oyunculu Şeması (v27.0)
-- ============================================================================

-- 1) Oda Yasakları (Kalıcı Ban Sebebi & Yetkili Kaydı)
CREATE TABLE IF NOT EXISTS public.mp_room_bans (
  room_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT 'Bir yetkili tarafından sunucudan yasaklandın.',
  banned_by TEXT NOT NULL DEFAULT 'Sunucu',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, player_id)
);

-- 2) Oda Rolleri (Host / OP / Mod)
CREATE TABLE IF NOT EXISTS public.mp_room_roles (
  room_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('host', 'op', 'mod', 'member')),
  granted_by TEXT NOT NULL DEFAULT 'Host',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, player_id)
);

-- 3) Oda Susturmaları (Mute)
CREATE TABLE IF NOT EXISTS public.mp_room_mutes (
  room_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  muted_by TEXT NOT NULL DEFAULT 'Host',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, player_id)
);

-- 4) Uyumluluk Görünümü (server_bans)
CREATE OR REPLACE VIEW public.server_bans AS
SELECT room_id, player_id, player_name, reason, banned_by, created_at
FROM public.mp_room_bans;

-- 5) RLS & Politikalar (Anon/Auth istemciler oda bazlı okuyup güncelleyebilir)
ALTER TABLE public.mp_room_bans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_room_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_room_mutes ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'mp_room_bans' AND policyname = 'mp_room_bans_all') THEN
    CREATE POLICY mp_room_bans_all ON public.mp_room_bans FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'mp_room_roles' AND policyname = 'mp_room_roles_all') THEN
    CREATE POLICY mp_room_roles_all ON public.mp_room_roles FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'mp_room_mutes' AND policyname = 'mp_room_mutes_all') THEN
    CREATE POLICY mp_room_mutes_all ON public.mp_room_mutes FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_mp_room_bans_room ON public.mp_room_bans (room_id);
CREATE INDEX IF NOT EXISTS idx_mp_room_roles_room ON public.mp_room_roles (room_id);
CREATE INDEX IF NOT EXISTS idx_mp_room_mutes_room ON public.mp_room_mutes (room_id);
