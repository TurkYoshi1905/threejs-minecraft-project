-- ============================================================================
-- Three.js Minecraft 1.21.1 — RLS Güvenlik Düzeltmesi (v27.1)
-- Sorun: public.server_bans VIEW'ında security_invoker kapalı -> Supabase
-- Table Editor'de kırmızı UNRESTRICTED uyarısı (view owner yetkisiyle çalışıp
-- alttaki tablonun RLS'ini baypas eder).
-- Bu migration idempotenttir; Supabase SQL Editor'de tek seferde çalıştırılır.
-- ============================================================================

-- 1) Kanonik tablo şemalarını garanti et (iki eski SQL dosyasındaki farkları gider)
CREATE TABLE IF NOT EXISTS public.mp_room_bans (
  room_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT 'Bir yetkili tarafından sunucudan yasaklandın.',
  banned_by TEXT NOT NULL DEFAULT 'Sunucu',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, player_id)
);
ALTER TABLE public.mp_room_bans ALTER COLUMN banned_by SET DEFAULT 'Sunucu';
ALTER TABLE public.mp_room_bans ALTER COLUMN reason SET DEFAULT 'Bir yetkili tarafından sunucudan yasaklandın.';
ALTER TABLE public.mp_room_bans ALTER COLUMN created_at SET DEFAULT now();

CREATE TABLE IF NOT EXISTS public.mp_room_roles (
  room_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('host','op','mod','member')),
  granted_by TEXT NOT NULL DEFAULT 'Host',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, player_id)
);

CREATE TABLE IF NOT EXISTS public.mp_room_mutes (
  room_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  muted_by TEXT NOT NULL DEFAULT 'Host',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, player_id)
);

CREATE TABLE IF NOT EXISTS public.mp_room_settings (
  room_id TEXT PRIMARY KEY,
  host_player_id TEXT NOT NULL,
  allow_cheats BOOLEAN NOT NULL DEFAULT false,
  pvp_enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2) RLS: tüm oyun tablolarında açık + anon/authenticated için kanonik politikalar
ALTER TABLE public.mp_room_bans    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_room_roles   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_room_mutes   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_room_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mp_servers      ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['mp_room_bans','mp_room_roles','mp_room_mutes','mp_room_settings','mp_servers']
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname=t||'_all') THEN
      EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL USING (true) WITH CHECK (true)', t||'_all', t);
    END IF;
  END LOOP;
END $$;

-- 3) server_bans VIEW: security_invoker ile yeniden tanımla (UNRESTRICTED gider)
--    Artık VIEW, sorgulayanın RLS politikalarıyla çalışır; yazma yetkisi verilmez.
CREATE OR REPLACE VIEW public.server_bans
  WITH (security_invoker = true) AS
SELECT room_id, player_id, player_name, reason, banned_by, created_at
FROM public.mp_room_bans;

-- 4) Yetkiler: anon/authenticated tablolara (mevcut istemci akışı için) ve view'a salt-okunur
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mp_room_bans, public.mp_room_roles, public.mp_room_mutes, public.mp_room_settings, public.mp_servers TO anon, authenticated;
GRANT SELECT ON public.server_bans TO anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.server_bans FROM anon, authenticated, PUBLIC;

-- 5) Doğrulama (opsiyonel):
-- SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('mp_room_bans','server_bans');
-- SELECT policyname, tablename, cmd FROM pg_policies WHERE schemaname='public' ORDER BY tablename, policyname;
