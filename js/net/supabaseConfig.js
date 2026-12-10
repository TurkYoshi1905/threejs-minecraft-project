// Supabase yapılandırması (Trystero + Sunucu Listesi)
// Kullanıcı kendi "ThreeJS Minecraft" Supabase projesinin URL ve Publishable/Anon anahtarını
// ister buradaki varsayılanlara yazabilir, ister oyun içi Çok Oyunculu ekranından kaydedebilir.

const DEFAULT_SUPABASE_URL = 'https://vylvbunzmesepvoqkeqw.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ5bHZidW56bWVzZXB2b3FrZXF3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5MzEwOTEsImV4cCI6MjExMjUwNzA5MX0.R8o22iLhjyD4iFFjDBdZgzpudQTTvjzz3iVOFZrLxHA';
const STORAGE_KEY = 'mc_supabase_cfg_v1';

export function getSupabaseConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const url = (parsed?.url || DEFAULT_SUPABASE_URL || '').trim().replace(/\/+$/, '');
      const anonKey = (parsed?.anonKey || DEFAULT_SUPABASE_ANON_KEY || '').trim();
      if (url && anonKey) return { url, anonKey };
    }
  } catch {}
  return {
    url: DEFAULT_SUPABASE_URL.trim().replace(/\/+$/, ''),
    anonKey: DEFAULT_SUPABASE_ANON_KEY.trim(),
  };
}

export function setSupabaseConfig(url, anonKey) {
  const cleanUrl = String(url || '').trim().replace(/\/+$/, '');
  const cleanKey = String(anonKey || '').trim();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ url: cleanUrl, anonKey: cleanKey }));
  } catch {}
  return { url: cleanUrl, anonKey: cleanKey };
}

export function hasSupabaseConfig() {
  const cfg = getSupabaseConfig();
  return !!(cfg.url && cfg.anonKey);
}
