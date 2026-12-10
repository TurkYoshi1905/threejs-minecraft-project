// Supabase yapılandırması (Trystero + Sunucu Listesi)
// Kullanıcı kendi "ThreeJS Minecraft" Supabase projesinin URL ve Publishable/Anon anahtarını
// ister buradaki varsayılanlara yazabilir, ister oyun içi Çok Oyunculu ekranından kaydedebilir.

const DEFAULT_SUPABASE_URL = '';
const DEFAULT_SUPABASE_ANON_KEY = '';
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
