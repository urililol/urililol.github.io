/* Vinyl Vault Web - Core State, Auth, Sidebar, Collection, Wishlist, Detail & Fullscreen Player */

/* Anti-clickjacking: solo se permite incrustar la app desde el mismo origen (p.ej. tu propia GitHub Page) */
(function frameGuard() {
  if (window.top === window.self) return;
  try {
    if (window.top.location.origin === window.location.origin) return;
  } catch (_) { /* origen distinto: bloquear */ }
  document.documentElement.innerHTML = '';
  try { window.top.location = window.location.href; } catch (_) {}
})();

const SUPA_URL = 'https://xztbjoqwrbwovhnlmfxv.supabase.co';
const SUPA_KEY = 'sb_publishable_IP9_GSTO7B8L9cNGUXexNQ_CWIl8b8v';

const STATUS_LABELS = ['En colección', 'Pendiente', 'Vendido', 'Cancelado', 'Deseado', 'Desconocido'];
const STATUS_COLORS = ['#22c55e', '#f59e0b', '#38bdf8', '#ef4444', '#a855f7', '#7c879f'];
const WISH_PRIO = { 1: ['Baja', '#3b82f6'], 2: ['Media', '#22c55e'], 3: ['Alta', '#f97316'], 4: ['Máxima', '#ef4444'] };
const FORMAT_OPTS = ['12" LP', '2xLP', '3xLP', '10" EP', '7" Single', 'Box Set'];
const SPEED_OPTS = ['33 RPM', '45 RPM', '78 RPM'];
const COND_OPTS = ['M', 'NM', 'VG+', 'VG', 'G+', 'G', 'F', 'P'];
const MONTHS_ES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const MONTHS_SH = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
const ACCENT_PRESETS = [
  { id: 'cyan',   name: 'Cian Audiófilo',   hex: '#06b6d4', soft: 'rgba(6,182,212,0.16)' },
  { id: 'amber',  name: 'Ámbar Vinilo',     hex: '#f59e0b', soft: 'rgba(245,158,11,0.16)' },
  { id: 'green',  name: 'Esmeralda Studio', hex: '#10b981', soft: 'rgba(16,185,129,0.16)' },
  { id: 'purple', name: 'Amatista Hi-Fi',   hex: '#a855f7', soft: 'rgba(168,85,247,0.16)' },
  { id: 'pink',   name: 'Rosa Neón',        hex: '#ec4899', soft: 'rgba(236,72,153,0.16)' },
  { id: 'red',    name: 'Rojo Rubí',        hex: '#ef4444', soft: 'rgba(239,68,68,0.16)' },
  { id: 'blue',   name: 'Azul Cobalto',     hex: '#3b82f6', soft: 'rgba(59,130,246,0.16)' }
];

let sb = null;
let toastTimer = null;

function applyAccentColor(id) {
  const p = ACCENT_PRESETS.find(x => x.id === id) || ACCENT_PRESETS[0];
  document.documentElement.style.setProperty('--accent', p.hex);
  document.documentElement.style.setProperty('--accent-soft', p.soft);
  localStorage.setItem('vv_accent', p.id);
  return p;
}

let state = {
  user: null,
  isAdmin: false,
  demoMode: false,
  page: 'collection',
  // DB Tables
  showHidden: false,
  allVinyls: [],
  allPlays: [],
  allStorageItems: [],
  vinyls: [],
  plays: [],
  playDevices: [],
  turntables: [],
  stylusHistory: [],
  priceHistory: [],
  tagCategories: [],
  tagValues: [],
  vinylTagLinks: [],
  customTags: [],
  vinylCustomTags: [],
  artistImages: {},
  storageUnits: [],
  storageShelves: [],
  storageItems: [],
  settings: {},
  accessRequests: [],
  feedbackReports: [],
  adminUsers: [],
  adminUsersLoaded: false,
  adminUsersLoading: false,
  signedUrls: {},
  signedUrlExp: {},
  // Preferences (persisted locally + synced from app_settings)
  accentColor: localStorage.getItem('vv_accent') || 'cyan',
  basicMode: localStorage.getItem('vv_basic_mode') === '1',
  smoothCharts: localStorage.getItem('vv_smooth_charts') !== '0',
  defaultPlayTimeMode: localStorage.getItem('vv_def_play_time') === '1',
  defaultListMode: localStorage.getItem('vv_def_list_mode') === '1',
  cardSize: Number(localStorage.getItem('vv_card_size') || 185),
  cardBadge: localStorage.getItem('vv_card_badge') || 'none',
  // Collection & Wishlist UI filters (initialized from saved defaults)
  selectedVinylId: 0,
  missingInfoFilter: false,
  search: '',
  collStatusMask: Number(localStorage.getItem('vv_def_coll_mask') || ((1 << 0) | (1 << 1))),
  formatMask: 0b11111, // 12" LP, 7" Single, 10" EP, Box Set, Otro
  unplayedFilter: 0,   // 0=Todos, 1=>30d, 2=>90d, 3=>180d, 4=Nunca
  tagFilterSet: new Set(),
  openPopover: null,   // 'format' | 'tags' | null
  sortBy: localStorage.getItem('vv_def_coll_sort') || 'title',
  sortInv: localStorage.getItem('vv_def_coll_inv') === '1',
  wishSearch: '',
  wishFilterMask: Number(localStorage.getItem('vv_def_wish_mask') || 31),
  wishSortBy: localStorage.getItem('vv_def_wish_sort') || 'priority',
  wishSortInv: localStorage.getItem('vv_def_wish_inv') === '1',
  listMode: localStorage.getItem('vv_def_list_mode') === '1',
  playTimeMode: localStorage.getItem('vv_def_play_time') === '1',
  // Devices UI
  selectedDeviceId: null,
  // Artists UI
  artistSearch: '',
  artistSortBy: 'count',
  artistSortInv: false,
  artistStatusMask: 0b1111,
  selectedArtist: null,
  // Display / Modular Storage UI
  dispDraft: null, // { units, shelves, items }
  dispUndo: [],
  dispDirty: false,
  selectedUnitId: null,
  selectedShelfId: null,
  dispFilterMode: 0, // 0=Todos, 1=Solo colección, 2=Colección y pendientes
  dispSearch: '',
  dispHighlightId: 0,
  dispMovingVinylId: 0,
  // Tracking UI
  trackTab: 'cum',
  trackVinylId: 0,
  // Stats UI
  statsTab: 'summary',
  statsScope: 'vinyls',
  statsStatusMask: (1 << 0) | (1 << 1),
  // Settings UI
  settingsTab: 'general',
  selTagCatId: 0,
  csvPriceOnlyColl: false,
  sessionLogs: [],
  // Date filter
  dateFilter: { mode: 'all', start: '', end: '' },
  // Activity & Now Playing
  actIdx: 0,
  np: { active: false, paused: false, collapsed: false, vinylId: 0, startMs: 0, elapsedBeforePause: 0, durSec: 2400 },
  fsOpen: false,
  wrappedPreview: localStorage.getItem('vv_wrapped_preview') === '1',
  wrappedSlide: 0,
  charts: []
};

applyAccentColor(state.accentColor);

let lastLocalWriteMs = 0;
let syncRevTimer = null;

function bumpSyncRev() {
  if (!state.user || !sb || state.isDemo) return;
  lastLocalWriteMs = Date.now();
  clearTimeout(syncRevTimer);
  syncRevTimer = setTimeout(() => {
    if (!state.user || !sb || state.isDemo) return;
    const rev = String(Date.now());
    state.settings.sync_rev = rev;
    sb.from('app_settings').upsert({ user_id: state.user.id, key: 'sync_rev', val: rev }, { onConflict: 'user_id,key' }).then(() => {});
  }, 900);
}

function saveSettingToSupabase(key, val) {
  if (!state.user || !sb) return;
  state.settings[key] = String(val);
  lastLocalWriteMs = Date.now();
  sb.from('app_settings').upsert({ user_id: state.user.id, key, val: String(val) }, { onConflict: 'user_id,key' }).then(() => {
    if (key !== 'sync_rev') bumpSyncRev();
  });
}

function addSessionLog(msg) {
  const ts = new Date().toTimeString().slice(0, 8);
  state.sessionLogs.unshift(`[${ts}] ${msg}`);
  if (state.sessionLogs.length > 30) state.sessionLogs.pop();
}

function makeClient(remember) {
  const storage = remember ? window.localStorage : window.sessionStorage;
  return window.supabase.createClient(SUPA_URL, SUPA_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storage }
  });
}

function showToast(msg) {
  if (typeof addSessionLog === 'function') addSessionLog(msg);
  const el = document.getElementById('toast-root');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
}

function fmtMoney(v) {
  const n = Number(v || 0);
  return n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}

function fmtDur(mins) {
  const m = Math.max(0, Math.round(mins || 0));
  if (m >= 60) return `${Math.floor(m / 60)}h ${m % 60}m`;
  return `${m} min`;
}

function fmtMMSS(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function todayYMD() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function nowISO() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

function coverUrl(path) {
  if (!path) return '';
  let u = '';
  if (path.startsWith('https://') || path.startsWith('http://') || path.startsWith('blob:')) {
    u = path;
  } else {
    u = state.signedUrls[path] || '';
  }
  if (!u || !(u.startsWith('https://') || u.startsWith('http://') || u.startsWith('blob:'))) return '';
  return esc(u);
}

function isSmallFormat(fmt) {
  const f = (fmt || '').toLowerCase();
  return f.includes('7"') || f.includes('7 ') || f.includes('10"') || f.includes('single');
}

const APP_VERSION_WEB = '3.6.3';

function buildDatalistHtml(id, values) {
  const uniq = Array.from(new Set(values.map(v => String(v || '').trim()).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
  return `<datalist id="${id}">${uniq.map(v => `<option value="${esc(v)}"></option>`).join('')}</datalist>`;
}

function wrappedActiveYear() {
  const now = new Date();
  const m = now.getMonth() + 1, d = now.getDate(), y = now.getFullYear();
  if (m === 12 && d >= 21) return y;
  if (m === 1 && d <= 14) return y - 1;
  return 0;
}

function navigateToArtist(name) {
  if (!name) return;
  const target = name.trim().toLowerCase();
  state.artistSearch = '';
  let mask = state.artistStatusMask || 0;
  let foundInMask = false;
  let foundMask = 0;
  state.vinyls.forEach(v => {
    const a = (v.artist || '').trim().toLowerCase();
    if (a === target) {
      const bit = 1 << v.status;
      foundMask |= bit;
      if (mask & bit) foundInMask = true;
    }
  });
  if (!foundInMask && foundMask) {
    state.artistStatusMask = mask | foundMask;
  }
  state.selectedArtist = name.trim();
  state.page = 'artists';
  renderAll();
}

function destroyCharts() {
  state.charts.forEach(c => { try { c.destroy(); } catch {} });
  state.charts = [];
}

function applyBasicMode() {
  document.body.classList.toggle('basic-mode', state.basicMode);
  const lbl = document.getElementById('lbl-basic-mode');
  if (lbl) lbl.textContent = state.basicMode ? 'Modo Básico: Activado' : 'Modo Básico: Desactivado';
}

function applyThemeUI() {
  const isLight = document.body.classList.contains('light');
  const btn = document.getElementById('btn-sb-theme');
  if (btn) btn.textContent = isLight ? '☀️ Claro' : '🌙 Oscuro';
}

function getDateBounds() {
  const df = state.dateFilter;
  if (!df || df.mode === 'all') return { t0: 0, t1: Date.now() };
  const now = Date.now();
  let t0 = 0, t1 = now;
  if (df.mode === 'ytd') t0 = new Date(new Date().getFullYear(), 0, 1).getTime();
  else if (df.mode === '6m') t0 = now - 183 * 86400000;
  else if (df.mode === '1m') t0 = now - 30 * 86400000;
  else if (df.mode === '1w') t0 = now - 7 * 86400000;
  else if (df.mode === 'custom') {
    t0 = df.start ? new Date(df.start + 'T00:00:00').getTime() : 0;
    t1 = df.end ? new Date(df.end + 'T23:59:59').getTime() : now;
  }
  return { t0, t1 };
}

function filterByDate(items, getDate) {
  const df = state.dateFilter;
  if (!df || df.mode === 'all') return items;
  const { t0, t1 } = getDateBounds();
  return items.filter(it => {
    const s = getDate(it);
    if (!s) return false;
    const t = new Date(s.replace(' ', 'T')).getTime();
    return (!t0 || t >= t0) && (!t1 || t <= t1);
  });
}

function dfLabel() {
  const m = state.dateFilter.mode;
  return { all: 'Acotar', ytd: 'YTD', '6m': '6M', '1m': '1M', '1w': '1S', custom: 'Acotado' }[m] || 'Acotar';
}

function getVinylLocation(vid) {
  const items = state.dispDraft ? state.dispDraft.items : state.storageItems;
  const units = state.dispDraft ? state.dispDraft.units : state.storageUnits;
  const shelves = state.dispDraft ? state.dispDraft.shelves : state.storageShelves;
  const it = items.find(x => x.vinyl_id === vid);
  if (!it) return null;
  const u = units.find(x => x.id === it.unit_id);
  if (!u) return null;
  if (u.unit_type === 0) {
    return { unit: u, item: it, label: `${u.name} · Casilla #${it.position + 1}` };
  }
  const sh = shelves.find(x => x.id === it.shelf_id);
  const shItems = items.filter(x => x.unit_id === u.id && x.shelf_id === it.shelf_id).sort((a, b) => a.position - b.position);
  const num = shItems.findIndex(x => x.vinyl_id === vid) + 1;
  return { unit: u, shelf: sh, item: it, label: `${u.name}${sh ? ` · ${sh.name}` : ''} · #${num}` };
}

const COVER_CACHE_NAME = 'vv-covers-v1';

function coverCacheKey(path) {
  return 'https://vv-cache.local/' + encodeURI(String(path || '').replace(/^\/+/, ''));
}

async function compressImageToJpeg(fileOrBlob, maxDim = 600, quality = 0.82) {
  try {
    const bmp = (typeof createImageBitmap === 'function')
      ? await createImageBitmap(fileOrBlob)
      : await new Promise((resolve, reject) => {
          const url = URL.createObjectURL(fileOrBlob);
          const img = new Image();
          img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
          img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
          img.src = url;
        });
    const w = bmp.width || bmp.naturalWidth || 600;
    const h = bmp.height || bmp.naturalHeight || 600;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const tw = Math.max(1, Math.round(w * scale));
    const th = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0d0f14';
    ctx.fillRect(0, 0, tw, th);
    ctx.drawImage(bmp, 0, 0, tw, th);
    if (typeof bmp.close === 'function') bmp.close();
    const out = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    return out || fileOrBlob;
  } catch (_) {
    return fileOrBlob;
  }
}

async function cachePutCover(path, blob) {
  if (!path || !blob) return;
  const objUrl = URL.createObjectURL(blob);
  state.signedUrls[path] = objUrl;
  state.signedUrlExp[path] = Number.MAX_SAFE_INTEGER;
  if ('caches' in window) {
    try {
      const cache = await caches.open(COVER_CACHE_NAME);
      await cache.put(coverCacheKey(path), new Response(blob, {
        headers: { 'Content-Type': blob.type || 'image/jpeg' }
      }));
    } catch (_) {}
  }
}

async function hydrateCoverUrls(pathList) {
  if (!sb || state.isDemo) return;
  const unique = [];
  const seen = new Set();
  for (const p of pathList) {
    if (!p || p.startsWith('http') || p.startsWith('blob:') || seen.has(p)) continue;
    if (state.signedUrls[p] && state.signedUrls[p].startsWith('blob:')) continue;
    seen.add(p);
    unique.push(p);
  }
  if (unique.length === 0) return;

  const missing = [];
  let updatedAny = false;
  let cache = null;
  if ('caches' in window) {
    try { cache = await caches.open(COVER_CACHE_NAME); } catch (_) { cache = null; }
  }

  // 1. Resolver instantáneamente desde Cache Storage persistente (0 bytes de Egress)
  if (cache) {
    await Promise.all(unique.map(async (p) => {
      try {
        const hit = await cache.match(coverCacheKey(p));
        if (hit) {
          const blob = await hit.blob();
          if (blob && blob.size > 0) {
            state.signedUrls[p] = URL.createObjectURL(blob);
            state.signedUrlExp[p] = Number.MAX_SAFE_INTEGER;
            updatedAny = true;
            return;
          }
        }
      } catch (_) {}
      missing.push(p);
    }));
  } else {
    unique.forEach(p => {
      const nowMs = Date.now();
      if (!state.signedUrls[p] || (state.signedUrlExp[p] || 0) < nowMs + 300000) missing.push(p);
    });
  }

  if (missing.length === 0) return updatedAny;

  // 2. Descargar solo las portadas que no están aún en caché local (nunca debe romper loadAllData/reloadTables)
  try {
    const { data: signed, error: signErr } = await sb.storage.from('covers').createSignedUrls(missing, 3600);
    if (signErr || !signed || signed.length === 0) return updatedAny;

    const expAt = Date.now() + 3600 * 1000;
    signed.forEach(s => {
      if (s.path && s.signedUrl) {
        state.signedUrls[s.path] = s.signedUrl;
        state.signedUrlExp[s.path] = expAt;
        updatedAny = true;
      }
    });

    if (!cache) return updatedAny;

    // Descargar en bloques de 6 y guardar en Cache Storage para que nunca vuelvan a consumir Egress
    const batchSize = 6;
    for (let i = 0; i < signed.length; i += batchSize) {
      const slice = signed.slice(i, i + batchSize);
      await Promise.all(slice.map(async (s) => {
        if (!s.path || !s.signedUrl) return;
        try {
          const r = await fetch(s.signedUrl);
          if (!r.ok) return;
          const blob = await r.blob();
          if (blob && blob.size > 0) await cachePutCover(s.path, blob);
        } catch (_) {
          /* Ya tenemos s.signedUrl asignado como fallback */
        }
      }));
    }
    return updatedAny;
  } catch (_) {
    return false;
  }
}

async function clearCoverCache() {
  if ('caches' in window) {
    try { await caches.delete(COVER_CACHE_NAME); } catch (_) {}
  }
  Object.keys(state.signedUrls).forEach(k => {
    if (state.signedUrls[k]?.startsWith('blob:')) {
      try { URL.revokeObjectURL(state.signedUrls[k]); } catch (_) {}
    }
  });
  state.signedUrls = {};
  state.signedUrlExp = {};
}

async function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => {
      const s = String(r.result || '');
      const idx = s.indexOf(',');
      resolve(idx >= 0 ? s.slice(idx + 1) : s);
    };
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

async function optimizeCoversForUsersAdmin(usersList, onProgress) {
  if (!state.user || !state.isAdmin || !sb || state.isDemo) return { converted: 0, skipped: 0, savedBytes: 0, touchedSelf: false };
  let totalConverted = 0, totalSkipped = 0, totalSavedBytes = 0, touchedSelf = false;
  const totalUsers = usersList.length;

  for (let ui = 0; ui < totalUsers; ui++) {
    const u = usersList[ui];
    const label = u.email || u.id;
    if (onProgress) onProgress({ userIdx: ui + 1, totalUsers, userEmail: label, done: 0, total: 0, converted: totalConverted, savedBytes: totalSavedBytes, phase: 'list' });

    const { data, error } = await sb.functions.invoke('admin-users', {
      body: { action: 'list_user_covers', target_user_id: u.id }
    });
    if (error || !data?.ok) continue;
    totalSkipped += Number(data.skipped_already_small || 0);
    const files = data.files || [];
    let userConverted = 0;

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (onProgress) onProgress({ userIdx: ui + 1, totalUsers, userEmail: label, done: i, total: files.length, converted: totalConverted, savedBytes: totalSavedBytes, phase: 'work' });
      if (!f.signedUrl) { totalSkipped++; continue; }
      try {
        const resp = await fetch(f.signedUrl);
        if (!resp.ok) { totalSkipped++; continue; }
        const rawBlob = await resp.blob();
        const origSize = rawBlob.size || f.size || 0;
        const isJpg = /\.(jpe?g)$/i.test(f.name);
        const jpegBlob = await compressImageToJpeg(rawBlob, 600, 0.82);
        if (isJpg && jpegBlob.size >= origSize * 0.85) {
          totalSkipped++;
          continue;
        }
        const baseNoExt = f.name.replace(/\.[^.]+$/, '');
        const newPath = isJpg ? f.path : `${u.id}/${baseNoExt}.jpg`;
        const b64 = await blobToBase64(jpegBlob);
        const { data: repData, error: repErr } = await sb.functions.invoke('admin-users', {
          body: { action: 'replace_cover', target_user_id: u.id, old_path: f.path, new_path: newPath, jpeg_base64: b64 }
        });
        if (repErr || !repData?.ok) { totalSkipped++; continue; }

        if (u.id === state.user.id) {
          touchedSelf = true;
          if (newPath !== f.path && 'caches' in window) {
            try { const c = await caches.open(COVER_CACHE_NAME); await c.delete(coverCacheKey(f.path)); } catch (_) {}
            delete state.signedUrls[f.path];
          }
          await cachePutCover(newPath, jpegBlob);
        }
        totalSavedBytes += Math.max(0, origSize - jpegBlob.size);
        totalConverted++;
        userConverted++;
      } catch (_) {
        totalSkipped++;
      }
    }

    if (userConverted > 0) {
      await sb.functions.invoke('admin-users', { body: { action: 'bump_sync_rev', target_user_id: u.id } });
    }
  }
  if (onProgress) onProgress({ userIdx: totalUsers, totalUsers, userEmail: '', done: 1, total: 1, converted: totalConverted, savedBytes: totalSavedBytes, phase: 'done' });
  return { converted: totalConverted, skipped: totalSkipped, savedBytes: totalSavedBytes, touchedSelf };
}

async function uploadImageToStorage(file, prefix = 'cover') {
  if (!file || !state.user) return null;
  const jpegBlob = await compressImageToJpeg(file, 600, 0.82);
  const path = `${state.user.id}/${prefix}_${Date.now()}.jpg`;
  const { error } = await sb.storage.from('covers').upload(path, jpegBlob, {
    upsert: true,
    contentType: 'image/jpeg',
    cacheControl: '31536000'
  });
  if (error) { showToast('Error subiendo imagen: ' + error.message); return null; }
  await cachePutCover(path, jpegBlob);
  return path;
}

/* ==================== CHART BUILDERS (Proportional Time Axis - Desktop Parity) ==================== */
function parseIsoMs(s) {
  if (!s) return NaN;
  const clean = s.length === 10 ? (s + 'T12:00:00') : s.replace(' ', 'T');
  return new Date(clean).getTime();
}

function fmtShortAxisDate(ms, spanMs) {
  const d = new Date(ms);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  if (spanMs < 3 * 86400000) {
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm} ${hh}:${mi}`;
  }
  return `${dd}/${mm}`;
}

function fmtTooltipDate(ms) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mi}`;
}

function buildPlayEvolutionChart(canvas, playsList, isTimeMode, lineColor = '#38bdf8') {
  if (!canvas) return null;
  const sorted = [...playsList]
    .map(p => ({ ...p, _ms: parseIsoMs(p.played_at) }))
    .filter(p => !isNaN(p._ms))
    .sort((a, b) => a._ms - b._ms);
  if (!sorted.length) return null;

  const nowMs = Date.now();
  const firstMs = sorted[0]._ms;
  const rawSpan = Math.max(nowMs - firstMs, 3600000);
  const leadMs = Math.max(rawSpan * 0.05, 3600000 * 3);
  const tMin = firstMs - leadMs;
  const tMax = Math.max(nowMs, sorted[sorted.length - 1]._ms);

  let acc = 0;
  const pts = [{ x: tMin, y: 0 }];
  sorted.forEach(p => {
    const dur = state.vinyls.find(v => v.id === p.vinyl_id)?.duration_minutes || 40;
    acc += isTimeMode ? dur : 1;
    pts.push({ x: p._ms, y: acc });
  });
  if (pts[pts.length - 1].x < tMax) {
    pts.push({ x: tMax, y: acc });
  }

  const fillRgba = lineColor === '#22c55e' ? 'rgba(34,197,94,.16)' : 'rgba(56,189,248,.16)';
  const ch = new Chart(canvas, {
    type: 'line',
    data: {
      datasets: [{
        label: isTimeMode ? 'Minutos acumulados' : 'Reproducciones acumuladas',
        data: pts,
        borderColor: lineColor,
        backgroundColor: fillRgba,
        fill: true,
        stepped: state.smoothCharts ? false : 'before',
        tension: state.smoothCharts ? 0.35 : 0,
        pointRadius: (ctx) => (ctx.dataIndex === 0 || ctx.dataIndex === pts.length - 1 ? 0 : 3),
        pointHoverRadius: 5
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      parsing: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (items) => items.length ? fmtTooltipDate(items[0].parsed.x) : '',
            label: (item) => isTimeMode ? `Total: ${fmtDur(item.parsed.y)}` : `Escucha #${item.parsed.y}`
          }
        }
      },
      scales: {
        x: {
          type: 'linear',
          min: tMin,
          max: tMax,
          ticks: {
            maxTicksLimit: 7,
            callback: (val) => {
              if (Math.abs(val - tMax) < (tMax - tMin) * 0.03) return fmtShortAxisDate(val, tMax - tMin) + ' (Ahora)';
              return fmtShortAxisDate(val, tMax - tMin);
            }
          }
        },
        y: { beginAtZero: true, ticks: { precision: 0 } }
      }
    }
  });
  state.charts.push(ch);
  return ch;
}

function buildPriceEvolutionChart(canvas, priceRows, desiredPrice = 0) {
  if (!canvas) return null;
  const sorted = [...priceRows]
    .map(r => ({ ...r, _ms: parseIsoMs(r.recorded_at) }))
    .filter(r => !isNaN(r._ms))
    .sort((a, b) => a._ms - b._ms);
  if (!sorted.length) return null;

  const nowMs = Date.now();
  const firstMs = sorted[0]._ms;
  const tMin = firstMs;
  const tMax = Math.max(nowMs, sorted[sorted.length - 1]._ms + 3600000);

  const pts = sorted.map(r => ({ x: r._ms, y: Number(r.price || 0) }));
  if (pts[pts.length - 1].x < tMax) {
    pts.push({ x: tMax, y: pts[pts.length - 1].y });
  }

  const datasets = [{
    label: 'Cotización (€)',
    data: pts,
    borderColor: '#22c55e',
    backgroundColor: 'rgba(34,197,94,.14)',
    fill: true,
    tension: state.smoothCharts ? 0.3 : 0,
    pointRadius: (ctx) => (ctx.dataIndex === pts.length - 1 && pts.length > sorted.length ? 0 : 3),
    pointHoverRadius: 5
  }];

  if (desiredPrice > 0) {
    datasets.push({
      label: `Precio deseado (${fmtMoney(desiredPrice)})`,
      data: [{ x: tMin, y: desiredPrice }, { x: tMax, y: desiredPrice }],
      borderColor: '#f59e0b',
      borderDash: [6, 5],
      borderWidth: 2,
      pointRadius: 0,
      fill: false
    });
  }

  const ch = new Chart(canvas, {
    type: 'line',
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      parsing: false,
      plugins: {
        legend: { display: desiredPrice > 0 },
        tooltip: {
          callbacks: {
            title: (items) => items.length ? new Date(items[0].parsed.x).toISOString().slice(0, 10) : '',
            label: (item) => `${item.dataset.label}: ${fmtMoney(item.parsed.y)}`
          }
        }
      },
      scales: {
        x: {
          type: 'linear',
          min: tMin,
          max: tMax,
          ticks: {
            maxTicksLimit: 6,
            callback: (val) => fmtShortAxisDate(val, tMax - tMin)
          }
        }
      }
    }
  });
  state.charts.push(ch);
  return ch;
}

/* ==================== AUTH ==================== */
function setBootStatus(msg) {
  const el = document.getElementById('boot-splash-msg');
  if (el) el.textContent = msg;
}

function hideBootSplash() {
  const sp = document.getElementById('boot-splash');
  if (!sp || sp.dataset.done) return;
  sp.dataset.done = '1';
  sp.style.opacity = '0';
  setTimeout(() => sp.remove(), 220);
}

async function initAuth() {
  if (localStorage.getItem('vv_theme') === 'light') {
    document.body.classList.add('light');
    const sp = document.getElementById('boot-splash');
    if (sp) { sp.style.background = '#f4f6fa'; sp.style.color = '#0f172a'; }
  }
  applyAccentColor(state.accentColor);
  document.documentElement.style.setProperty('--card-size', state.cardSize + 'px');
  applyBasicMode();
  applyThemeUI();

  const isInviteOrRecovery = /type=(invite|recovery)/i.test(window.location.hash || '');

  try {
    setBootStatus('Verificando sesión...');
    let client = makeClient(true);
    let { data: { session } } = await client.auth.getSession();
    if (!session) {
      const sessClient = makeClient(false);
      const res = await sessClient.auth.getSession();
      if (res.data.session) { client = sessClient; session = res.data.session; }
    }
    sb = client;

    setupAuthUI();
    if (session?.user) {
      setBootStatus('Cargando tu colección...');
      await onSignedIn(session.user);
      hideBootSplash();
      if (isInviteOrRecovery) {
        history.replaceState(null, '', window.location.pathname + window.location.search);
        openSetPasswordModal();
      }
    } else {
      document.getElementById('auth-screen').classList.remove('hidden');
      hideBootSplash();
    }
  } catch (_) {
    try { setupAuthUI(); } catch (__) {}
    document.getElementById('auth-screen').classList.remove('hidden');
    hideBootSplash();
  }
}

function openSetPasswordModal() {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop" id="md-bg">
    <div class="modal-box narrow">
      <h3 style="color:var(--accent);margin-bottom:6px">¡Bienvenido a Vinyl Vault!</h3>
      <p style="font-size:13px;color:var(--muted);margin-bottom:16px">Crea tu contraseña para poder iniciar sesión en la Web y en la app de Escritorio.</p>
      <form id="f-set-pass">
        <div class="field"><label>Nueva contraseña (mín. 6 caracteres)</label><input id="sp-1" type="password" minlength="6" required autocomplete="new-password" /></div>
        <div class="field"><label>Repite la contraseña</label><input id="sp-2" type="password" minlength="6" required autocomplete="new-password" /></div>
        <div id="sp-msg" class="msg-box hidden"></div>
        <button class="btn btn-primary btn-full" type="submit" style="margin-top:8px">Guardar Contraseña y Entrar</button>
      </form>
    </div>
  </div>`;
  document.getElementById('f-set-pass').onsubmit = async (e) => {
    e.preventDefault();
    const p1 = document.getElementById('sp-1').value;
    const p2 = document.getElementById('sp-2').value;
    const pm = document.getElementById('sp-msg');
    if (p1 !== p2) {
      pm.className = 'msg-box msg-err';
      pm.textContent = 'Las contraseñas no coinciden.';
      return;
    }
    const { error } = await sb.auth.updateUser({ password: p1 });
    if (error) {
      pm.className = 'msg-box msg-err';
      pm.textContent = error.message;
      return;
    }
    closeModal();
    showToast('¡Contraseña creada! Ya puedes entrar desde la Web y el Escritorio.');
  };
}

function setupAuthUI() {
  const tabLogin = document.getElementById('tab-login');
  const tabReq = document.getElementById('tab-request');
  const fLogin = document.getElementById('form-login');
  const fReq = document.getElementById('form-request');
  const msg = document.getElementById('auth-msg');

  const showMsg = (txt, ok = false) => {
    msg.textContent = txt;
    msg.className = 'msg-box ' + (ok ? 'msg-ok' : 'msg-err');
  };

  tabLogin.onclick = () => {
    tabLogin.classList.add('active'); tabReq.classList.remove('active');
    fLogin.classList.remove('hidden'); fReq.classList.add('hidden');
    msg.classList.add('hidden');
  };
  tabReq.onclick = () => {
    tabReq.classList.add('active'); tabLogin.classList.remove('active');
    fReq.classList.remove('hidden'); fLogin.classList.add('hidden');
    msg.classList.add('hidden');
  };
  const tabDemo = document.getElementById('tab-demo');
  if (tabDemo) tabDemo.onclick = async () => {
    state.demoMode = true;
    state.dispDraft = null;
    state.dispDirty = false;
    state.dispUndo = [];
    state.selectedVinylId = 0;
    state.selectedUnitId = null;
    state.selectedDeviceId = null;
    state.selectedArtist = null;
    state.page = 'collection';
    sb = createDemoSupabaseClient();
    await onSignedIn({ id: 'demo-user', email: 'Modo Demo (sin guardar)', app_metadata: { role: 'demo' } });
    showToast('Modo Demo activado · Edita libremente (los cambios se pierden al recargar)');
  };

  fLogin.onsubmit = async (e) => {
    e.preventDefault();
    msg.classList.add('hidden');
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-pass').value;
    const remember = document.getElementById('login-remember').checked;
    sb = makeClient(remember);
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return showMsg('Credenciales incorrectas o cuenta no confirmada: ' + error.message);
    await onSignedIn(data.user);
  };

  fReq.onsubmit = async (e) => {
    e.preventDefault();
    msg.classList.add('hidden');
    const name = document.getElementById('req-name').value.trim();
    const email = document.getElementById('req-email').value.trim();
    const message = document.getElementById('req-msg').value.trim();
    const { data, error } = await sb.rpc('submit_access_request', { p_name: name, p_email: email, p_message: message });
    if (error) return showMsg('No se pudo enviar la solicitud: ' + error.message);
    if (data?.status === 'already_user') {
      tabLogin.classList.add('active'); tabReq.classList.remove('active');
      fLogin.classList.remove('hidden'); fReq.classList.add('hidden');
      const le = document.getElementById('login-email');
      if (le) le.value = email;
      return showMsg(data.message || 'Ya tienes una cuenta activa. Inicia sesión directamente.', true);
    }
    if (data?.status === 'already_requested' || data?.status === 'invalid') {
      return showMsg(data.message || 'Ya existe una solicitud para este correo.', false);
    }
    fReq.reset();
    showMsg(data?.message || '¡Solicitud enviada! El administrador revisará tu petición y te enviará una invitación por correo.', true);
  };

  document.getElementById('btn-logout').onclick = async () => {
    if (realtimeChannel) { try { sb.removeChannel(realtimeChannel); } catch {} realtimeChannel = null; }
    await sb.auth.signOut();
    state.user = null;
    state.isAdmin = false;
    if (state.demoMode) {
      state.demoMode = false;
      state.dispDraft = null;
      state.dispDirty = false;
      sb = makeClient(true);
    }
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('auth-screen').classList.remove('hidden');
  };
  document.getElementById('btn-refresh').onclick = () => { loadAllData(false); showToast('Datos actualizados desde Supabase'); };
  document.getElementById('btn-menu').onclick = () => document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('btn-top-add').onclick = () => openVinylModal(null);
  document.getElementById('btn-sb-new-vinyl').onclick = () => openVinylModal(null, state.page === 'wishlist' ? 4 : 0);
  document.getElementById('btn-basic-mode').onclick = () => {
    state.basicMode = !state.basicMode;
    localStorage.setItem('vv_basic_mode', state.basicMode ? '1' : '0');
    applyBasicMode();
    renderAll();
    showToast(state.basicMode ? 'Modo Básico activado (vista limpia solo lectura)' : 'Modo Completo activado');
  };
  document.getElementById('btn-sb-theme').onclick = () => {
    document.body.classList.toggle('light');
    const isL = document.body.classList.contains('light');
    localStorage.setItem('vv_theme', isL ? 'light' : 'dark');
    saveSettingToSupabase('theme_mode', isL ? 'light' : 'dark');
    applyThemeUI();
  };
  const bHid = document.getElementById('btn-sb-hidden');
  if (bHid) bHid.onclick = () => {
    state.showHidden = !state.showHidden;
    applyHiddenVisibility();
    applySyncedSettingsAndDerived();
    checkNowPlayingFromHistory();
    renderAll();
    showToast(state.showHidden ? 'Mostrando vinilos ocultos' : 'Vinilos ocultos escondidos');
  };
  document.getElementById('btn-sb-suggest').onclick = openRandomSuggestionModal;
  document.getElementById('btn-sb-session').onclick = openSessionModal;
  const bFb = document.getElementById('btn-sb-feedback');
  if (bFb) bFb.onclick = openFeedbackModal;
}

function openFeedbackModal() {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop" id="md-bg">
    <div class="modal-box narrow">
      <button class="modal-close" id="md-x">×</button>
      <h3 style="color:var(--accent);margin-bottom:6px">Enviar Bug o Sugerencia</h3>
      <p style="font-size:12.5px;color:var(--muted);margin-bottom:14px">Tu mensaje llegará directamente al panel de administración de Vinyl Vault.</p>
      <form id="f-fb">
        <div class="field"><label>Tipo</label>
          <select name="kind">
            <option value="bug">🐞 Reportar un error / bug</option>
            <option value="suggestion">💡 Sugerencia / mejora</option>
          </select>
        </div>
        <div class="field"><label>Descripción *</label>
          <textarea name="message" rows="4" required placeholder="Describe el problema o tu idea con el mayor detalle posible..."></textarea>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
          <button type="button" id="fb-cancel" class="btn btn-sm">Cancelar</button>
          <button type="submit" class="btn btn-sm btn-primary">Enviar</button>
        </div>
      </form>
    </div>
  </div>`;
  document.getElementById('md-x').onclick = closeModal;
  document.getElementById('fb-cancel').onclick = closeModal;
  document.getElementById('f-fb').onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target;
    const submitBtn = form.querySelector('button[type="submit"]');
    const fd = new FormData(form);
    const kind = fd.get('kind') || 'bug';
    const message = String(fd.get('message') || '').trim();
    if (!message) return showToast('Escribe una descripción antes de enviar');
    if (!state.user || state.isDemo) return showToast('Inicia sesión para enviar bugs o sugerencias');
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Enviando...'; }
    try {
      const row = {
        user_id: state.user.id,
        user_email: state.user.email || '',
        kind,
        message,
        app_platform: 'web',
        app_version: APP_VERSION_WEB,
        status: 'open'
      };
      let res = await sb.from('feedback_reports').insert(row);
      if (res.error && /fetch|network|timeout/i.test(res.error.message || '')) {
        await new Promise(r => setTimeout(r, 500));
        res = await sb.from('feedback_reports').insert(row);
      }
      if (res.error) {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Enviar'; }
        return showToast('Error enviando feedback: ' + res.error.message);
      }
      closeModal();
      showToast('¡Gracias! Tu mensaje ha sido enviado al administrador.');
      if (state.isAdmin) await reloadTables(['feedback_reports']);
    } catch (err) {
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Enviar'; }
      showToast('Error de red al enviar feedback. Inténtalo de nuevo.');
    }
  };
}

let realtimeChannel = null;
let realtimeHealthy = false;
let realtimeHadDrop = false;
let realtimeReconnTimer = null;
let realtimeBackoffMs = 3000;
let liveReloadTimer = null;
let dirtyTables = new Set();
let lastRevCheckMs = 0;

function scheduleTableReload(tableName) {
  if (!state.user || state.isDemo) return;
  if (Date.now() - lastLocalWriteMs < 2500) return; // Ignorar eco de nuestros propios cambios
  const mr = document.getElementById('modal-root');
  if (mr && mr.innerHTML.trim() !== '') return; // No interrumpir mientras el usuario edita en un modal
  if (tableName) dirtyTables.add(tableName);
  clearTimeout(liveReloadTimer);
  liveReloadTimer = setTimeout(() => {
    const tbls = Array.from(dirtyTables);
    dirtyTables.clear();
    if (state.user && tbls.length > 0) reloadTables(tbls);
  }, 700);
}

async function checkSyncRevAndReload(force = false) {
  if (!state.user || !sb || state.isDemo) return;
  if (!force && Date.now() - lastRevCheckMs < 4000) return;
  const mr = document.getElementById('modal-root');
  if (mr && mr.innerHTML.trim() !== '') return;
  lastRevCheckMs = Date.now();
  try {
    const { data } = await sb.from('app_settings').select('val').eq('key', 'sync_rev').maybeSingle();
    const remoteRev = data?.val || '';
    if (remoteRev && remoteRev !== (state.settings.sync_rev || '')) {
      await loadAllData(false);
    }
  } catch (_) {}
}

function scheduleRealtimeReconnect() {
  if (!state.user || state.isDemo || realtimeReconnTimer) return;
  const delay = realtimeBackoffMs;
  realtimeBackoffMs = Math.min(realtimeBackoffMs * 2, 20000);
  realtimeReconnTimer = setTimeout(() => {
    realtimeReconnTimer = null;
    if (state.user && !state.isDemo && !document.hidden) {
      startRealtimeSync();
    }
  }, delay);
}

function startRealtimeSync() {
  if (!sb || !state.user || state.isDemo) return;
  clearTimeout(realtimeReconnTimer);
  realtimeReconnTimer = null;
  if (realtimeChannel) { try { sb.removeChannel(realtimeChannel); } catch {} realtimeChannel = null; }
  realtimeHealthy = false;
  realtimeChannel = sb
    .channel('vv-live-' + state.user.id + '-' + Date.now())
    .on('postgres_changes', { event: '*', schema: 'public' }, (payload) => {
      const tbl = payload?.table || '';
      if (tbl === 'app_settings' && payload?.new?.key === 'sync_rev') return;
      scheduleTableReload(tbl);
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        realtimeHealthy = true;
        realtimeBackoffMs = 3000;
        if (realtimeHadDrop) {
          realtimeHadDrop = false;
          checkSyncRevAndReload(true);
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        realtimeHealthy = false;
        realtimeHadDrop = true;
        scheduleRealtimeReconnect();
      }
    });
}

function ensureRealtimeAlive() {
  if (document.hidden || !state.user || !sb || state.isDemo) return;
  const chState = realtimeChannel?.state;
  if (!realtimeHealthy || (chState !== 'joined' && chState !== 'joining')) {
    realtimeHadDrop = true;
    realtimeBackoffMs = 3000;
    startRealtimeSync();
  }
  checkSyncRevAndReload(false);
}

// Al volver a la pestaña, recuperar foco o recuperar red: revivir Realtime si cayó y comprobar sync_rev (~50 bytes)
document.addEventListener('visibilitychange', () => { if (!document.hidden) ensureRealtimeAlive(); });
window.addEventListener('focus', () => ensureRealtimeAlive());
window.addEventListener('online', () => {
  if (!state.user || state.isDemo) return;
  realtimeHadDrop = true;
  realtimeBackoffMs = 2000;
  startRealtimeSync();
  checkSyncRevAndReload(true);
});

// Respaldo ultraligero cada 30s SOLO si el WebSocket está caído (0 peticiones mientras Realtime está sano)
setInterval(() => {
  if (!document.hidden && state.user && !state.isDemo && !realtimeHealthy) {
    ensureRealtimeAlive();
  }
}, 30000);

async function onSignedIn(user) {
  state.user = user;
  state.isAdmin = (user.app_metadata?.role === 'admin');
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  document.getElementById('sb-user-email').textContent = user.email;
  await loadAllData(false);
  startRealtimeSync();
}

function applySyncedSettingsAndDerived() {
  if (state.settings.cfg_smooth_charts !== undefined) {
    state.smoothCharts = state.settings.cfg_smooth_charts === '1';
    localStorage.setItem('vv_smooth_charts', state.smoothCharts ? '1' : '0');
  }
  if (state.settings.cfg_default_play_time_mode !== undefined) {
    state.defaultPlayTimeMode = state.settings.cfg_default_play_time_mode === '1';
    state.playTimeMode = state.defaultPlayTimeMode;
    localStorage.setItem('vv_def_play_time', state.defaultPlayTimeMode ? '1' : '0');
  }
  if (state.settings.cfg_default_list_mode !== undefined) {
    state.defaultListMode = state.settings.cfg_default_list_mode === '1';
    state.listMode = state.defaultListMode;
    localStorage.setItem('vv_def_list_mode', state.defaultListMode ? '1' : '0');
  }
  if (state.settings.theme_mode !== undefined) {
    const isL = state.settings.theme_mode === 'light';
    document.body.classList.toggle('light', isL);
    localStorage.setItem('vv_theme', isL ? 'light' : 'dark');
    applyThemeUI();
  }
  if (state.settings.theme_accent !== undefined) {
    const idx = Number(state.settings.theme_accent);
    if (!isNaN(idx) && ACCENT_PRESETS[idx]) {
      state.accentColor = ACCENT_PRESETS[idx].id;
      applyAccentColor(state.accentColor);
    }
  }

  // Sincronizar filtros y vistas por defecto desde Supabase app_settings
  const firstDefaultsSync = !state._defaultsSynced;
  if (state.settings.def_coll_status_mask !== undefined) {
    localStorage.setItem('vv_def_coll_mask', state.settings.def_coll_status_mask);
    if (firstDefaultsSync) state.collStatusMask = Number(state.settings.def_coll_status_mask) || ((1 << 0) | (1 << 1));
  }
  if (state.settings.web_def_coll_sort !== undefined) {
    localStorage.setItem('vv_def_coll_sort', state.settings.web_def_coll_sort);
    if (firstDefaultsSync) state.sortBy = state.settings.web_def_coll_sort || 'title';
  }
  if (state.settings.def_coll_sort_inverted !== undefined) {
    localStorage.setItem('vv_def_coll_inv', state.settings.def_coll_sort_inverted === '1' ? '1' : '0');
    if (firstDefaultsSync) state.sortInv = state.settings.def_coll_sort_inverted === '1';
  }
  if (state.settings.web_def_card_badge !== undefined) {
    localStorage.setItem('vv_card_badge', state.settings.web_def_card_badge);
    state.cardBadge = state.settings.web_def_card_badge || 'none';
  }
  if (state.settings.def_wish_filter_mask !== undefined) {
    localStorage.setItem('vv_def_wish_mask', state.settings.def_wish_filter_mask);
    if (firstDefaultsSync) state.wishFilterMask = Number(state.settings.def_wish_filter_mask) || 31;
  }
  if (state.settings.web_def_wish_sort !== undefined) {
    localStorage.setItem('vv_def_wish_sort', state.settings.web_def_wish_sort);
    if (firstDefaultsSync) state.wishSortBy = state.settings.web_def_wish_sort || 'priority';
  }
  if (state.settings.def_wish_sort_inverted !== undefined) {
    localStorage.setItem('vv_def_wish_inv', state.settings.def_wish_sort_inverted === '1' ? '1' : '0');
    if (firstDefaultsSync) state.wishSortInv = state.settings.def_wish_sort_inverted === '1';
  }
  state._defaultsSynced = true;

  if (!state.dispDirty) {
    state.dispDraft = {
      units: JSON.parse(JSON.stringify(state.storageUnits)),
      shelves: JSON.parse(JSON.stringify(state.storageShelves)),
      items: JSON.parse(JSON.stringify(state.storageItems))
    };
  }

  const playMap = {};
  (state.allPlays.length ? state.allPlays : state.plays).forEach(p => {
    if (!playMap[p.vinyl_id]) playMap[p.vinyl_id] = { count: 0, last: '' };
    playMap[p.vinyl_id].count++;
    if (p.played_at > playMap[p.vinyl_id].last) playMap[p.vinyl_id].last = p.played_at;
  });
  (state.allVinyls || []).forEach(v => {
    v.play_count = playMap[v.id]?.count || 0;
    v.last_played = playMap[v.id]?.last || '';
  });
  state.vinyls.forEach(v => {
    v.play_count = playMap[v.id]?.count || 0;
    v.last_played = playMap[v.id]?.last || '';
  });
}

function applyHiddenVisibility() {
  if (state.demoMode || state.isDemo) {
    if (!state.allVinyls.length && state.vinyls.length) state.allVinyls = state.vinyls;
    if (!state.allPlays.length && state.plays.length) state.allPlays = state.plays;
    if (!state.allStorageItems.length && state.storageItems.length) state.allStorageItems = state.storageItems;
  }
  const rawV = state.allVinyls || [];
  const rawP = state.allPlays || [];
  const rawS = state.allStorageItems || [];
  state.vinyls = state.showHidden ? rawV : rawV.filter(v => !v.is_hidden);
  const visIds = new Set(state.vinyls.map(v => v.id));
  state.plays = state.showHidden ? rawP : rawP.filter(p => visIds.has(p.vinyl_id));
  state.storageItems = state.showHidden ? rawS : rawS.filter(it => visIds.has(it.vinyl_id));
  if (state.selectedVinylId && !visIds.has(state.selectedVinylId)) state.selectedVinylId = 0;
  if (state.selectedArtist) {
    const hasArt = state.vinyls.some(v => splitArtists(v.artist).some(a => a.toLowerCase() === state.selectedArtist.toLowerCase()));
    if (!hasArt) state.selectedArtist = '';
  }
  const btn = document.getElementById('btn-sb-hidden');
  if (btn) {
    btn.textContent = state.showHidden ? '🔓' : '🔒';
    btn.title = state.showHidden ? 'Ocultar vinilos ocultos' : 'Mostrar vinilos ocultos';
    btn.style.background = state.showHidden ? 'var(--amber)' : '';
    btn.style.color = state.showHidden ? '#0b0e14' : '';
    btn.style.borderColor = state.showHidden ? 'var(--amber)' : '';
  }
}

async function reloadTables(tables) {
  if (!state.user || !sb || state.isDemo) return;
  const set = new Set(tables);
  const jobs = [];
  const fetchMap = {
    vinyls:            () => sb.from('vinyls').select('*').order('id').then(r => { state.allVinyls = r.data || []; }),
    plays:             () => sb.from('plays').select('*').order('played_at', { ascending: true }).then(r => { state.allPlays = r.data || []; }),
    play_devices:      () => sb.from('play_devices').select('*').then(r => { state.playDevices = r.data || []; }),
    turntables:        () => sb.from('turntables').select('*').order('id').then(r => { state.turntables = r.data || []; }),
    stylus_history:    () => sb.from('stylus_history').select('*').order('installed_at', { ascending: false }).then(r => { state.stylusHistory = r.data || []; }),
    price_history:     () => sb.from('price_history').select('*').order('recorded_at', { ascending: true }).then(r => { state.priceHistory = r.data || []; }),
    tag_categories:    () => sb.from('tag_categories').select('*').order('name').then(r => { state.tagCategories = r.data || []; }),
    tag_values:        () => sb.from('tag_values').select('*').order('value').then(r => { state.tagValues = r.data || []; }),
    vinyl_tag_links:   () => sb.from('vinyl_tag_links').select('*').then(r => { state.vinylTagLinks = r.data || []; }),
    custom_tags:       () => sb.from('custom_tags').select('*').order('name').then(r => { state.customTags = r.data || []; }),
    vinyl_custom_tags: () => sb.from('vinyl_custom_tags').select('*').then(r => { state.vinylCustomTags = r.data || []; }),
    artist_images:     () => sb.from('artist_images').select('*').then(r => {
      state.artistImages = {};
      (r.data || []).forEach(x => { state.artistImages[x.artist_name.toLowerCase()] = x.image_path; });
    }),
    storage_units:     () => sb.from('storage_units').select('*').order('sort_order').then(r => { state.storageUnits = r.data || []; }),
    storage_shelves:   () => sb.from('storage_shelves').select('*').order('sort_order').then(r => { state.storageShelves = r.data || []; }),
    storage_items:     () => sb.from('storage_items').select('*').order('position').then(r => { state.allStorageItems = r.data || []; }),
    app_settings:      () => sb.from('app_settings').select('*').then(r => {
      state.settings = {};
      (r.data || []).forEach(x => { state.settings[x.key] = x.val; });
    }),
    access_requests:   () => state.isAdmin ? sb.from('access_requests').select('*').order('created_at', { ascending: false }).then(r => { state.accessRequests = r.data || []; }) : Promise.resolve(),
    feedback_reports:  () => state.isAdmin ? sb.from('feedback_reports').select('*').order('created_at', { ascending: false }).then(r => { state.feedbackReports = r.data || []; }) : Promise.resolve()
  };

  set.forEach(t => { if (fetchMap[t]) jobs.push(fetchMap[t]()); });
  if (jobs.length === 0) return;
  try {
    await Promise.all(jobs);
  } catch (_) {}

  if (set.has('vinyls') || set.has('plays') || set.has('storage_items')) {
    applyHiddenVisibility();
  }
  applySyncedSettingsAndDerived();
  checkNowPlayingFromHistory();
  renderAll();

  if (set.has('vinyls') || set.has('artist_images')) {
    const paths = [];
    if (set.has('vinyls')) state.allVinyls.forEach(v => { if (v.cover_image) paths.push(v.cover_image); });
    if (set.has('artist_images')) Object.values(state.artistImages).forEach(p => { if (p) paths.push(p); });
    const changed = await hydrateCoverUrls(paths);
    if (changed) renderAll();
  }
}

/* ==================== DATA LOADING (ALL 17 TABLES) ==================== */
async function loadAllData(isLocalMutation = true) {
  if (isLocalMutation) bumpSyncRev();
  let vRes, pRes, pdRes, ttRes, shRes, phRes, tcRes, tvRes, vtlRes, ctRes, vctRes, aiRes, suRes, ssRes, siRes, stRes;
  try {
    [
      vRes, pRes, pdRes, ttRes, shRes, phRes,
      tcRes, tvRes, vtlRes, ctRes, vctRes,
      aiRes, suRes, ssRes, siRes, stRes
    ] = await Promise.all([
      sb.from('vinyls').select('*').order('id'),
      sb.from('plays').select('*').order('played_at', { ascending: true }),
      sb.from('play_devices').select('*'),
      sb.from('turntables').select('*').order('id'),
      sb.from('stylus_history').select('*').order('installed_at', { ascending: false }),
      sb.from('price_history').select('*').order('recorded_at', { ascending: true }),
      sb.from('tag_categories').select('*').order('name'),
      sb.from('tag_values').select('*').order('value'),
      sb.from('vinyl_tag_links').select('*'),
      sb.from('custom_tags').select('*').order('name'),
      sb.from('vinyl_custom_tags').select('*'),
      sb.from('artist_images').select('*'),
      sb.from('storage_units').select('*').order('sort_order'),
      sb.from('storage_shelves').select('*').order('sort_order'),
      sb.from('storage_items').select('*').order('position'),
      sb.from('app_settings').select('*')
    ]);
  } catch (_) {
    applySyncedSettingsAndDerived();
    checkNowPlayingFromHistory();
    renderAll();
    return;
  }

  if (!vRes.error && Array.isArray(vRes.data)) state.allVinyls = vRes.data;
  if (!pRes.error && Array.isArray(pRes.data)) state.allPlays = pRes.data;
  if (!pdRes.error && Array.isArray(pdRes.data)) state.playDevices = pdRes.data;
  if (!ttRes.error && Array.isArray(ttRes.data)) state.turntables = ttRes.data;
  if (!shRes.error && Array.isArray(shRes.data)) state.stylusHistory = shRes.data;
  if (!phRes.error && Array.isArray(phRes.data)) state.priceHistory = phRes.data;
  if (!tcRes.error && Array.isArray(tcRes.data)) state.tagCategories = tcRes.data;
  if (!tvRes.error && Array.isArray(tvRes.data)) state.tagValues = tvRes.data;
  if (!vtlRes.error && Array.isArray(vtlRes.data)) state.vinylTagLinks = vtlRes.data;
  if (!ctRes.error && Array.isArray(ctRes.data)) state.customTags = ctRes.data;
  if (!vctRes.error && Array.isArray(vctRes.data)) state.vinylCustomTags = vctRes.data;
  if (!aiRes.error && Array.isArray(aiRes.data)) {
    state.artistImages = {};
    aiRes.data.forEach(r => { state.artistImages[r.artist_name.toLowerCase()] = r.image_path; });
  }
  if (!suRes.error && Array.isArray(suRes.data)) state.storageUnits = suRes.data;
  if (!ssRes.error && Array.isArray(ssRes.data)) state.storageShelves = ssRes.data;
  if (!siRes.error && Array.isArray(siRes.data)) state.allStorageItems = siRes.data;
  if (!stRes.error && Array.isArray(stRes.data)) {
    state.settings = {};
    stRes.data.forEach(r => { state.settings[r.key] = r.val; });
  }
  applyHiddenVisibility();

  if (state.isAdmin) {
    const [arRes, fbRes] = await Promise.all([
      sb.from('access_requests').select('*').order('created_at', { ascending: false }),
      sb.from('feedback_reports').select('*').order('created_at', { ascending: false })
    ]);
    if (!arRes.error && Array.isArray(arRes.data)) state.accessRequests = arRes.data;
    if (!fbRes.error && Array.isArray(fbRes.data)) state.feedbackReports = fbRes.data;
  }

  // Calcular derivados (play_count, last_played, ajustes) y pintar ANTES de hidratar portadas
  applySyncedSettingsAndDerived();
  checkNowPlayingFromHistory();
  renderAll();

  // Hidratar portadas desde Cache Storage persistente (0 bytes de Egress en recargas)
  const coverPaths = [];
  state.allVinyls.forEach(v => { if (v.cover_image) coverPaths.push(v.cover_image); });
  Object.values(state.artistImages).forEach(p => { if (p) coverPaths.push(p); });
  const coversUpdated = await hydrateCoverUrls(coverPaths);
  if (coversUpdated) renderAll();
}

function checkNowPlayingFromHistory() {
  if (state.plays.length === 0) {
    state.np.active = false;
    state.fsOpen = false;
    renderFullscreenPlayer();
    return;
  }
  const last = state.plays[state.plays.length - 1];
  const v = state.vinyls.find(x => x.id === last.vinyl_id);
  if (!v) {
    state.np.active = false;
    state.fsOpen = false;
    renderFullscreenPlayer();
    return;
  }
  const t = new Date(last.played_at.replace(' ', 'T')).getTime();
  const durSec = (v.duration_minutes > 0 ? v.duration_minutes : 40) * 60;
  const elapsed = (Date.now() - t) / 1000;
  if (elapsed >= 0 && elapsed < durSec) {
    const sameTrack = state.np.active && state.np.vinylId === v.id;
    state.np = {
      active: true,
      paused: sameTrack ? state.np.paused : false,
      collapsed: sameTrack ? state.np.collapsed : false,
      vinylId: v.id,
      startMs: Date.now() - elapsed * 1000,
      elapsedBeforePause: sameTrack && state.np.paused ? state.np.elapsedBeforePause : 0,
      durSec
    };
  } else {
    state.np.active = false;
    state.fsOpen = false;
    renderFullscreenPlayer();
  }
}

function npElapsed() {
  if (!state.np.active) return 0;
  if (state.np.paused) return state.np.elapsedBeforePause;
  return state.np.elapsedBeforePause + (Date.now() - state.np.startMs) / 1000;
}

async function registerPlay(vinylId, customDate = null, deviceId = null, notes = '') {
  const v = state.vinyls.find(x => x.id === vinylId);
  if (!v) return;
  const playedAt = customDate || nowISO();
  const primaryTt = deviceId ?? (state.turntables.find(t => t.device_type === 0 && t.is_primary && t.status === 0)?.id || 0);
  const { data, error } = await sb.from('plays').insert({
    vinyl_id: vinylId, played_at: playedAt, turntable_id: primaryTt, rating: 0, notes
  }).select().single();
  if (error) { showToast('Error al registrar escucha: ' + error.message); return; }

  // Also link all active tracking other devices
  const activeTrackDevs = state.turntables.filter(t => t.device_type !== 0 && t.status === 0 && t.track_hours);
  if (data && activeTrackDevs.length) {
    await sb.from('play_devices').insert(activeTrackDevs.map(d => ({ play_id: data.id, device_id: d.id })));
  }

  if (!customDate) {
    state.np = { active: true, paused: false, collapsed: false, vinylId, startMs: Date.now(), elapsedBeforePause: 0, durSec: (v.duration_minutes || 40) * 60 };
    state.actIdx = 0;
  }
  showToast(`Escucha registrada: ${v.title}`);
  await loadAllData();
}

/* ==================== SIDEBAR & ACTIVITY ==================== */
const NAV_ICONS = {
  collection: '<svg class="nav-icon" viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg>',
  wishlist: '<svg class="nav-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5L21.5 12L12 21.5L2.5 12L12 2.5ZM12 9.2a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 1 0 0-5.6Z"/></svg>',
  devices: '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="12" r="7.5"/><circle cx="10.5" cy="12" r="2.2" fill="currentColor"/><path d="M19.5 5.5v6.5l-3 3"/></svg>',
  artists: '<svg class="nav-icon" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4.2"/><path d="M4.5 20.5c0-3.8 3.4-6.5 7.5-6.5s7.5 2.7 7.5 6.5z"/></svg>',
  display: '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="15" rx="1.5"/><path d="M9 4.5v15M15 4.5v15M3 12h18"/></svg>',
  tracking: '<svg class="nav-icon" viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="9" width="2.4" height="6" rx="1.2"/><rect x="7.3" y="5" width="2.4" height="14" rx="1.2"/><rect x="11.6" y="7" width="2.4" height="10" rx="1.2"/><rect x="15.9" y="4" width="2.4" height="16" rx="1.2"/><rect x="20.2" y="8" width="2.4" height="8" rx="1.2"/></svg>',
  stats: '<svg class="nav-icon" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="13" width="4" height="7" rx="1"/><rect x="10" y="9" width="4" height="11" rx="1"/><rect x="16" y="4" width="4" height="16" rx="1"/></svg>',
  settings: '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M4 8h16M4 16h16"/><circle cx="9" cy="8" r="2.4" fill="currentColor"/><circle cx="15" cy="16" r="2.4" fill="currentColor"/></svg>'
};

function renderSidebar() {
  const wishCnt = state.vinyls.filter(v => v.status === 4).length;
  const collCnt = state.vinyls.length - wishCnt;
  const inColl = state.vinyls.filter(v => v.status === 0);
  const artistsSet = new Set(inColl.map(v => (v.artist || '').trim().toLowerCase()).filter(Boolean));
  const valColl = inColl.reduce((s, v) => s + Number(v.current_price || 0), 0);

  const items = [
    ['collection', 'Colección', collCnt],
    ['wishlist', 'Wishlist', wishCnt],
    ['devices', 'Dispositivos', state.turntables.filter(t => t.status === 0).length],
    ['artists', 'Artistas', artistsSet.size],
    ['display', 'Expositor', (state.dispDraft?.items || state.storageItems).length],
    ['tracking', 'Audiciones', state.plays.length],
    ['stats', 'Estadísticas', ''],
    ['settings', 'Ajustes y Datos', state.isAdmin ? state.accessRequests.filter(r => r.status === 'pending').length || '' : '']
  ];

  const nav = document.getElementById('sb-nav');
  nav.innerHTML = items.map(([id, lbl, b]) => `
    <button class="nav-item ${state.page === id ? 'active' : ''}" data-page="${id}">
      <span class="nav-left">${NAV_ICONS[id] || ''}<span>${lbl}</span></span>
      ${b !== '' ? `<span class="nav-badge">${b}</span>` : ''}
    </button>
  `).join('');
  nav.querySelectorAll('.nav-item').forEach(btn => {
    btn.onclick = () => {
      state.page = btn.dataset.page;
      if (state.page === 'display') { state.selectedUnitId = null; state.selectedShelfId = null; }
      if (state.page === 'devices') { state.selectedDeviceId = null; }
      document.getElementById('sidebar').classList.remove('open');
      renderAll();
    };
  });

  document.getElementById('sb-stats-line').textContent = `${inColl.length} en colección · ${artistsSet.size} artistas`;
  document.getElementById('sb-stats-val').textContent = `Valor activo: ${fmtMoney(valColl)}`;
  renderActivityPanel();
}

function renderActivityPanel() {
  const wrap = document.getElementById('sb-activity-wrap');
  const box = document.getElementById('sb-activity');
  const cards = [];
  if (state.np.active && npElapsed() < state.np.durSec) cards.push('np');
  else state.np.active = false;
  if (state.demoMode) cards.push('demo');
  const wy = wrappedActiveYear();
  if (wy > 0) cards.push('wrapped');

  if (cards.length === 0) { wrap.classList.add('hidden'); return; }
  wrap.classList.remove('hidden');
  if (state.actIdx >= cards.length) state.actIdx = 0;

  let html = '';
  if (cards.length > 1) {
    html += `<div class="act-hdr">
      <span>ACTIVIDAD (${state.actIdx + 1}/${cards.length})</span>
      <div class="act-nav">
        <button id="act-prev">&lt;</button>
        <button id="act-next">&gt;</button>
      </div>
    </div>`;
  }

  const cur = cards[state.actIdx];
  if (cur === 'np') {
    const v = state.vinyls.find(x => x.id === state.np.vinylId);
    const el = npElapsed();
    const pct = Math.min(100, (el / state.np.durSec) * 100);
    if (state.np.collapsed) {
      html += `<div class="np-mini" id="np-expand-mini">
        <span class="dot-pulse" style="flex:none"></span>
        <span>${esc(v?.title || 'Vinilo')}</span>
        <strong style="color:var(--spotify)">+</strong>
      </div>`;
    } else {
      const cu = coverUrl(v?.cover_image);
      html += `<div class="np-card">
        <div class="np-top">
          <div class="np-live"><span class="dot-pulse"></span>REPRODUCIENDO AHORA</div>
          <button id="np-min" style="color:#9ca3af;font-weight:700">×</button>
        </div>
        <div class="np-body">
          <div class="np-disc ${state.np.paused ? 'paused' : ''}">${cu ? `<img src="${cu}" />` : ''}</div>
          <div class="np-info">
            <div class="np-title">${esc(v?.title || '')}</div>
            <div class="np-artist">${esc(v?.artist || '')}</div>
          </div>
        </div>
        <div class="np-bar"><div class="np-bar-fill" id="np-bar-fill" style="width:${pct}%"></div></div>
        <div class="np-times"><span id="np-el">${fmtMMSS(el)}</span><span>${fmtMMSS(state.np.durSec)}</span></div>
        <div class="np-btns">
          <button id="np-toggle" class="btn btn-sm ${state.np.paused ? 'btn-green' : ''}">${state.np.paused ? 'Reanudar' : 'Pausar'}</button>
          <button id="np-detail" class="btn btn-sm">Ver Ficha</button>
        </div>
        <button id="np-fs" class="btn btn-sm btn-full" style="color:var(--spotify);background:#1b1e28">Ampliar Reproductor</button>
      </div>`;
    }
  } else if (cur === 'demo') {
    html += `<div style="background:linear-gradient(155deg,rgba(6,182,212,.18),rgba(14,18,28,.95));border:1px solid var(--accent);border-radius:11px;padding:12px">
      <div style="font-size:10.5px;font-weight:800;color:var(--accent);letter-spacing:.06em;margin-bottom:5px">MODO DEMO</div>
      <p style="font-size:11.5px;color:var(--text-sec);line-height:1.4;margin-bottom:10px">Estás viendo una colección de ejemplo. Los cambios no se guardan al recargar.</p>
      <div style="display:flex;flex-direction:column;gap:6px">
        <button id="demo-go-login" class="btn btn-xs btn-primary btn-full" style="justify-content:center">Iniciar Sesión</button>
        <button id="demo-go-req" class="btn btn-xs btn-full" style="justify-content:center">Solicitar Acceso</button>
      </div>
    </div>`;
  } else if (cur === 'wrapped') {
    html += `<div class="wr-card">
      <h4>VINYL WRAPPED ${wy}</h4>
      <p>Tu resumen anual de vinilos, artistas, hábitos e inversión listo para descargar en PNG.</p>
      <button id="btn-open-wrapped" class="btn btn-sm btn-green btn-full">Abrir mi Wrapped</button>
    </div>`;
  }

  box.innerHTML = html;
  const prev = document.getElementById('act-prev');
  const next = document.getElementById('act-next');
  if (prev) prev.onclick = () => { state.actIdx = (state.actIdx - 1 + cards.length) % cards.length; renderActivityPanel(); };
  if (next) next.onclick = () => { state.actIdx = (state.actIdx + 1) % cards.length; renderActivityPanel(); };
  const minBtn = document.getElementById('np-min');
  if (minBtn) minBtn.onclick = () => { state.np.collapsed = true; renderActivityPanel(); };
  const expMini = document.getElementById('np-expand-mini');
  if (expMini) expMini.onclick = () => { state.np.collapsed = false; renderActivityPanel(); };
  const tog = document.getElementById('np-toggle');
  if (tog) tog.onclick = togglePauseNowPlaying;
  const det = document.getElementById('np-detail');
  if (det) det.onclick = () => openVinylDetailModal(state.np.vinylId);
  const fs = document.getElementById('np-fs');
  if (fs) fs.onclick = () => { state.fsOpen = true; renderFullscreenPlayer(); };
  const wrBtn = document.getElementById('btn-open-wrapped');
  if (wrBtn) wrBtn.onclick = () => openWrappedModal(wy);
  const exitDemoTo = (openReq) => {
    state.demoMode = false;
    state.user = null;
    state.isAdmin = false;
    state.dispDraft = null;
    state.dispDirty = false;
    sb = makeClient(true);
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('auth-screen').classList.remove('hidden');
    document.getElementById(openReq ? 'tab-request' : 'tab-login')?.click();
  };
  const dLog = document.getElementById('demo-go-login');
  if (dLog) dLog.onclick = () => exitDemoTo(false);
  const dReq = document.getElementById('demo-go-req');
  if (dReq) dReq.onclick = () => exitDemoTo(true);
}

function togglePauseNowPlaying() {
  if (state.np.paused) {
    state.np.paused = false;
    state.np.startMs = Date.now();
  } else {
    state.np.elapsedBeforePause = npElapsed();
    state.np.paused = true;
  }
  renderActivityPanel();
  if (state.fsOpen) renderFullscreenPlayer();
}

/* ==================== ROUTER ==================== */
function renderAll() {
  destroyCharts();
  applyBasicMode();
  renderSidebar();
  const root = document.getElementById('page-content');
  const titles = {
    collection: 'Colección', wishlist: 'Wishlist', devices: 'Dispositivos',
    artists: 'Artistas', display: 'Expositor', tracking: 'Audiciones',
    stats: 'Estadísticas', settings: 'Ajustes y Datos'
  };
  document.getElementById('topbar-title').textContent = titles[state.page] || 'Vinyl Vault';

  if (state.page === 'collection') renderCollection(root, false);
  else if (state.page === 'wishlist') renderCollection(root, true);
  else if (state.page === 'devices') renderDevices(root);
  else if (state.page === 'artists') renderArtists(root);
  else if (state.page === 'display') renderDisplay(root);
  else if (state.page === 'tracking') renderTracking(root);
  else if (state.page === 'stats') renderStats(root);
  else if (state.page === 'settings') renderSettings(root);
}

/* ==================== COLECCIÓN & WISHLIST ==================== */
function vinylMissingKeyData(v) {
  if (!v) return '';
  if (v.status === 4) {
    if (v.is_fictional) return '';
    return !(v.current_price > 0) ? 'Falta precio estimado' : '';
  }
  if (!(v.purchase_price > 0)) return 'Falta precio de compra';
  if (!v.purchase_date) return 'Falta fecha de compra';
  if (v.status === 0 && !v.receive_date) return 'Falta fecha de recepción';
  if (!(v.year > 0)) return 'Falta año';
  return '';
}

async function markVinylReceived(vid) {
  await sb.from('vinyls').update({ status: 0, receive_date: todayYMD() }).eq('id', vid);
  showToast('Vinilo marcado como En colección');
  await loadAllData();
}

const FORMAT_FILTER_ITEMS = ['12" LP', '7" Single', '10" EP', 'Box Set', 'Otro'];

function matchFormatBit(fmt) {
  const f = (fmt || '').toLowerCase();
  if (f.includes('12"') || f.includes('2xlp') || f.includes('3xlp') || f === 'lp') return 0;
  if (f.includes('7"')) return 1;
  if (f.includes('10"')) return 2;
  if (f.includes('box')) return 3;
  return 4;
}

function getCardBadgeText(v) {
  const b = state.cardBadge;
  if (!b || b === 'none') return '';
  if (b === 'status') return STATUS_LABELS[v.status] || '';
  if (b === 'purchase_date') return v.purchase_date || '';
  if (b === 'receive_date') return v.receive_date || '';
  if (b === 'year') return v.release_date || (v.year ? String(v.year) : '');
  if (b === 'purchase_price') return v.purchase_price > 0 ? fmtMoney(v.purchase_price) : '';
  if (b === 'current_price') return v.current_price > 0 ? fmtMoney(v.current_price) : '';
  if (b === 'roi') {
    if (!v.purchase_price) return '';
    const d = (v.current_price || 0) - v.purchase_price;
    return `${d >= 0 ? '+' : ''}${fmtMoney(d)}`;
  }
  if (b === 'duration') return v.duration_minutes ? `${v.duration_minutes} min` : '';
  if (b === 'plays') return state.playTimeMode ? fmtDur((v.play_count || 0) * (v.duration_minutes || 40)) : `${v.play_count || 0} plays`;
  if (b === 'last_played') return v.last_played ? v.last_played.slice(0, 10) : 'Nunca';
  if (b === 'cond') return v.cond || '';
  if (b === 'format') return v.format || '';
  if (b === 'speed') return v.speed || '';
  if (b === 'discs') return `${v.discs_count || 1} LP`;
  return '';
}

function formatVinylSpecLine(v) {
  const parts = [];
  if (v.release_date && v.year) parts.push(`${v.release_date} (${v.year})`);
  else if (v.year) parts.push(String(v.year));
  parts.push(v.format || '12" LP');
  parts.push(v.speed || '33 RPM');
  parts.push(v.cond || 'NM');
  if (v.status === 0 || v.status === 1) parts.push(v.is_sealed ? 'Sellado' : 'Abierto');
  if (v.is_hidden) parts.push('🔒 Oculto');
  parts.push(`${v.discs_count || 1} LP (${v.duration_minutes || 40}m)`);
  return parts.join(' · ');
}

function daysInWishlist(v) {
  if (!v || !v.wishlist_date) return null;
  const t = new Date(v.wishlist_date.slice(0, 10) + 'T00:00:00').getTime();
  if (isNaN(t)) return null;
  return Math.max(0, Math.floor((Date.now() - t) / 86400000));
}

function renderInspectorPanel(v) {
  const host = document.getElementById('coll-inspector');
  if (!host) return;
  if (!v) {
    host.innerHTML = `<div style="text-align:center;color:var(--muted);padding:48px 12px;font-size:13px">Selecciona un vinilo para ver su ficha detallada</div>`;
    return;
  }
  const cu = coverUrl(v.cover_image);
  const isW = v.status === 4;
  const isFict = Boolean(v.is_fictional);
  const pr = WISH_PRIO[v.wishlist_priority] || WISH_PRIO[2];
  const wDays = isW ? daysInWishlist(v) : null;
  const vPlays = filterByDate(state.plays.filter(p => p.vinyl_id === v.id), p => p.played_at);
  const vPrices = filterByDate(state.priceHistory.filter(p => p.vinyl_id === v.id), p => p.recorded_at);
  const diff = (v.current_price || 0) - (v.purchase_price || 0);
  const pctRoi = v.purchase_price > 0 ? ((diff / v.purchase_price) * 100).toFixed(1) : null;
  const loc = getVinylLocation(v.id);
  const tagIds = state.vinylTagLinks.filter(l => l.vinyl_id === v.id).map(l => l.value_id);
  const vTags = state.tagValues.filter(tv => tagIds.includes(tv.id));
  const vCustom = state.vinylCustomTags.filter(c => c.vinyl_id === v.id && c.tag_value);

  const specLine = isW
    ? `Edición (${v.year || 2000}) · ${v.format || '12" LP'} · ${v.speed || '33 RPM'} · ${v.discs_count || 1} LP (${v.duration_minutes || 40} min)`
    : formatVinylSpecLine(v);

  const specBox = isW ? `
    <div class="spec-card-6">
      <div class="spec-cell">
        <div class="spec-k">ENTRADA EN WISHLIST</div>
        <div class="spec-v" style="font-size:13px;color:#c084fc">${esc(v.wishlist_date || '-')}</div>
      </div>
      <div class="spec-cell">
        <div class="spec-k">TIEMPO EN WISHLIST</div>
        <div class="spec-v" style="font-size:13px;color:var(--amber)">${wDays !== null ? `${wDays} días en lista` : '-'}</div>
      </div>
      <div class="spec-cell">
        <div class="spec-k">PRECIO ACTUAL / OBJETIVO</div>
        <div class="spec-v" style="font-size:13px;color:var(--green)">${fmtMoney(v.current_price || 0)}${v.desired_price > 0 ? ` <small style="color:var(--amber)">/ ${fmtMoney(v.desired_price)}</small>` : ''}</div>
      </div>
      <div class="spec-cell">
        <div class="spec-k">ESTADO</div>
        <div class="spec-v" style="font-size:13px;color:#c084fc">${isFict ? 'Vinilo Ficticio' : 'En Wishlist'}</div>
      </div>
      <div class="spec-cell">
        <div class="spec-k">PRIORIDAD DE COMPRA</div>
        <div class="spec-v" style="font-size:13px;color:${isFict ? 'var(--muted)' : pr[1]}">${isFict ? 'Ficticio' : pr[0]}</div>
      </div>
      <div class="spec-cell">
        <div class="spec-k">DISPONIBILIDAD</div>
        <div class="spec-v" style="font-size:13px;color:${isFict ? '#c084fc' : (v.is_available === 0 ? 'var(--red)' : (v.is_available === 2 ? '#f97316' : 'var(--green)'))}">${isFict ? (v.alt_version_avail === 1 ? 'Bootleg disponible' : (v.alt_version_avail === 2 ? 'Bootleg fuera de España' : 'No publicado')) : (v.is_available === 0 ? 'Agotado / Reedición' : (v.is_available === 2 ? 'No disp. en España' : 'Disponible'))}${!isFict && v.alt_version_avail ? ` · Otra vers.: ${v.alt_version_avail === 1 ? 'Disp.' : 'Fuera ES'}${v.alt_version_bootleg ? ' (Bootleg)' : ''}` : ''}</div>
      </div>
    </div>
  ` : `
    <div class="spec-card-6">
      <div class="spec-cell">
        <div class="spec-k">FECHA COMPRA (PAGO)</div>
        <div class="spec-v" style="font-size:13px">${esc(v.purchase_date || '-')}</div>
      </div>
      <div class="spec-cell">
        <div class="spec-k">FECHA RECEPCIÓN</div>
        <div class="spec-v" style="font-size:13px">${esc(v.receive_date || '-')}</div>
      </div>
      <div class="spec-cell">
        <div class="spec-k">PRECIO DE COMPRA</div>
        <div class="spec-v" style="font-size:13px">${v.purchase_price > 0 ? fmtMoney(v.purchase_price) : '-'}</div>
      </div>
      <div class="spec-cell">
        <div class="spec-k">PRECIO ACTUAL</div>
        <div class="spec-v" style="font-size:13px;color:var(--green)">${v.current_price > 0 ? fmtMoney(v.current_price) : '-'}</div>
      </div>
      <div class="spec-cell">
        <div class="spec-k">BALANCE / ROI</div>
        <div class="spec-v" style="font-size:13px;color:${diff >= 0 ? 'var(--green)' : 'var(--red)'}">
          ${v.purchase_price > 0 ? `${diff >= 0 ? '+' : ''}${fmtMoney(diff)}${pctRoi ? ` (${pctRoi}%)` : ''}` : '-'}
        </div>
      </div>
      <div class="spec-cell">
        <div class="spec-k">CONSERVACIÓN / USO</div>
        <div class="spec-v" style="font-size:13px">${esc(v.cond || 'NM')} · ${state.playTimeMode ? fmtDur((v.play_count || 0) * (v.duration_minutes || 40)) : `${v.play_count || 0} plays`}</div>
      </div>
    </div>
  `;

  host.innerHTML = `
    <div style="position:relative;text-align:center;margin-bottom:12px">
      <div style="position:relative;display:inline-block;width:190px;height:190px">
        ${cu ? `<img src="${cu}" style="width:190px;height:190px;border-radius:10px;object-fit:cover;background:var(--card)" />`
             : `<div style="width:190px;height:190px;border-radius:10px;background:var(--card);display:grid;place-items:center;font-size:36px;color:var(--muted)">♫</div>`}
        ${isW ? `<div class="v-badge"><span class="dot-pulse" style="animation:none;background:#a855f7"></span>${isFict ? 'Ficticio' : 'Wishlist'}</div>` : ''}
      </div>
      <button id="insp-wide" class="btn btn-xs" style="position:absolute;top:0;right:0;color:var(--accent)">Vista Amplia</button>
    </div>

    <h3 style="font-size:16.5px;font-weight:800;margin-bottom:2px">${esc(v.title)}</h3>
    <div style="margin-bottom:4px"><span class="artist-link" id="insp-art" style="color:var(--accent);font-weight:700;font-size:13.5px">${esc(v.artist || 'Artista')}</span></div>
    <div style="font-size:11.5px;color:var(--muted);margin-bottom:10px">${esc(specLine)}</div>

    <div class="edit-only" style="margin-bottom:10px">
      ${v.status === 0 ? `<button id="insp-play" class="btn btn-primary btn-full">Registrar escucha</button>` : ''}
      ${v.status === 1 ? `<button id="insp-recv" class="btn btn-green btn-full">Marcar como recibido</button>` : ''}
      ${isW && !isFict ? `<button id="insp-buy" class="btn btn-primary btn-full">Comprar</button>` : ''}
    </div>

    ${specBox}

    ${v.custom_details ? `
      <div class="spec" style="margin-bottom:10px">
        <div class="spec-k">PRENSAJE / MATRIZ</div>
        <div style="font-size:12px;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(v.custom_details)}">${esc(v.custom_details)}</div>
      </div>
    ` : ''}

    <div style="font-size:10.5px;color:var(--muted);font-weight:700;margin:10px 0 6px;letter-spacing:.04em">ETIQUETAS Y ATRIBUTOS</div>
    <div style="margin-bottom:8px">
      ${(vTags.length || vCustom.length) ? `
        ${vTags.map(tv => `<span class="tag-out-cyan">${esc(tv.value)}</span>`).join('')}
        ${vCustom.map(vc => { const ct = state.customTags.find(x => x.id === vc.tag_id); return ct ? `<span class="tag-out-green">${esc(ct.name)}: ${esc(vc.tag_value)}</span>` : ''; }).join('')}
      ` : '<span style="font-size:12px;color:var(--muted)">Sin etiquetas asignadas</span>'}
    </div>

    ${loc && !isW ? `<button id="insp-loc" class="loc-box"><div class="lk">UBICACIÓN FÍSICA</div><div class="lv">${esc(loc.label)}</div></button>` : ''}

    <div style="display:flex;justify-content:space-between;align-items:center;margin:10px 0 5px">
      <strong style="font-size:10.5px;color:var(--muted);letter-spacing:.04em">EVOLUCIÓN DE PRECIO</strong>
      <div style="display:flex;gap:5px">
        <button id="insp-flt-p" class="btn btn-xs">${dfLabel()}</button>
        <button id="insp-hist" class="btn btn-xs edit-only" style="color:var(--accent)">Historial</button>
      </div>
    </div>
    <div class="chart-box" style="height:125px;display:grid;place-items:center">
      ${vPrices.length ? `<canvas id="insp-ch-price"></canvas>` : `<span style="font-size:12px;color:var(--muted)">Sin historial de cotización</span>`}
    </div>

    ${!isW ? `
      <div style="display:flex;justify-content:space-between;align-items:center;margin:12px 0 5px">
        <strong style="font-size:10.5px;color:var(--muted);letter-spacing:.04em">CURVA DE AUDICIONES</strong>
        <div style="display:flex;gap:4px">
          <button id="insp-flt-a" class="btn btn-xs">${dfLabel()}</button>
          <button id="insp-pm-0" class="btn btn-xs ${!state.playTimeMode ? 'btn-primary' : ''}">Repros</button>
          <button id="insp-pm-1" class="btn btn-xs ${state.playTimeMode ? 'btn-primary' : ''}">Tiempo</button>
        </div>
      </div>
      <div class="chart-box" style="height:125px;display:grid;place-items:center">
        ${vPlays.length ? `<canvas id="insp-ch-plays"></canvas>` : `<span style="font-size:12px;color:var(--muted)">Sin reproducciones</span>`}
      </div>
    ` : ''}

    <div class="edit-only" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px">
      <button id="insp-edit" class="btn btn-sm">Editar</button>
      <button id="insp-del" class="btn btn-sm btn-danger">Eliminar</button>
    </div>
  `;

  document.getElementById('insp-wide').onclick = () => openVinylDetailModal(v.id);
  const ia = document.getElementById('insp-art');
  if (ia && v.artist) ia.onclick = () => navigateToArtist(v.artist);
  const il = document.getElementById('insp-loc');
  if (il && loc) il.onclick = () => { state.selectedUnitId = loc.unit.id; state.selectedShelfId = loc.shelf?.id || null; state.dispHighlightId = v.id; state.page = 'display'; renderAll(); };
  const ip = document.getElementById('insp-play');
  if (ip) ip.onclick = () => registerPlay(v.id);
  const ir = document.getElementById('insp-recv');
  if (ir) ir.onclick = () => markVinylReceived(v.id);
  const ib = document.getElementById('insp-buy');
  if (ib) ib.onclick = () => openBuyWishlistModal(v);
  const ie = document.getElementById('insp-edit');
  if (ie) ie.onclick = () => openVinylModal(v);
  const ih = document.getElementById('insp-hist');
  if (ih) ih.onclick = () => openPriceHistoryModal(v);
  document.getElementById('insp-flt-p').onclick = () => openDateFilterModal();
  const ifa = document.getElementById('insp-flt-a');
  if (ifa) ifa.onclick = () => openDateFilterModal();
  const ipm0 = document.getElementById('insp-pm-0');
  if (ipm0) ipm0.onclick = () => { state.playTimeMode = false; renderAll(); };
  const ipm1 = document.getElementById('insp-pm-1');
  if (ipm1) ipm1.onclick = () => { state.playTimeMode = true; renderAll(); };
  const idel = document.getElementById('insp-del');
  if (idel) idel.onclick = async () => {
    if (!confirm(`¿Eliminar "${v.title}"?`)) return;
    await sb.from('vinyls').delete().eq('id', v.id);
    state.selectedVinylId = 0;
    showToast('Vinilo eliminado');
    await loadAllData();
  };

  if (vPrices.length) buildPriceEvolutionChart(document.getElementById('insp-ch-price'), vPrices, isW ? Number(v.desired_price || 0) : 0);
  if (!isW && vPlays.length) buildPlayEvolutionChart(document.getElementById('insp-ch-plays'), vPlays, state.playTimeMode);
}

function renderCollection(root, isWishlist) {
  destroyCharts();
  const basePool = state.vinyls.filter(v => isWishlist ? v.status === 4 : v.status !== 4);
  let list = [...basePool];

  if (!isWishlist) {
    list = list.filter(v => (state.collStatusMask & (1 << v.status)) !== 0);
    // Multi-select Format filter
    if (state.formatMask !== 0b11111) {
      list = list.filter(v => (state.formatMask & (1 << matchFormatBit(v.format))) !== 0);
    }
    // Unplayed / days since last play filter (exact desktop logic)
    if (state.unplayedFilter > 0) {
      const nowMs = Date.now();
      const daysThresh = [0, 30, 90, 180][state.unplayedFilter] || 0;
      list = list.filter(v => {
        if (state.unplayedFilter === 4) return (v.play_count || 0) === 0;
        if (!v.last_played) return true;
        const diffDays = (nowMs - new Date(v.last_played.replace(' ', 'T')).getTime()) / 86400000;
        return diffDays >= daysThresh;
      });
    }
  } else {
    const normWMask = (m) => {
      if (!m) return 31;
      if (m & 128) return (m & 127) ? (m & 255) : 31;
      if (m === 31) return 31;
      let t = m & 3, av = m & 28, alt = m & 96, out = 0;
      if (t && t !== 3) out |= t;
      if (av && av !== 28) out |= av;
      out |= alt;
      return out ? (128 | out) : 31;
    };
    state.wishFilterMask = normWMask(state.wishFilterMask);
    const wm = state.wishFilterMask;
    if (wm & 128) {
      const rawT = wm & 3, rawA = wm & 28, altBits = wm & 96;
      const tBits = rawT || 3, aBits = rawA || 28;
      list = list.filter(v => {
        const isFict = Boolean(v.is_fictional);
        if (isFict) {
          if (!(tBits & 2)) return false;
          const alt = Number(v.alt_version_avail || 0);
          if (altBits & 64) {
            if (alt <= 0) return false;
            if (aBits === 28) return true;
            const altBit = alt === 1 ? 4 : 8;
            return (aBits & altBit) !== 0;
          }
          if (altBits & 32) return false;
          if (rawT === 2) return true;
          return aBits === 28;
        }
        if (!(tBits & 1)) return false;
        const av = v.is_available === 0 ? 0 : (v.is_available === 2 ? 2 : 1);
        const alt = Number(v.alt_version_avail || 0);
        const boot = Boolean(v.alt_version_bootleg);
        if (aBits === 28) {
          if (altBits & 32) return alt > 0 && !boot;
          if (altBits & 64) return alt > 0;
          return true;
        }
        const vBit = av === 1 ? 4 : (av === 2 ? 8 : 16);
        if (aBits & vBit) return true;
        if (altBits !== 0 && alt > 0) {
          const allowAlt = (altBits & 64) ? true : !boot;
          if (allowAlt) {
            const altBit = alt === 1 ? 4 : 8;
            if (aBits & altBit) return true;
          }
        }
        return false;
      });
    }
  }
  // Multi-select Tag filter works on BOTH Colección and Wishlist (OR within category, AND across categories)
  if (state.tagFilterSet.size > 0) {
    const byCat = {};
    state.tagFilterSet.forEach(tvId => {
      const tv = state.tagValues.find(x => x.id === tvId);
      if (!tv) return;
      if (!byCat[tv.category_id]) byCat[tv.category_id] = [];
      byCat[tv.category_id].push(tvId);
    });
    const catGroups = Object.values(byCat);
    list = list.filter(v => {
      const vTids = new Set(state.vinylTagLinks.filter(l => l.vinyl_id === v.id).map(l => l.value_id));
      return catGroups.every(group => group.some(id => vTids.has(id)));
    });
  }
  if (!isWishlist && state.missingInfoFilter) {
    list = list.filter(v => vinylMissingKeyData(v) !== '');
  }

  const q = (isWishlist ? state.wishSearch : state.search).trim().toLowerCase();
  if (q) {
    list = list.filter(v =>
      (v.title || '').toLowerCase().includes(q) ||
      (v.artist || '').toLowerCase().includes(q) ||
      (v.custom_details || '').toLowerCase().includes(q)
    );
  }

  const sbKey = isWishlist ? state.wishSortBy : state.sortBy;
  const inv = isWishlist ? state.wishSortInv : state.sortInv;
  const condScore = (c) => ({ M: 6, NM: 5, 'VG+': 4, VG: 3, 'G+': 2, G: 1 }[c] || 0);
  list.sort((a, b) => {
    // In Wishlist, fictional vinyls always appear at the end (exact desktop behavior)
    if (isWishlist) {
      const af = Boolean(a.is_fictional), bf = Boolean(b.is_fictional);
      if (!af && bf) return -1;
      if (af && !bf) return 1;
    }
    let r = 0;
    if (sbKey === 'price') r = (b.current_price || 0) - (a.current_price || 0);
    else if (sbKey === 'purchase_price') r = (b.purchase_price || 0) - (a.purchase_price || 0);
    else if (sbKey === 'roi') r = ((b.current_price || 0) - (b.purchase_price || 0)) - ((a.current_price || 0) - (a.purchase_price || 0));
    else if (sbKey === 'plays') r = (b.play_count || 0) - (a.play_count || 0);
    else if (sbKey === 'play_time') r = ((b.play_count || 0) * (b.duration_minutes || 40)) - ((a.play_count || 0) * (a.duration_minutes || 40));
    else if (sbKey === 'year') r = (b.release_date || String(b.year || '')).localeCompare(a.release_date || String(a.year || ''));
    else if (sbKey === 'duration') r = (b.duration_minutes || 0) - (a.duration_minutes || 0);
    else if (sbKey === 'status') r = (a.status || 0) - (b.status || 0);
    else if (sbKey === 'format') r = (a.format || '').localeCompare(b.format || '');
    else if (sbKey === 'cond') r = condScore(b.cond) - condScore(a.cond);
    else if (sbKey === 'last_played') r = (b.last_played || '').localeCompare(a.last_played || '');
    else if (sbKey === 'purchase_date') r = (b.purchase_date || '').localeCompare(a.purchase_date || '');
    else if (sbKey === 'receive_date') r = (b.receive_date || '').localeCompare(a.receive_date || '');
    else if (sbKey === 'wishlist_date') r = (b.wishlist_date || '').localeCompare(a.wishlist_date || '');
    else if (sbKey === 'artist') r = (a.artist || '').localeCompare(b.artist || '');
    else if (sbKey === 'priority') r = (b.wishlist_priority || 0) - (a.wishlist_priority || 0);
    else if (sbKey === 'desired_price') r = (b.desired_price || 0) - (a.desired_price || 0);
    else r = (a.title || '').localeCompare(b.title || '');
    return inv ? -r : r;
  });

  if (!list.some(v => v.id === state.selectedVinylId)) {
    state.selectedVinylId = list[0]?.id || 0;
  }
  const selVinyl = list.find(v => v.id === state.selectedVinylId) || null;

  const stCounts = [0, 1, 2, 3].map(st => basePool.filter(v => v.status === st).length);
  const allCollMask = 0b1111;
  const normCollMask = (1 << 0) | (1 << 1);
  const isAllColl = (state.collStatusMask & allCollMask) === allCollMask;
  const isNormColl = state.collStatusMask === normCollMask;

  const wmCur = state.wishFilterMask || 31;
  const wCustom = (wmCur & 128) !== 0;
  const wIsAll = !wCustom;
  const wAllCnt = isWishlist ? basePool.length : 0;
  const wRealCnt = isWishlist ? basePool.filter(v => !v.is_fictional).length : 0;
  const wFictCnt = isWishlist ? basePool.filter(v => Boolean(v.is_fictional)).length : 0;
  const wDispCnt = isWishlist ? basePool.filter(v => !v.is_fictional && (v.is_available === 1 || v.is_available === undefined || v.is_available === null)).length : 0;
  const wFesCnt = isWishlist ? basePool.filter(v => !v.is_fictional && v.is_available === 2).length : 0;
  const wNoDispCnt = isWishlist ? basePool.filter(v => !v.is_fictional && v.is_available === 0).length : 0;

  const statusPills = isWishlist ? `
    <div class="pills">
      <button class="pill pill-cyan ${wIsAll ? 'active' : ''}" id="btn-w-all">Todos (${wAllCnt})</button>
      <span class="pill-sep"></span>
      <button class="pill pill-blue ${wCustom && (wmCur & 1) ? 'active' : ''}" data-wtbit="1">Reales (${wRealCnt})</button>
      <button class="pill pill-purple ${wCustom && (wmCur & 2) ? 'active' : ''}" data-wtbit="2">Ficticios (${wFictCnt})</button>
      <span class="pill-sep"></span>
      <button class="pill pill-green ${wCustom && (wmCur & 4) ? 'active' : ''}" data-wabit="4">Disponibles (${wDispCnt})</button>
      <button class="pill pill-amber ${wCustom && (wmCur & 8) ? 'active' : ''}" data-wabit="8">Fuera de España (${wFesCnt})</button>
      <button class="pill pill-red ${wCustom && (wmCur & 16) ? 'active' : ''}" data-wabit="16">No disponibles (${wNoDispCnt})</button>
      <span class="pill-sep"></span>
      <button class="pill pill-green ${wCustom && (wmCur & 32) ? 'active' : ''}" data-waltbit="32">Otra versión</button>
      <button class="pill pill-purple ${wCustom && (wmCur & 64) ? 'active' : ''}" data-waltbit="64">Otra versión + Bootleg</button>
    </div>` : `
    <div class="pills">
      <button class="pill ${isNormColl ? 'active' : ''}" id="btn-st-norm">Normal: Activos</button>
      <button class="pill ${isAllColl ? 'active' : ''}" id="btn-st-all">Todos (${basePool.length})</button>
      <button class="pill pill-green ${(state.collStatusMask & (1 << 0)) ? 'active' : ''}" data-cbit="0">En colección (${stCounts[0]})</button>
      <button class="pill pill-amber ${(state.collStatusMask & (1 << 1)) ? 'active' : ''}" data-cbit="1">Pendientes (${stCounts[1]})</button>
      <button class="pill pill-blue ${(state.collStatusMask & (1 << 2)) ? 'active' : ''}" data-cbit="2">Vendidos (${stCounts[2]})</button>
      <button class="pill pill-red ${(state.collStatusMask & (1 << 3)) ? 'active' : ''}" data-cbit="3">Cancelados (${stCounts[3]})</button>
      <button class="pill pill-amber ${state.missingInfoFilter ? 'active' : ''} edit-only" id="btn-miss-flt">⚠ Falta info</button>
    </div>`;

  const fmtCnt = FORMAT_FILTER_ITEMS.filter((_, i) => (state.formatMask & (1 << i)) !== 0).length;
  const fmtLbl = fmtCnt === 5 ? 'Formato: Todos' : `Formato (${fmtCnt}/5)`;
  const tagLbl = state.tagFilterSet.size === 0 ? 'Etiquetas: Todas' : `Etiquetas (${state.tagFilterSet.size})`;

  const body = state.listMode ? `
    <div class="v-table-wrap"><table class="v-table">
      <thead><tr>
        <th>Vinilo</th><th>Artista</th><th>Año</th><th>Formato</th><th>Estado</th><th>Cotización</th>
        <th>${isWishlist ? 'Deseado / Prio' : (state.playTimeMode ? 'Tiempo' : 'Escuchas')}</th>
      </tr></thead>
      <tbody>${list.map(v => {
        const playing = state.np.active && state.np.vinylId === v.id;
        const cu = coverUrl(v.cover_image);
        const pr = WISH_PRIO[v.wishlist_priority] || WISH_PRIO[2];
        const isSel = v.id === state.selectedVinylId;
        return `<tr data-vid="${v.id}" style="${isSel ? 'background:var(--accent-soft)' : ''}">
          <td>${cu ? `<img class="t-thumb" src="${cu}" />` : ''}<strong>${esc(v.title)}</strong></td>
          <td><span class="artist-link" data-jump-art="${esc(v.artist || '')}">${esc(v.artist || '-')}</span></td>
          <td>${v.year || '-'}</td>
          <td>${esc(v.format || '12" LP')}</td>
          <td style="color:${playing ? 'var(--red)' : STATUS_COLORS[v.status]}">${playing ? '● Reproduciendo' : STATUS_LABELS[v.status]}</td>
          <td style="color:var(--green)">${v.current_price > 0 ? fmtMoney(v.current_price) : '-'}</td>
          <td>${isWishlist
            ? `${v.desired_price > 0 ? fmtMoney(v.desired_price) : '-'} · <strong style="color:${pr[1]}">${pr[0]}</strong>`
            : (state.playTimeMode ? fmtDur((v.play_count || 0) * (v.duration_minutes || 40)) : (v.play_count || 0))}</td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>` : `
    <div class="vinyl-grid">${list.map(v => {
      const playing = state.np.active && state.np.vinylId === v.id;
      const cu = coverUrl(v.cover_image);
      const pr = WISH_PRIO[v.wishlist_priority] || WISH_PRIO[2];
      const tl = getCardBadgeText(v);
      const miss = isWishlist ? '' : vinylMissingKeyData(v);
      const isSel = v.id === state.selectedVinylId;
      const isFict = Boolean(v.is_fictional);
      const isAgotado = isWishlist && !isFict && v.is_available === 0;
      const isNoEs = isWishlist && !isFict && v.is_available === 2;
      const altAv = Number(v.alt_version_avail || 0);
      const altBootCls = v.alt_version_bootleg ? ' bootleg' : '';
      const agoCls = isAgotado ? (`v-badge-agotado${altAv === 1 ? ' alt-green' : (altAv === 2 ? ' alt-orange' : '')}${altAv ? altBootCls : ''}`) : '';
      const noEsCls = isNoEs ? (`v-badge-no-es${altAv === 1 ? ' alt-green' : ''}${altAv === 1 ? altBootCls : ''}`) : '';
      const isFictBoot = isWishlist && isFict && altAv > 0;
      const fictBootCls = isFictBoot ? (`v-badge-fict-boot ${altAv === 1 ? 'alt-green' : 'alt-orange'}`) : '';
      const wDays = isWishlist ? daysInWishlist(v) : null;
      const wAvSuf = isAgotado ? ' (Agotado)' : (isNoEs ? ' (No en España)' : '');
      const wSub = isWishlist
        ? `${wDays !== null ? `Hace ${wDays} días (${v.wishlist_date})` : (v.wishlist_date || '')}${v.wishlist_date ? ' · ' : ''}${isFict ? (isFictBoot ? (altAv === 2 ? 'Ficticio · Bootleg Fuera ES' : 'Ficticio · Bootleg') : 'Vinilo ficticio') : (pr[0] + wAvSuf)}`
        : '';
      return `<div class="v-card ${isSel ? 'selected' : ''}" data-vid="${v.id}">
        <div class="v-cov">
          ${cu ? `<img src="${cu}" loading="lazy" />` : `<div class="v-cov-empty">♫</div>`}
          ${isWishlist ? `
            ${!isFict ? `<div class="v-badge-prio" style="color:${pr[1]}">${pr[0]}</div>` : ''}
            ${isFict ? `<div class="v-badge-fict">Ficticio</div>` : `<div class="v-badge-tr">${fmtMoney(v.current_price || 0)}</div>`}
            ${isFictBoot ? `<div class="${fictBootCls}">${altAv === 2 ? 'Bootleg (Fuera ES)' : 'Bootleg'}</div>` : ''}
            ${isAgotado ? `<div class="${agoCls}">Agotado</div>` : ''}
            ${isNoEs ? `<div class="${noEsCls}">No en España</div>` : ''}
          ` : `
            ${tl ? `<div class="v-badge-tl">${esc(tl)}</div>` : ''}
            <div class="v-badge ${playing ? 'live' : ''}">
              <span class="dot-pulse ${playing ? 'red' : ''}" style="${playing ? '' : `animation:none;background:${STATUS_COLORS[v.status]}`}"></span>
              ${playing ? 'Reproduciendo' : STATUS_LABELS[v.status]}
            </div>
            ${v.current_price > 0 ? `<div class="v-badge-tr">${fmtMoney(v.current_price)}</div>` : ''}
            ${miss ? `<div class="v-missing-dot" title="${esc(miss)}">!</div>` : ''}
            <div class="v-quick-bar edit-only">
              ${v.status === 0 ? `<button class="btn btn-xs btn-primary" style="flex:1" data-qplay="${v.id}">▶ Play</button>` : ''}
              ${v.status === 1 ? `<button class="btn btn-xs btn-green" style="flex:1" data-qrecv="${v.id}">✓ Recibido</button>` : ''}
              <button class="btn btn-xs" style="flex:1" data-qedit="${v.id}">Editar</button>
            </div>
          `}
        </div>
        <div class="v-meta">
          <div class="v-title" title="${esc(v.title)}">${esc(v.title)}</div>
          <div class="v-artist-row"><span class="artist-link" data-jump-art="${esc(v.artist || '')}">${esc(v.artist || 'Artista')}</span></div>
          ${isWishlist ? `
            <div style="font-size:11px;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:${isFict ? '#c084fc' : pr[1]}">${esc(wSub)}</div>
            ${!isFict ? `<button class="btn btn-xs btn-primary btn-full edit-only" style="margin-top:8px" data-qbuy="${v.id}">Comprar</button>` : ''}
          ` : `
            <div class="v-sub">
              <span>${v.year || '-'} · ${esc(v.format || 'LP')}</span>
              <span>${state.playTimeMode ? fmtDur((v.play_count || 0) * (v.duration_minutes || 40)) : `${v.play_count || 0} plays`}</span>
            </div>
          `}
        </div>
      </div>`;
    }).join('')}</div>`;

  root.innerHTML = `
    <div class="page-hdr">
      <h2>${isWishlist ? 'Wishlist' : 'Colección'} (${list.length})</h2>
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
        ${!isWishlist ? `<button id="btn-play-metric" class="btn btn-sm">${state.playTimeMode ? '⏱ Tiempo' : '▶ Repros'}</button>` : ''}
        <button id="btn-toggle-view" class="btn btn-sm">${state.listMode ? 'Vista Mosaico' : 'Vista Tabla'}</button>
        <button id="btn-reset-flt" class="btn btn-sm btn-ghost">Restablecer</button>
        ${isWishlist ? `<button id="btn-add-fict" class="btn btn-sm edit-only" style="color:var(--accent)">+ Vinilo Ficticio</button>` : ''}
        <button id="btn-add-vinyl" class="btn btn-sm ${isWishlist ? 'btn-purple' : 'btn-primary'} edit-only">${isWishlist ? '+ Añadir a Wishlist' : '+ Añadir Vinilo'}</button>
      </div>
    </div>
    ${statusPills}
    <div class="toolbar">
      <input id="inp-search" type="search" list="dl-cat-search" placeholder="Buscar por título, artista o prensaje..." value="${esc(isWishlist ? state.wishSearch : state.search)}" />
      ${buildDatalistHtml('dl-cat-search', state.vinyls.filter(v => isWishlist ? v.status === 4 : v.status !== 4).flatMap(v => [v.title, v.artist]))}
      <select id="sel-sort">
        ${isWishlist ? `
          <option value="priority" ${sbKey === 'priority' ? 'selected' : ''}>Orden: Prioridad</option>
          <option value="title" ${sbKey === 'title' ? 'selected' : ''}>Orden: Título</option>
          <option value="artist" ${sbKey === 'artist' ? 'selected' : ''}>Orden: Artista</option>
          <option value="year" ${sbKey === 'year' ? 'selected' : ''}>Orden: Fecha de salida</option>
          <option value="duration" ${sbKey === 'duration' ? 'selected' : ''}>Orden: Duración</option>
          <option value="price" ${sbKey === 'price' ? 'selected' : ''}>Orden: Valor actual</option>
          <option value="desired_price" ${sbKey === 'desired_price' ? 'selected' : ''}>Orden: Precio deseado</option>
          <option value="format" ${sbKey === 'format' ? 'selected' : ''}>Orden: Formato</option>
          <option value="wishlist_date" ${sbKey === 'wishlist_date' ? 'selected' : ''}>Orden: Fecha en Wishlist</option>
        ` : `
          <option value="title" ${sbKey === 'title' ? 'selected' : ''}>Orden: Título</option>
          <option value="artist" ${sbKey === 'artist' ? 'selected' : ''}>Orden: Artista</option>
          <option value="year" ${sbKey === 'year' ? 'selected' : ''}>Orden: Fecha de salida</option>
          <option value="duration" ${sbKey === 'duration' ? 'selected' : ''}>Orden: Duración</option>
          <option value="status" ${sbKey === 'status' ? 'selected' : ''}>Orden: Estado</option>
          <option value="plays" ${sbKey === 'plays' ? 'selected' : ''}>Orden: N.º Escuchas</option>
          <option value="play_time" ${sbKey === 'play_time' ? 'selected' : ''}>Orden: Tiempo repro</option>
          <option value="price" ${sbKey === 'price' ? 'selected' : ''}>Orden: Valor actual</option>
          <option value="purchase_price" ${sbKey === 'purchase_price' ? 'selected' : ''}>Orden: Precio compra</option>
          <option value="roi" ${sbKey === 'roi' ? 'selected' : ''}>Orden: ROI / Ganancia</option>
          <option value="format" ${sbKey === 'format' ? 'selected' : ''}>Orden: Formato</option>
          <option value="cond" ${sbKey === 'cond' ? 'selected' : ''}>Orden: Conservación</option>
          <option value="last_played" ${sbKey === 'last_played' ? 'selected' : ''}>Orden: Última escucha</option>
          <option value="purchase_date" ${sbKey === 'purchase_date' ? 'selected' : ''}>Orden: Fecha compra</option>
          <option value="receive_date" ${sbKey === 'receive_date' ? 'selected' : ''}>Orden: Fecha recepción</option>
        `}
      </select>
      <button id="btn-sort-inv" class="btn btn-sm" title="Invertir orden">${inv ? '↑ Inv' : '↓ Std'}</button>
      ${!isWishlist ? `
        <div class="ms-wrap">
          <button id="btn-ms-fmt" class="ms-btn ${fmtCnt < 5 ? 'has-filter' : ''}">${fmtLbl} ▾</button>
          ${state.openPopover === 'format' ? `
            <div class="ms-pop" id="pop-fmt">
              <div class="ms-pop-top">
                <button class="btn btn-xs" id="fmt-all">Todos</button>
                <button class="btn btn-xs" id="fmt-none">Ninguno</button>
              </div>
              ${FORMAT_FILTER_ITEMS.map((lbl, idx) => `
                <label class="ms-row">
                  <input type="checkbox" data-fbit="${idx}" ${(state.formatMask & (1 << idx)) ? 'checked' : ''} />
                  <span>${esc(lbl)}</span>
                </label>
              `).join('')}
            </div>
          ` : ''}
        </div>

        <select id="sel-unpl">
          <option value="0" ${state.unplayedFilter === 0 ? 'selected' : ''}>Escuchas: Todos</option>
          <option value="1" ${state.unplayedFilter === 1 ? 'selected' : ''}>&gt; 30d sin sonar</option>
          <option value="2" ${state.unplayedFilter === 2 ? 'selected' : ''}>&gt; 90d sin sonar</option>
          <option value="3" ${state.unplayedFilter === 3 ? 'selected' : ''}>&gt; 180d sin sonar</option>
          <option value="4" ${state.unplayedFilter === 4 ? 'selected' : ''}>Nunca escuchados</option>
        </select>
      ` : ''}
      ${state.tagCategories.length ? `
        <div class="ms-wrap">
          <button id="btn-ms-tag" class="ms-btn ${state.tagFilterSet.size > 0 ? 'has-filter' : ''}">${tagLbl} ▾</button>
          ${state.openPopover === 'tags' ? `
            <div class="ms-pop" id="pop-tag">
              <div class="ms-pop-top">
                <button class="btn btn-xs" id="tag-all">Marcar todas</button>
                <button class="btn btn-xs" id="tag-none">Limpiar</button>
              </div>
              ${state.tagCategories.map(cat => {
                const vals = state.tagValues.filter(tv => tv.category_id === cat.id);
                if (!vals.length) return '';
                return `
                  <div class="ms-cat-hdr">
                    <span>${esc(cat.name)}</span>
                    <div class="ms-cat-btns">
                      <button type="button" data-cat-add="${cat.id}">+</button>
                      <button type="button" data-cat-sub="${cat.id}">-</button>
                    </div>
                  </div>
                  ${vals.map(tv => `
                    <label class="ms-row">
                      <input type="checkbox" data-tvid="${tv.id}" ${state.tagFilterSet.has(tv.id) ? 'checked' : ''} />
                      <span>${esc(tv.value)}</span>
                    </label>
                  `).join('')}
                `;
              }).join('')}
            </div>
          ` : ''}
        </div>
      ` : ''}
      ${!isWishlist && !state.listMode && !state.basicMode ? `
        <select id="sel-badge" title="Dato superior izquierdo en portada">
          <option value="none" ${state.cardBadge === 'none' ? 'selected' : ''}>Dato: Ninguno</option>
          <option value="status" ${state.cardBadge === 'status' ? 'selected' : ''}>Dato: Estado</option>
          <option value="purchase_date" ${state.cardBadge === 'purchase_date' ? 'selected' : ''}>Dato: F. Compra</option>
          <option value="receive_date" ${state.cardBadge === 'receive_date' ? 'selected' : ''}>Dato: F. Recepción</option>
          <option value="year" ${state.cardBadge === 'year' ? 'selected' : ''}>Dato: F. Salida/Año</option>
          <option value="purchase_price" ${state.cardBadge === 'purchase_price' ? 'selected' : ''}>Dato: Precio Compra</option>
          <option value="current_price" ${state.cardBadge === 'current_price' ? 'selected' : ''}>Dato: Precio Actual</option>
          <option value="roi" ${state.cardBadge === 'roi' ? 'selected' : ''}>Dato: ROI / Ganancia</option>
          <option value="duration" ${state.cardBadge === 'duration' ? 'selected' : ''}>Dato: Duración</option>
          <option value="plays" ${state.cardBadge === 'plays' ? 'selected' : ''}>Dato: N.º Escuchas</option>
          <option value="last_played" ${state.cardBadge === 'last_played' ? 'selected' : ''}>Dato: Última Escucha</option>
          <option value="cond" ${state.cardBadge === 'cond' ? 'selected' : ''}>Dato: Conservación</option>
          <option value="format" ${state.cardBadge === 'format' ? 'selected' : ''}>Dato: Formato</option>
          <option value="speed" ${state.cardBadge === 'speed' ? 'selected' : ''}>Dato: Velocidad</option>
          <option value="discs" ${state.cardBadge === 'discs' ? 'selected' : ''}>Dato: N.º Discos</option>
        </select>
      ` : ''}
      ${!state.listMode ? `<input id="rng-size" type="range" min="130" max="270" value="${state.cardSize}" title="Tamaño de portadas" />` : ''}
    </div>
    <div class="coll-split ${state.basicMode ? 'no-panel' : ''}">
      <div>${list.length ? body : '<div class="panel-card" style="text-align:center;color:var(--muted)">No hay vinilos que coincidan con este filtro.</div>'}</div>
      ${!state.basicMode ? `<aside class="inspector-panel" id="coll-inspector"></aside>` : ''}
    </div>
  `;

  if (!state.basicMode) renderInspectorPanel(selVinyl);

  document.getElementById('btn-toggle-view').onclick = () => { state.listMode = !state.listMode; renderAll(); };
  document.getElementById('btn-reset-flt').onclick = () => {
    state.search = ''; state.wishSearch = '';
    state.collStatusMask = normCollMask;
    state.wishFilterMask = 31;
    state.formatMask = 0b11111; state.unplayedFilter = 0; state.tagFilterSet.clear();
    state.missingInfoFilter = false; state.sortBy = 'title'; state.sortInv = false;
    state.wishSortBy = 'priority'; state.wishSortInv = false; state.openPopover = null;
    renderCollection(root, isWishlist);
  };
  const pmBtn = document.getElementById('btn-play-metric');
  if (pmBtn) pmBtn.onclick = () => { state.playTimeMode = !state.playTimeMode; renderAll(); };
  const addBtn = document.getElementById('btn-add-vinyl');
  if (addBtn) addBtn.onclick = () => openVinylModal(null, isWishlist ? 4 : 0);
  const fictBtn = document.getElementById('btn-add-fict');
  if (fictBtn) fictBtn.onclick = () => openVinylModal({ status: 4, is_fictional: 1, is_available: 1, wishlist_priority: 2 }, 4, true);
  const wAllBtn = document.getElementById('btn-w-all');
  if (wAllBtn) wAllBtn.onclick = () => { state.wishFilterMask = 31; renderCollection(root, isWishlist); };
  const stNormBtn = document.getElementById('btn-st-norm');
  if (stNormBtn) stNormBtn.onclick = () => { state.collStatusMask = normCollMask; renderCollection(root, isWishlist); };
  const stAllBtn = document.getElementById('btn-st-all');
  if (stAllBtn) stAllBtn.onclick = () => { state.collStatusMask = isAllColl ? normCollMask : allCollMask; renderCollection(root, isWishlist); };
  const missBtn = document.getElementById('btn-miss-flt');
  if (missBtn) missBtn.onclick = () => { state.missingInfoFilter = !state.missingInfoFilter; renderCollection(root, isWishlist); };

  // Multi-select popovers
  const bMsFmt = document.getElementById('btn-ms-fmt');
  if (bMsFmt) bMsFmt.onclick = (e) => { e.stopPropagation(); state.openPopover = state.openPopover === 'format' ? null : 'format'; renderCollection(root, isWishlist); };
  const bMsTag = document.getElementById('btn-ms-tag');
  if (bMsTag) bMsTag.onclick = (e) => { e.stopPropagation(); state.openPopover = state.openPopover === 'tags' ? null : 'tags'; renderCollection(root, isWishlist); };

  const fAll = document.getElementById('fmt-all');
  if (fAll) fAll.onclick = (e) => { e.stopPropagation(); state.formatMask = 0b11111; renderCollection(root, isWishlist); };
  const fNone = document.getElementById('fmt-none');
  if (fNone) fNone.onclick = (e) => { e.stopPropagation(); state.formatMask = 0; renderCollection(root, isWishlist); };
  root.querySelectorAll('[data-fbit]').forEach(cb => cb.onchange = (e) => { e.stopPropagation(); state.formatMask ^= (1 << Number(cb.dataset.fbit)); renderCollection(root, isWishlist); });

  const tAll = document.getElementById('tag-all');
  if (tAll) tAll.onclick = (e) => { e.stopPropagation(); state.tagValues.forEach(tv => state.tagFilterSet.add(tv.id)); renderCollection(root, isWishlist); };
  const tNone = document.getElementById('tag-none');
  if (tNone) tNone.onclick = (e) => { e.stopPropagation(); state.tagFilterSet.clear(); renderCollection(root, isWishlist); };
  root.querySelectorAll('[data-cat-add]').forEach(b => b.onclick = (e) => {
    e.stopPropagation();
    const cid = Number(b.dataset.catAdd);
    state.tagValues.filter(tv => tv.category_id === cid).forEach(tv => state.tagFilterSet.add(tv.id));
    renderCollection(root, isWishlist);
  });
  root.querySelectorAll('[data-cat-sub]').forEach(b => b.onclick = (e) => {
    e.stopPropagation();
    const cid = Number(b.dataset.catSub);
    state.tagValues.filter(tv => tv.category_id === cid).forEach(tv => state.tagFilterSet.delete(tv.id));
    renderCollection(root, isWishlist);
  });
  root.querySelectorAll('[data-tvid]').forEach(cb => cb.onchange = (e) => {
    e.stopPropagation();
    const id = Number(cb.dataset.tvid);
    if (cb.checked) state.tagFilterSet.add(id); else state.tagFilterSet.delete(id);
    renderCollection(root, isWishlist);
  });
  if (state.openPopover) {
    const closePop = (e) => {
      if (!e.target.closest('.ms-wrap')) {
        state.openPopover = null;
        document.removeEventListener('click', closePop);
        renderCollection(root, isWishlist);
      }
    };
    setTimeout(() => document.addEventListener('click', closePop), 0);
  }

  document.getElementById('inp-search').oninput = (e) => {
    if (isWishlist) state.wishSearch = e.target.value; else state.search = e.target.value;
    renderCollection(root, isWishlist);
    const inp = document.getElementById('inp-search');
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  };
  document.getElementById('sel-sort').onchange = (e) => {
    if (isWishlist) state.wishSortBy = e.target.value; else state.sortBy = e.target.value;
    renderCollection(root, isWishlist);
  };
  document.getElementById('btn-sort-inv').onclick = () => {
    if (isWishlist) state.wishSortInv = !state.wishSortInv; else state.sortInv = !state.sortInv;
    renderCollection(root, isWishlist);
  };
  const sUnpl = document.getElementById('sel-unpl');
  if (sUnpl) sUnpl.onchange = (e) => { state.unplayedFilter = Number(e.target.value); renderCollection(root, isWishlist); };
  const sBadge = document.getElementById('sel-badge');
  if (sBadge) sBadge.onchange = (e) => { state.cardBadge = e.target.value; localStorage.setItem('vv_card_badge', state.cardBadge); renderCollection(root, isWishlist); };
  const rng = document.getElementById('rng-size');
  if (rng) rng.oninput = (e) => {
    state.cardSize = Number(e.target.value);
    localStorage.setItem('vv_card_size', String(state.cardSize));
    document.documentElement.style.setProperty('--card-size', state.cardSize + 'px');
  };

  root.querySelectorAll('.pill[data-cbit]').forEach(p => {
    p.onclick = () => {
      const bit = 1 << Number(p.dataset.cbit);
      state.collStatusMask ^= bit;
      if ((state.collStatusMask & 0x0F) === 0) state.collStatusMask = (1 << 0);
      renderCollection(root, isWishlist);
    };
  });
  root.querySelectorAll('.pill[data-wtbit]').forEach(p => {
    p.onclick = () => {
      const bit = Number(p.dataset.wtbit);
      let base = (state.wishFilterMask & 128) ? state.wishFilterMask : 128;
      base ^= bit;
      state.wishFilterMask = (base & 127) ? base : 31;
      renderCollection(root, isWishlist);
    };
  });
  root.querySelectorAll('.pill[data-wabit]').forEach(p => {
    p.onclick = () => {
      const bit = Number(p.dataset.wabit);
      let base = (state.wishFilterMask & 128) ? state.wishFilterMask : 128;
      base ^= bit;
      state.wishFilterMask = (base & 127) ? base : 31;
      renderCollection(root, isWishlist);
    };
  });
  root.querySelectorAll('.pill[data-waltbit]').forEach(p => {
    p.onclick = () => {
      const bit = Number(p.dataset.waltbit);
      let base = (state.wishFilterMask & 128) ? state.wishFilterMask : 128;
      const on = (base & bit) !== 0;
      base = (base & ~96) | (on ? 0 : bit);
      state.wishFilterMask = (base & 127) ? base : 31;
      renderCollection(root, isWishlist);
    };
  });
  root.querySelectorAll('[data-qplay]').forEach(b => b.onclick = (e) => { e.stopPropagation(); registerPlay(Number(b.dataset.qplay)); });
  root.querySelectorAll('[data-qrecv]').forEach(b => b.onclick = (e) => { e.stopPropagation(); markVinylReceived(Number(b.dataset.qrecv)); });
  root.querySelectorAll('[data-qbuy]').forEach(b => b.onclick = (e) => { e.stopPropagation(); const vv = state.vinyls.find(x => x.id === Number(b.dataset.qbuy)); if (vv) openBuyWishlistModal(vv); });
  root.querySelectorAll('[data-qedit]').forEach(b => b.onclick = (e) => { e.stopPropagation(); const vv = state.vinyls.find(x => x.id === Number(b.dataset.qedit)); if (vv) openVinylModal(vv); });
  root.querySelectorAll('[data-jump-art]').forEach(el => {
    el.onclick = (e) => {
      e.stopPropagation();
      const art = el.dataset.jumpArt;
      if (!art) return;
      navigateToArtist(art);
    };
  });
  root.querySelectorAll('[data-vid]').forEach(el => {
    el.onclick = () => {
      const vid = Number(el.dataset.vid);
      if (state.basicMode || window.innerWidth <= 1120) {
        openVinylDetailModal(vid);
      } else {
        state.selectedVinylId = vid;
        root.querySelectorAll('.v-card').forEach(c => c.classList.toggle('selected', Number(c.dataset.vid) === vid));
        root.querySelectorAll('tr[data-vid]').forEach(tr => tr.style.background = Number(tr.dataset.vid) === vid ? 'var(--accent-soft)' : '');
        destroyCharts();
        renderInspectorPanel(state.vinyls.find(x => x.id === vid));
      }
    };
    el.ondblclick = () => openVinylDetailModal(Number(el.dataset.vid));
  });
}

/* ==================== MODALS: PRICE HISTORY, VISTA AMPLIA, CREATE/EDIT ==================== */
function closeModal() { document.getElementById('modal-root').innerHTML = ''; }

function openPriceHistoryModal(v) {
  const rows = state.priceHistory.filter(p => p.vinyl_id === v.id).sort((a, b) => (b.recorded_at || '').localeCompare(a.recorded_at || ''));
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop" id="md-bg">
    <div class="modal-box narrow">
      <button class="modal-close" id="md-x">×</button>
      <h3 style="margin-bottom:12px">Historial de Cotizaciones · ${esc(v.title)}</h3>
      <form id="f-add-ph" style="display:flex;gap:8px;margin-bottom:14px">
        <input name="dt" type="date" value="${todayYMD()}" required style="background:var(--card);border:1px solid var(--border);border-radius:8px;padding:7px 9px" />
        <input name="price" type="number" step="0.01" placeholder="Precio (€)" required style="flex:1;background:var(--card);border:1px solid var(--border);border-radius:8px;padding:7px 9px" />
        <button class="btn btn-sm btn-primary" type="submit">+ Añadir</button>
      </form>
      <div class="v-table-wrap" style="max-height:300px;overflow-y:auto"><table class="v-table">
        <thead><tr><th>Fecha</th><th>Cotización</th><th></th></tr></thead>
        <tbody>${rows.map(r => `<tr>
          <td>${esc(r.recorded_at)}</td>
          <td style="color:var(--green);font-weight:700">${fmtMoney(r.price)}</td>
          <td style="text-align:right"><button class="btn btn-xs btn-danger" data-del-ph="${r.id}">×</button></td>
        </tr>`).join('') || '<tr><td colspan="3" style="text-align:center;color:var(--muted)">Sin registros</td></tr>'}</tbody>
      </table></div>
    </div>
  </div>`;
  document.getElementById('md-x').onclick = closeModal;
  document.getElementById('f-add-ph').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const price = Number(fd.get('price') || 0);
    await sb.from('price_history').insert({ vinyl_id: v.id, recorded_at: fd.get('dt') || todayYMD(), price });
    await sb.from('vinyls').update({ current_price: price }).eq('id', v.id);
    await loadAllData();
    openPriceHistoryModal(state.vinyls.find(x => x.id === v.id) || v);
  };
  root.querySelectorAll('[data-del-ph]').forEach(b => b.onclick = async () => {
    await sb.from('price_history').delete().eq('id', Number(b.dataset.delPh));
    await loadAllData();
    openPriceHistoryModal(state.vinyls.find(x => x.id === v.id) || v);
  });
}

function openVinylDetailModal(vid) {
  const v = state.vinyls.find(x => x.id === vid);
  if (!v) return;
  const cu = coverUrl(v.cover_image);
  const vPlays = filterByDate(state.plays.filter(p => p.vinyl_id === v.id), p => p.played_at);
  const vPrices = filterByDate(state.priceHistory.filter(p => p.vinyl_id === v.id), p => p.recorded_at);
  const diff = (v.current_price || 0) - (v.purchase_price || 0);
  const pctRoi = v.purchase_price > 0 ? ((diff / v.purchase_price) * 100).toFixed(1) : null;
  const loc = getVinylLocation(v.id);
  const tagIds = state.vinylTagLinks.filter(l => l.vinyl_id === v.id).map(l => l.value_id);
  const vTags = state.tagValues.filter(tv => tagIds.includes(tv.id));
  const vCustom = state.vinylCustomTags.filter(c => c.vinyl_id === v.id && c.tag_value);
  const tagLine = vTags.map(tv => {
    const cat = state.tagCategories.find(c => c.id === tv.category_id);
    return cat ? `${cat.name}: ${tv.value}` : tv.value;
  }).join('  |  ');

  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop" id="md-bg">
    <div class="modal-box">
      <button class="modal-close" id="md-x">×</button>
      <div class="detail-grid">
        <div>
          <div style="position:relative;margin-bottom:12px">
            ${cu ? `<img class="detail-cov" style="margin:0" src="${cu}" />` : `<div class="detail-cov v-cov-empty" style="margin:0">♫</div>`}
            <div class="v-badge"><span class="dot-pulse" style="animation:none;background:${STATUS_COLORS[v.status]}"></span>${STATUS_LABELS[v.status]}</div>
          </div>
          <div class="edit-only">
            ${v.status === 0 ? `<button id="md-play" class="btn btn-primary btn-full" style="margin-bottom:8px">Registrar escucha</button>` : ''}
            ${v.status === 1 ? `<button id="md-recv" class="btn btn-green btn-full" style="margin-bottom:8px">Marcar como recibido</button>` : ''}
            ${v.status === 4 ? `<button id="md-buy" class="btn btn-primary btn-full" style="margin-bottom:8px">Comprar → Colección</button>` : ''}
            <div style="display:flex;gap:8px;margin-bottom:10px">
              <button id="md-edit" class="btn btn-sm" style="flex:1">Editar</button>
              <button id="md-del" class="btn btn-sm btn-danger" style="flex:1">Eliminar</button>
            </div>
          </div>
          ${loc ? `<button id="md-loc" class="loc-box"><div class="lk">UBICACIÓN FÍSICA</div><div class="lv">${esc(loc.label)}</div></button>` : ''}
          ${tagLine ? `<div style="margin-top:8px"><div class="spec-k" style="margin-bottom:4px">ETIQUETAS</div><div style="font-size:12px;color:var(--text-sec);line-height:1.5">${esc(tagLine)}</div></div>` : ''}
          ${vCustom.length ? `<div style="margin-top:10px">${vCustom.map(vc => { const ct = state.customTags.find(x => x.id === vc.tag_id); return ct ? `<span class="tag-out-green">${esc(ct.name)}: ${esc(vc.tag_value)}</span>` : ''; }).join('')}</div>` : ''}
        </div>
        <div>
          <h2 style="font-size:22px;margin-bottom:3px;padding-right:36px">${esc(v.title)}</h2>
          <div style="margin-bottom:5px">
            <span class="artist-link" id="md-art-jump" style="font-size:15px;color:var(--accent);font-weight:700">${esc(v.artist || '')}</span>
          </div>
          <div style="font-size:12.5px;color:var(--muted);margin-bottom:12px">${esc(formatVinylSpecLine(v))}</div>

          <div class="spec-card-6">
            <div class="spec-cell">
              <div class="spec-k">${v.status === 4 ? 'FECHA WISHLIST' : 'FECHA COMPRA'}</div>
              <div class="spec-v">${esc((v.status === 4 ? v.wishlist_date : v.purchase_date) || '-')}</div>
            </div>
            <div class="spec-cell">
              <div class="spec-k">${v.status === 4 ? 'PRECIO DESEADO' : 'FECHA RECEPCIÓN'}</div>
              <div class="spec-v">${v.status === 4 ? (v.desired_price > 0 ? fmtMoney(v.desired_price) : '-') : esc(v.receive_date || '-')}</div>
            </div>
            <div class="spec-cell">
              <div class="spec-k">PRECIO COMPRA</div>
              <div class="spec-v">${v.purchase_price > 0 ? fmtMoney(v.purchase_price) : '-'}</div>
            </div>
            <div class="spec-cell">
              <div class="spec-k">COTIZACIÓN ACTUAL</div>
              <div class="spec-v" style="color:var(--green)">${v.current_price > 0 ? fmtMoney(v.current_price) : '-'}</div>
            </div>
            <div class="spec-cell">
              <div class="spec-k">BALANCE / ROI</div>
              <div class="spec-v" style="color:${diff >= 0 ? 'var(--green)' : 'var(--red)'}">
                ${v.purchase_price > 0 ? `${diff >= 0 ? '+' : ''}${fmtMoney(diff)}${pctRoi ? ` (${pctRoi}%)` : ''}` : '-'}
              </div>
            </div>
            <div class="spec-cell">
              <div class="spec-k">ESCUCHAS ACUMULADAS</div>
              <div class="spec-v" style="color:var(--accent)">${v.play_count || 0} plays (${fmtDur((v.play_count || 0) * (v.duration_minutes || 40))})</div>
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;margin:14px 0 6px">
            <strong style="font-size:11.5px;color:var(--muted);letter-spacing:.04em">EVOLUCIÓN DE COTIZACIÓN</strong>
            <div style="display:flex;gap:6px">
              <button id="md-flt" class="btn btn-xs">${dfLabel()}</button>
              <button id="md-hist" class="btn btn-xs edit-only" style="color:var(--accent)">Editar Historial...</button>
            </div>
          </div>
          <div class="chart-box" style="height:175px"><canvas id="md-chart-price"></canvas></div>

          <div style="display:flex;justify-content:space-between;align-items:center;margin:14px 0 6px">
            <strong style="font-size:11.5px;color:var(--muted);letter-spacing:.04em">EVOLUCIÓN DE AUDICIONES</strong>
            <div style="display:flex;gap:4px">
              <button id="md-flt-a" class="btn btn-xs">${dfLabel()}</button>
              <button id="md-pm-0" class="btn btn-xs ${!state.playTimeMode ? 'btn-primary' : ''}">Repros</button>
              <button id="md-pm-1" class="btn btn-xs ${state.playTimeMode ? 'btn-primary' : ''}">Tiempo</button>
            </div>
          </div>
          <div class="chart-box" style="height:165px"><canvas id="md-chart-plays"></canvas></div>

          <div class="spec" style="margin-top:12px">
            <div class="spec-k">DETALLES DE EDICIÓN Y NOTAS</div>
            <div style="font-size:13px;margin-top:5px;line-height:1.45;color:var(--text-sec)">${esc(v.custom_details || 'Sin detalles de prensaje')}${v.notes ? `<br>${esc(v.notes)}` : ''}</div>
          </div>
        </div>
      </div>
    </div>
  </div>`;

  document.getElementById('md-x').onclick = closeModal;
  document.getElementById('md-bg').onclick = (e) => { if (e.target.id === 'md-bg') closeModal(); };
  document.getElementById('md-flt').onclick = () => openDateFilterModal(() => openVinylDetailModal(vid));
  document.getElementById('md-flt-a').onclick = () => openDateFilterModal(() => openVinylDetailModal(vid));
  document.getElementById('md-pm-0').onclick = () => { state.playTimeMode = false; openVinylDetailModal(vid); };
  document.getElementById('md-pm-1').onclick = () => { state.playTimeMode = true; openVinylDetailModal(vid); };
  const bHist = document.getElementById('md-hist');
  if (bHist) bHist.onclick = () => openPriceHistoryModal(v);
  const artJump = document.getElementById('md-art-jump');
  if (artJump && v.artist) artJump.onclick = () => { closeModal(); navigateToArtist(v.artist); };
  const locBtn = document.getElementById('md-loc');
  if (locBtn && loc) locBtn.onclick = () => {
    closeModal();
    state.selectedUnitId = loc.unit.id;
    state.selectedShelfId = loc.shelf?.id || null;
    state.dispHighlightId = v.id;
    state.page = 'display';
    renderAll();
  };
  const bPlay = document.getElementById('md-play');
  if (bPlay) bPlay.onclick = async () => { closeModal(); await registerPlay(v.id); };
  const bRecv = document.getElementById('md-recv');
  if (bRecv) bRecv.onclick = async () => { closeModal(); await markVinylReceived(v.id); };
  const bBuy = document.getElementById('md-buy');
  if (bBuy) bBuy.onclick = () => openBuyWishlistModal(v);
  const bEdit = document.getElementById('md-edit');
  if (bEdit) bEdit.onclick = () => openVinylModal(v);
  const bDel = document.getElementById('md-del');
  if (bDel) bDel.onclick = async () => {
    if (!confirm(`¿Eliminar "${v.title}"?`)) return;
    await sb.from('vinyls').delete().eq('id', v.id);
    closeModal();
    showToast('Vinilo eliminado');
    await loadAllData();
  };

  buildPriceEvolutionChart(document.getElementById('md-chart-price'), vPrices, v.status === 4 ? Number(v.desired_price || 0) : 0);
  if (vPlays.length) buildPlayEvolutionChart(document.getElementById('md-chart-plays'), vPlays, state.playTimeMode);
}

function openBuyWishlistModal(v) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop" id="md-bg">
    <div class="modal-box narrow">
      <button class="modal-close" id="md-x">×</button>
      <h3 style="margin-bottom:14px">Comprar: ${esc(v.title)}</h3>
      <form id="f-buy">
        <div class="field"><label>Precio de compra (€)</label><input name="price" type="number" step="0.01" value="${v.current_price || v.desired_price || ''}" required /></div>
        <div class="field"><label>Fecha de compra</label><input name="date" type="date" value="${todayYMD()}" required /></div>
        <div class="field"><label>Estado destino</label>
          <select name="status">
            <option value="0">En colección (recibido)</option>
            <option value="1">Pendiente de envío</option>
          </select>
        </div>
        <button class="btn btn-green btn-full" type="submit">Confirmar Compra</button>
      </form>
    </div>
  </div>`;
  document.getElementById('md-x').onclick = closeModal;
  document.getElementById('f-buy').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const st = Number(fd.get('status'));
    const dt = fd.get('date');
    await sb.from('vinyls').update({
      status: st,
      purchase_price: Number(fd.get('price') || 0),
      purchase_date: dt,
      receive_date: st === 0 ? dt : ''
    }).eq('id', v.id);
    closeModal();
    showToast('¡Vinilo movido a tu colección!');
    await loadAllData();
  };
}

function openVinylModal(v, defaultStatus = 0, forceCreate = false) {
  const isEdit = Boolean(v && v.id && !forceCreate);
  const linkedTagIds = new Set(isEdit ? state.vinylTagLinks.filter(l => l.vinyl_id === v.id).map(l => l.value_id) : []);
  const customValMap = {};
  const customOnMap = {};
  if (isEdit) state.vinylCustomTags.filter(c => c.vinyl_id === v.id).forEach(c => {
    if (c.tag_value) { customValMap[c.tag_id] = c.tag_value; customOnMap[c.tag_id] = true; }
  });

  // Live draft state so switching Status or Real/Ficticio re-renders cleanly without losing typed fields
  const d = {
    title: v?.title || '',
    artist: v?.artist || '',
    year: v?.year || '',
    release_date: v?.release_date || '',
    format: v?.format || '12" LP',
    speed: v?.speed || '33 RPM',
    discs_count: v?.discs_count || 1,
    duration_minutes: v?.duration_minutes || '',
    custom_details: v?.custom_details || '',
    cover_image: v?.cover_image || '',
    notes: v?.notes || '',
    status: v ? v.status : defaultStatus,
    cond: v?.cond || 'NM',
    is_sealed: v?.is_sealed ? 1 : 0,
    is_hidden: v?.is_hidden ? 1 : 0,
    purchase_price: v?.purchase_price || '',
    purchase_date: v?.purchase_date || '',
    receive_date: v?.receive_date || '',
    current_price: v?.current_price || '',
    desired_price: v?.desired_price || '',
    sale_price: v?.sale_price || '',
    sale_date: v?.sale_date || '',
    cancel_date: v?.cancel_date || '',
    wishlist_date: v?.wishlist_date || todayYMD(),
    wishlist_priority: v?.wishlist_priority || 2,
    is_fictional: v?.is_fictional ? 1 : 0,
    is_available: (v?.is_available === 0 || v?.is_available === 2) ? v.is_available : 1,
    alt_version_avail: (v?.alt_version_avail === 1 || v?.alt_version_avail === 2) ? v.alt_version_avail : 0,
    alt_version_bootleg: v?.alt_version_bootleg ? 1 : 0
  };
  let pendingCoverFile = null;

  const syncFromDom = () => {
    const f = document.getElementById('f-vinyl');
    if (!f) return;
    ['title','artist','year','release_date','format','speed','discs_count','duration_minutes','custom_details','cover_image','notes',
     'cond','purchase_price','purchase_date','receive_date','current_price','desired_price','sale_price','sale_date','cancel_date','wishlist_date'].forEach(k => {
      if (f.elements[k]) d[k] = f.elements[k].value;
    });
    state.customTags.forEach(ct => {
      const inp = f.elements[`ct_${ct.id}`];
      if (inp) customValMap[ct.id] = inp.value;
    });
  };

  const renderForm = () => {
    const isFict = d.status === 4 && d.is_fictional === 1;
    const modalTitle = isEdit ? 'Editar Vinilo' : (isFict ? 'Nuevo Vinilo Ficticio (Álbum sin vinilo oficial)' : 'Nuevo Vinilo');
    const stNames = ['En colección', 'Pendiente', 'Vendido', 'Cancelado', 'Wishlist'];
    const stCols = ['#22c55e', '#f59e0b', '#38bdf8', '#ef4444', '#c084fc'];

    let rightPanel = '';
    if (d.status === 0) {
      rightPanel = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="field"><label>Conservación Goldmine</label>
            <select name="cond">${COND_OPTS.map(c => `<option value="${esc(c)}" ${d.cond === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
          </div>
          <div class="field"><label>Precinto</label>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
              <button type="button" class="btn btn-sm ${d.is_sealed === 0 ? 'btn-primary' : ''}" data-seal="0">Abierto</button>
              <button type="button" class="btn btn-sm ${d.is_sealed === 1 ? 'btn-primary' : ''}" data-seal="1">Sellado</button>
            </div>
          </div>
          <div class="field"><label>Precio de compra (€)</label><input name="purchase_price" type="number" step="0.01" value="${esc(d.purchase_price)}" /></div>
          <div class="field"><label>Fecha compra (pago)</label><input name="purchase_date" type="date" value="${esc(d.purchase_date)}" /></div>
          <div class="field"><label>Fecha recepción (envío)</label><input name="receive_date" type="date" value="${esc(d.receive_date)}" /></div>
          <div class="field"><label>Precio actual estimado (€)</label><input name="current_price" type="number" step="0.01" value="${esc(d.current_price)}" /></div>
        </div>
        <div class="field"><label>Fecha entrada Wishlist (si vino de Wishlist)</label><input name="wishlist_date" type="date" value="${esc(d.wishlist_date)}" /></div>`;
    } else if (d.status === 1) {
      rightPanel = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="field"><label>Precio de compra (€)</label><input name="purchase_price" type="number" step="0.01" value="${esc(d.purchase_price)}" /></div>
          <div class="field"><label>Fecha compra (pago)</label><input name="purchase_date" type="date" value="${esc(d.purchase_date)}" /></div>
          <div class="field"><label>Precio actual estimado (€)</label><input name="current_price" type="number" step="0.01" value="${esc(d.current_price)}" /></div>
          <div class="field"><label>Fecha entrada Wishlist (si aplica)</label><input name="wishlist_date" type="date" value="${esc(d.wishlist_date)}" /></div>
        </div>
        <div class="field"><label>Precinto (Abierto / Sellado)</label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <button type="button" class="btn btn-sm ${d.is_sealed === 0 ? 'btn-primary' : ''}" data-seal="0">Abierto</button>
            <button type="button" class="btn btn-sm ${d.is_sealed === 1 ? 'btn-primary' : ''}" data-seal="1">Sellado</button>
          </div>
        </div>
        <p style="font-size:11.5px;color:var(--muted);line-height:1.45">Nota: Al estar pendiente de envío, la fecha de recepción y el estado de conservación se asignarán cuando recibas el vinilo en tu colección.</p>`;
    } else if (d.status === 2) {
      rightPanel = `
        <div class="field"><label>Conservación Goldmine</label>
          <select name="cond">${COND_OPTS.map(c => `<option value="${esc(c)}" ${d.cond === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="field"><label>Precio de compra (€)</label><input name="purchase_price" type="number" step="0.01" value="${esc(d.purchase_price)}" /></div>
          <div class="field"><label>Fecha compra (pago)</label><input name="purchase_date" type="date" value="${esc(d.purchase_date)}" /></div>
          <div class="field"><label>Fecha recepción (envío)</label><input name="receive_date" type="date" value="${esc(d.receive_date)}" /></div>
          <div class="field"><label>Precio actual estimado (€)</label><input name="current_price" type="number" step="0.01" value="${esc(d.current_price)}" /></div>
          <div class="field"><label>Precio de venta (€)</label><input name="sale_price" type="number" step="0.01" value="${esc(d.sale_price)}" /></div>
          <div class="field"><label>Fecha de venta (YYYY-MM-DD)</label><input name="sale_date" type="date" value="${esc(d.sale_date)}" /></div>
        </div>
        <div class="field"><label>Fecha entrada Wishlist (si aplica)</label><input name="wishlist_date" type="date" value="${esc(d.wishlist_date)}" /></div>`;
    } else if (d.status === 3) {
      rightPanel = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="field"><label>Precio de compra (€)</label><input name="purchase_price" type="number" step="0.01" value="${esc(d.purchase_price)}" /></div>
          <div class="field"><label>Fecha compra (pago)</label><input name="purchase_date" type="date" value="${esc(d.purchase_date)}" /></div>
          <div class="field"><label>Precio actual estimado (€)</label><input name="current_price" type="number" step="0.01" value="${esc(d.current_price)}" /></div>
          <div class="field"><label>Fecha de cancelación</label>
            <div style="display:flex;gap:5px"><input name="cancel_date" type="date" value="${esc(d.cancel_date)}" /><button type="button" class="btn btn-xs" id="fv-can-hoy" style="color:var(--accent)">Hoy</button></div>
          </div>
        </div>
        <div class="field"><label>Fecha entrada Wishlist (si aplica)</label><input name="wishlist_date" type="date" value="${esc(d.wishlist_date)}" /></div>`;
    } else {
      rightPanel = `
        <div class="field"><label>Categoría en Wishlist:</label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <button type="button" class="btn btn-sm ${!isFict ? 'btn-primary' : ''}" data-wfict="0">Edición Real</button>
            <button type="button" class="btn btn-sm ${isFict ? 'btn-purple' : ''}" data-wfict="1">Vinilo Ficticio</button>
          </div>
        </div>
        ${!isFict ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div class="field"><label>Cotización actual (€)</label><input name="current_price" type="number" step="0.01" value="${esc(d.current_price)}" /></div>
            <div class="field"><label>Precio deseado (€)</label><input name="desired_price" type="number" step="0.01" value="${esc(d.desired_price)}" /></div>
          </div>
          <div class="field"><label>Fecha entrada Wishlist (YYYY-MM-DD)</label>
            <div style="display:flex;gap:6px"><input name="wishlist_date" type="date" value="${esc(d.wishlist_date)}" /><button type="button" class="btn btn-xs" id="fv-w-hoy" style="color:var(--accent)">Hoy</button></div>
          </div>
          <div class="field"><label>Prioridad en Wishlist:</label>
            <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">
              ${[[1,'Baja','#3b82f6'],[2,'Media','#22c55e'],[3,'Alta','#f97316'],[4,'Máxima','#ef4444']].map(([p, l, col]) => `
                <button type="button" class="btn btn-xs" data-wprio="${p}" style="${d.wishlist_priority === p ? `background:${col};color:#fff` : ''}">${l}</button>
              `).join('')}
            </div>
          </div>
          <div class="field"><label>Disponibilidad en el mercado:</label>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">
              <button type="button" class="btn btn-sm ${d.is_available === 1 ? 'btn-green' : ''}" data-wavail="1" style="justify-content:center">Disponible</button>
              <button type="button" class="btn btn-sm" data-wavail="2" style="justify-content:center;${d.is_available === 2 ? 'background:#ea580c;color:#fff;border-color:#ea580c' : ''}">No en España</button>
              <button type="button" class="btn btn-sm ${d.is_available === 0 ? 'btn-danger' : ''}" data-wavail="0" style="justify-content:center">Agotado</button>
            </div>
          </div>
          <div class="field"><label>Otras versiones en el mercado:</label>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">
              <button type="button" class="btn btn-sm ${d.alt_version_avail === 1 ? 'btn-green' : ''}" data-walt="1" style="justify-content:center">Disponible</button>
              <button type="button" class="btn btn-sm" data-walt="2" style="justify-content:center;${d.alt_version_avail === 2 ? 'background:#ea580c;color:#fff;border-color:#ea580c' : ''}">Fuera de España</button>
              <button type="button" class="btn btn-sm ${d.alt_version_avail === 0 ? 'btn-primary' : ''}" data-walt="0" style="justify-content:center">Sin otras</button>
            </div>
            ${d.alt_version_avail > 0 ? `
              <label class="check-row" style="margin-top:8px;font-size:12px">
                <input type="checkbox" id="fv-alt-boot" ${d.alt_version_bootleg ? 'checked' : ''} />
                <span>La otra versión es <strong>Bootleg</strong> (rayas hacia abajo \\)</span>
              </label>
            ` : ''}
          </div>
        ` : `
          <div class="field"><label>Fecha entrada Wishlist (YYYY-MM-DD)</label>
            <div style="display:flex;gap:6px"><input name="wishlist_date" type="date" value="${esc(d.wishlist_date)}" /><button type="button" class="btn btn-xs" id="fv-w-hoy" style="color:var(--accent)">Hoy</button></div>
          </div>
          <div style="padding:12px;border-radius:10px;border:1px solid #a855f7;background:rgba(168,85,247,.1);font-size:12px;line-height:1.5;color:var(--text-sec);margin-bottom:10px">
            <strong style="color:#c084fc">Categoría: Vinilo Ficticio</strong><br>
            Álbum sin edición oficial en vinilo. Puedes marcar abajo si existe una edición <strong>Bootleg</strong> en el mercado.
          </div>
          <div class="field"><label>¿Existe edición Bootleg en el mercado?:</label>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">
              <button type="button" class="btn btn-sm ${d.alt_version_avail === 1 ? 'btn-green' : ''}" data-walt="1" style="justify-content:center">Disponible</button>
              <button type="button" class="btn btn-sm" data-walt="2" style="justify-content:center;${d.alt_version_avail === 2 ? 'background:#ea580c;color:#fff;border-color:#ea580c' : ''}">Fuera de España</button>
              <button type="button" class="btn btn-sm ${d.alt_version_avail === 0 ? 'btn-purple' : ''}" data-walt="0" style="justify-content:center">Sin bootleg</button>
            </div>
          </div>
        `}`;
    }

    const root = document.getElementById('modal-root');
    root.innerHTML = `<div class="modal-backdrop" id="md-bg">
      <div class="modal-box" style="max-width:960px">
        <button class="modal-close" id="md-x">×</button>
        <h3 style="margin-bottom:14px;color:var(--accent);font-size:20px">${esc(modalTitle)}</h3>
        <form id="f-vinyl">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-bottom:14px">
            <div>
              <div class="field"><label>Título *</label><input name="title" required value="${esc(d.title)}" /></div>
              <div class="field">
                <div style="display:flex;justify-content:space-between"><label>Artista</label><span style="font-size:11px;color:var(--muted)">Separar con '/' o ',' para multiartista</span></div>
                <input name="artist" list="dl-all-artists" value="${esc(d.artist)}" autocomplete="off" />
                ${buildDatalistHtml('dl-all-artists', state.vinyls.flatMap(v => (v.artist || '').split(/[\/,]/).map(s => s.trim())))}
              </div>
              ${isFict ? `
                <div style="padding:14px;border-radius:10px;border:1px solid #a855f7;background:rgba(168,85,247,.08);margin-bottom:12px;font-size:12px;line-height:1.5;color:var(--text-sec)">
                  <strong style="color:#c084fc">Vinilo Ficticio (Álbum sin edición física oficial)</strong><br>
                  Sin formato, velocidad, discos, duración ni prensaje. Solo se almacena la ficha artística, portada y fecha de alta.
                </div>
              ` : `
                <div style="display:grid;grid-template-columns:100px 1fr;gap:10px">
                  <div class="field"><label>Año</label><input name="year" type="number" value="${esc(d.year)}" /></div>
                  <div class="field">
                    <div style="display:flex;justify-content:space-between;align-items:center"><label>Fecha de salida (YYYY-MM-DD)</label><button type="button" id="fv-y01" class="btn btn-xs" style="padding:1px 6px;color:var(--accent)">Año-01-01</button></div>
                    <input name="release_date" type="date" value="${esc(d.release_date)}" />
                  </div>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
                  <div class="field"><label>Formato</label><select name="format">${FORMAT_OPTS.map(f => `<option value="${esc(f)}" ${d.format === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></div>
                  <div class="field"><label>Velocidad</label><select name="speed">${SPEED_OPTS.map(s => `<option value="${esc(s)}" ${d.speed === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
                  <div class="field"><label>N.º de discos</label><input name="discs_count" type="number" min="1" value="${esc(d.discs_count)}" /></div>
                  <div class="field"><label>Duración (min)</label><input name="duration_minutes" type="number" min="1" value="${esc(d.duration_minutes)}" /></div>
                </div>
                <div class="field"><label>Prensaje / matriz / edición</label><input name="custom_details" value="${esc(d.custom_details)}" /></div>
              `}
              <div class="field">
                <label>Portada (archivo o búsqueda)</label>
                <div style="display:flex;gap:6px">
                  <input name="cover_image" id="fv-cover-val" value="${esc(d.cover_image)}" placeholder="URL o archivo..." style="flex:1" />
                  <label class="btn btn-sm" style="cursor:pointer">Archivo...<input id="fv-cover-file" type="file" accept="image/*" style="display:none" /></label>
                  <button type="button" id="fv-search-cov" class="btn btn-sm btn-primary">Buscar online</button>
                </div>
                <div id="fv-cov-results" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"></div>
              </div>
              <div class="field"><label>Notas y observaciones</label><textarea name="notes" rows="2">${esc(d.notes)}</textarea></div>
            </div>

            <div>
              <div class="field"><label>Estado del vinilo</label>
                <select id="fv-status-sel">
                  ${stNames.map((l, i) => `<option value="${i}" ${d.status === i ? 'selected' : ''}>${l}</option>`).join('')}
                </select>
              </div>
              <div style="background:var(--card);border:1px solid var(--border);border-radius:12px;padding:14px">
                <div style="font-size:11.5px;font-weight:800;color:${stCols[d.status]};margin-bottom:12px">ATRIBUTOS DE ESTADO: ${stNames[d.status]}</div>
                ${rightPanel}
              </div>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:16px">
            <div style="background:var(--card);border:1px solid var(--border);border-radius:10px;padding:12px">
              <div style="font-size:10.5px;font-weight:700;color:var(--muted);margin-bottom:8px">ETIQUETAS CATEGÓRICAS (GÉNERO, ORIGEN...)</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px">
                ${state.tagValues.map(tv => {
                  const cat = state.tagCategories.find(c => c.id === tv.category_id);
                  const on = linkedTagIds.has(tv.id);
                  return `<button type="button" class="pill ${on ? 'active' : ''}" data-fv-tag="${tv.id}">${esc(cat ? `${cat.name}: ` : '')}${esc(tv.value)}</button>`;
                }).join('') || '<span style="font-size:12px;color:var(--muted)">Sin etiquetas creadas</span>'}
              </div>
            </div>
            <div style="background:var(--card);border:1px solid var(--border);border-radius:10px;padding:12px">
              <div style="font-size:10.5px;font-weight:700;color:var(--muted);margin-bottom:8px">ETIQUETAS PERSONALIZADAS (TEXTO / NUMÉRICAS)</div>
              <div style="display:flex;flex-direction:column;gap:6px">
                ${state.customTags.map(ct => {
                  const on = Boolean(customOnMap[ct.id]);
                  return `<div style="display:grid;grid-template-columns:130px 1fr;gap:8px;align-items:center">
                    <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer">
                      <input type="checkbox" data-ct-on="${ct.id}" ${on ? 'checked' : ''} style="accent-color:var(--accent)" />
                      <span>${esc(ct.name)}</span>
                    </label>
                    <input name="ct_${ct.id}" type="${ct.tag_type === 1 ? 'number' : 'text'}" step="any" ${on ? '' : 'disabled'} placeholder="${on ? 'Valor...' : '(Desactivada)'}" value="${esc(on ? (customValMap[ct.id] || '') : '')}" style="background:var(--bg);border:1px solid var(--border);border-radius:7px;padding:5px 8px;font-size:12px;opacity:${on ? 1 : .5}" />
                  </div>`;
                }).join('') || '<span style="font-size:12px;color:var(--muted)">Sin etiquetas personalizadas</span>'}
              </div>
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
            <button type="button" id="fv-toggle-hidden" class="btn" style="min-width:140px;${d.is_hidden ? 'background:var(--amber);color:#0b0e14;border-color:var(--amber)' : ''}">${d.is_hidden ? '🔒 Vinilo: Oculto' : '👁 Vinilo: Visible'}</button>
            <div style="display:flex;gap:10px">
              <button type="button" id="fv-cancel" class="btn" style="min-width:120px">Cancelar</button>
              <button type="submit" class="btn btn-primary" style="min-width:140px">Guardar</button>
            </div>
          </div>
        </form>
      </div>
    </div>`;

    document.getElementById('md-x').onclick = closeModal;
    document.getElementById('fv-cancel').onclick = closeModal;
    document.getElementById('fv-status-sel').onchange = (e) => { syncFromDom(); d.status = Number(e.target.value); renderForm(); };
    document.getElementById('fv-toggle-hidden').onclick = () => { syncFromDom(); d.is_hidden = d.is_hidden ? 0 : 1; renderForm(); };
    root.querySelectorAll('[data-seal]').forEach(b => b.onclick = () => { syncFromDom(); d.is_sealed = Number(b.dataset.seal); renderForm(); });
    root.querySelectorAll('[data-wfict]').forEach(b => b.onclick = () => { syncFromDom(); d.is_fictional = Number(b.dataset.wfict); renderForm(); });
    root.querySelectorAll('[data-wprio]').forEach(b => b.onclick = () => { syncFromDom(); d.wishlist_priority = Number(b.dataset.wprio); renderForm(); });
    root.querySelectorAll('[data-wavail]').forEach(b => b.onclick = () => { syncFromDom(); d.is_available = Number(b.dataset.wavail); renderForm(); });
    root.querySelectorAll('[data-walt]').forEach(b => b.onclick = () => { syncFromDom(); d.alt_version_avail = Number(b.dataset.walt); if (d.alt_version_avail === 0) d.alt_version_bootleg = 0; renderForm(); });
    const cbBoot = document.getElementById('fv-alt-boot');
    if (cbBoot) cbBoot.onchange = () => { d.alt_version_bootleg = cbBoot.checked ? 1 : 0; };
    root.querySelectorAll('[data-fv-tag]').forEach(b => b.onclick = () => {
      const id = Number(b.dataset.fvTag);
      if (linkedTagIds.has(id)) linkedTagIds.delete(id); else linkedTagIds.add(id);
      b.classList.toggle('active', linkedTagIds.has(id));
    });
    root.querySelectorAll('[data-ct-on]').forEach(cb => cb.onchange = () => {
      syncFromDom();
      customOnMap[Number(cb.dataset.ctOn)] = cb.checked;
      renderForm();
    });
    const bY01 = document.getElementById('fv-y01');
    if (bY01) bY01.onclick = () => { syncFromDom(); if (d.year) { d.release_date = `${d.year}-01-01`; renderForm(); } };
    const bWHoy = document.getElementById('fv-w-hoy');
    if (bWHoy) bWHoy.onclick = () => { syncFromDom(); d.wishlist_date = todayYMD(); renderForm(); };
    const bCHoy = document.getElementById('fv-can-hoy');
    if (bCHoy) bCHoy.onclick = () => { syncFromDom(); d.cancel_date = todayYMD(); renderForm(); };

    const fi = document.getElementById('fv-cover-file');
    if (fi) fi.onchange = () => { if (fi.files?.[0]) { pendingCoverFile = fi.files[0]; document.getElementById('fv-cover-val').value = fi.files[0].name; } };

    document.getElementById('fv-search-cov').onclick = async () => {
      syncFromDom();
      const q = `${d.artist} ${d.title}`.trim();
      if (!q) return showToast('Escribe título o artista para buscar portada');
      const box = document.getElementById('fv-cov-results');
      box.innerHTML = '<small style="color:var(--muted)">Buscando en iTunes...</small>';
      try {
        const r = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=album&limit=6`);
        const j = await r.json();
        box.innerHTML = (j.results || []).map(it => {
          const hi = (it.artworkUrl100 || '').replace('100x100', '600x600');
          return `<img src="${hi}" data-pick-cov="${hi}" style="width:66px;height:66px;border-radius:8px;object-fit:cover;cursor:pointer;border:2px solid var(--border)" title="${esc(it.collectionName)}" />`;
        }).join('') || '<small style="color:var(--muted)">Sin resultados</small>';
        box.querySelectorAll('[data-pick-cov]').forEach(im => {
          im.onclick = () => {
            pendingCoverFile = null;
            d.cover_image = im.dataset.pickCov;
            document.getElementById('fv-cover-val').value = d.cover_image;
            box.querySelectorAll('img').forEach(x => x.style.borderColor = 'var(--border)');
            im.style.borderColor = 'var(--green)';
          };
        });
      } catch { box.innerHTML = '<small style="color:var(--red)">No se pudo buscar online</small>'; }
    };

    document.getElementById('f-vinyl').onsubmit = async (e) => {
      e.preventDefault();
      syncFromDom();
      let coverPath = d.cover_image || '';
      if (pendingCoverFile) {
        const up = await uploadImageToStorage(pendingCoverFile, 'vinyl');
        if (up) coverPath = up;
      }
      const payload = {
        title: d.title.trim(),
        artist: d.artist.trim(),
        year: isFict ? 0 : Number(d.year || 0),
        release_date: isFict ? '' : (d.release_date || ''),
        status: d.status,
        format: isFict ? '' : (d.format || '12" LP'),
        speed: isFict ? '' : (d.speed || '33 RPM'),
        cond: d.cond || 'NM',
        discs_count: isFict ? 1 : Number(d.discs_count || 1),
        duration_minutes: isFict ? 0 : Number(d.duration_minutes || 40),
        is_sealed: d.is_sealed,
        is_hidden: d.is_hidden ? 1 : 0,
        purchase_price: Number(d.purchase_price || 0),
        purchase_date: d.purchase_date || '',
        receive_date: d.receive_date || '',
        current_price: Number(d.current_price || 0),
        desired_price: Number(d.desired_price || 0),
        sale_price: Number(d.sale_price || 0),
        sale_date: d.sale_date || '',
        cancel_date: d.cancel_date || '',
        wishlist_date: d.wishlist_date || '',
        wishlist_priority: d.wishlist_priority,
        is_fictional: d.status === 4 ? d.is_fictional : 0,
        is_available: d.status === 4 ? d.is_available : 1,
        alt_version_avail: d.status === 4 ? d.alt_version_avail : 0,
        alt_version_bootleg: d.status === 4 && d.alt_version_avail > 0 ? (d.is_fictional ? 1 : d.alt_version_bootleg) : 0,
        custom_details: isFict ? '' : d.custom_details.trim(),
        notes: d.notes.trim(),
        cover_image: coverPath
      };

      let vid = v?.id;
      bumpSyncRev();
      if (isEdit) {
        const { error: uErr } = await sb.from('vinyls').update(payload).eq('id', vid);
        if (uErr) { showToast('Error guardando vinilo: ' + uErr.message); return; }
      } else {
        const { data, error: iErr } = await sb.from('vinyls').insert(payload).select().single();
        if (iErr) { showToast('Error añadiendo vinilo: ' + iErr.message); return; }
        vid = data?.id;
      }
      if (vid) {
        if (payload.current_price > 0 && (!isEdit || payload.current_price !== Number(v.current_price || 0))) {
          await sb.from('price_history').insert({ vinyl_id: vid, recorded_at: todayYMD(), price: payload.current_price });
        }
        await sb.from('vinyl_tag_links').delete().eq('vinyl_id', vid);
        const pickedTags = Array.from(linkedTagIds);
        if (pickedTags.length) await sb.from('vinyl_tag_links').insert(pickedTags.map(value_id => ({ vinyl_id: vid, value_id })));
        await sb.from('vinyl_custom_tags').delete().eq('vinyl_id', vid);
        const ctRows = state.customTags
          .filter(ct => customOnMap[ct.id] && String(customValMap[ct.id] || '').trim())
          .map(ct => ({ vinyl_id: vid, tag_id: ct.id, tag_value: String(customValMap[ct.id]).trim() }));
        if (ctRows.length) await sb.from('vinyl_custom_tags').insert(ctRows);
      }
      closeModal();
      showToast(isEdit ? 'Vinilo actualizado' : 'Vinilo añadido');
      await loadAllData();
    };
  };
  renderForm();
}

function openDateFilterModal(onDone) {
  const y = new Date().getFullYear();
  const today = new Date().toISOString().slice(0, 10);
  let draftMode = state.dateFilter.mode || 'all';
  let draftStart = state.dateFilter.start || today;
  let draftEnd = state.dateFilter.end || today;

  const render = () => {
    const root = document.getElementById('modal-root');
    const presets = [
      ['all', 'Todo'],
      ['ytd', `YTD (${y})`],
      ['6m', '6 meses'],
      ['1m', '1 mes'],
      ['1w', '1 semana'],
      ['custom', 'Personalizado']
    ];
    root.innerHTML = `<div class="modal-backdrop" id="md-bg">
      <div class="modal-box narrow">
        <button class="modal-close" id="md-x">X</button>
        <h3 style="margin-bottom:16px">Acotar Fechas del Gráfico</h3>
        <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:10px;margin-bottom:16px">
          ${presets.map(([m, l]) => `
            <button type="button" class="btn ${draftMode === m ? 'btn-primary' : ''}" data-dfm="${m}" style="justify-content:center">${l}</button>
          `).join('')}
        </div>
        <div style="border-top:1px solid var(--border);padding-top:14px;margin-bottom:14px">
          <div style="font-size:13px;font-weight:700;margin-bottom:10px;color:var(--text-sec)">Rango Personalizado</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
            <div class="field" style="margin:0"><label>Fecha inicio</label><input id="df-s" type="date" value="${esc(draftStart)}" /></div>
            <div class="field" style="margin:0"><label>Fecha fin</label><input id="df-e" type="date" value="${esc(draftEnd)}" /></div>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px">
          <button id="df-apply" class="btn btn-primary" style="justify-content:center">Aplicar Fechas</button>
          <button id="df-cancel" class="btn" style="justify-content:center">Cancelar</button>
        </div>
      </div>
    </div>`;
    const finish = () => { closeModal(); if (onDone) onDone(); else renderAll(); };
    document.getElementById('md-x').onclick = closeModal;
    document.getElementById('df-cancel').onclick = closeModal;
    document.getElementById('df-s').onchange = (e) => { draftStart = e.target.value; draftMode = 'custom'; render(); };
    document.getElementById('df-e').onchange = (e) => { draftEnd = e.target.value; draftMode = 'custom'; render(); };
    root.querySelectorAll('[data-dfm]').forEach(b => b.onclick = () => {
      draftMode = b.dataset.dfm;
      if (draftMode !== 'custom') {
        state.dateFilter = { mode: draftMode, start: draftStart, end: draftEnd };
        finish();
      } else {
        render();
      }
    });
    document.getElementById('df-apply').onclick = () => {
      state.dateFilter = { mode: draftMode === 'all' ? 'custom' : draftMode, start: document.getElementById('df-s').value, end: document.getElementById('df-e').value };
      finish();
    };
  };
  render();
}

function openRandomSuggestionModal() {
  const pool = state.vinyls.filter(v => v.status === 0);
  if (!pool.length) return showToast('No hay vinilos en tu colección todavía');
  const pick = () => pool[Math.floor(Math.random() * pool.length)];
  const render = (v) => {
    const cu = coverUrl(v.cover_image);
    const loc = getVinylLocation(v.id);
    const root = document.getElementById('modal-root');
    root.innerHTML = `<div class="modal-backdrop" id="md-bg">
      <div class="modal-box narrow" style="text-align:center">
        <button class="modal-close" id="md-x">×</button>
        <div style="font-size:11px;color:var(--accent);font-weight:800;margin-bottom:8px">SUGERENCIA ALEATORIA</div>
        ${cu ? `<img src="${cu}" style="width:200px;height:200px;border-radius:12px;object-fit:cover;margin-bottom:12px" />` : ''}
        <h3 style="font-size:20px">${esc(v.title)}</h3>
        <div style="color:var(--accent);font-weight:600;margin-bottom:6px">${esc(v.artist || '')}</div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:14px">${v.duration_minutes || 40} min · ${v.play_count || 0} escuchas ${loc ? `· 📍 ${esc(loc.label)}` : ''}</div>
        <div style="display:flex;gap:8px">
          <button id="sug-again" class="btn btn-sm" style="flex:1">🎲 Otro</button>
          <button id="sug-detail" class="btn btn-sm" style="flex:1">Ver Ficha</button>
          <button id="sug-play" class="btn btn-sm btn-green edit-only" style="flex:1">▶ Escuchar</button>
        </div>
      </div>
    </div>`;
    document.getElementById('md-x').onclick = closeModal;
    document.getElementById('sug-again').onclick = () => render(pick());
    document.getElementById('sug-detail').onclick = () => openVinylDetailModal(v.id);
    const bp = document.getElementById('sug-play');
    if (bp) bp.onclick = async () => { closeModal(); await registerPlay(v.id); };
  };
  render(pick());
}

function openSessionModal() {
  const pool = state.vinyls.filter(v => v.status === 0);
  const root = document.getElementById('modal-root');
  let targetMins = 90;
  let preferUnplayed = false;

  const build = () => {
    let cand = [...pool];
    if (preferUnplayed) cand.sort((a, b) => (a.play_count || 0) - (b.play_count || 0) + (Math.random() - 0.5) * 0.5);
    else cand.sort(() => Math.random() - 0.5);
    const picked = [];
    let total = 0;
    for (const v of cand) {
      const d = v.duration_minutes || 40;
      if (total + d <= targetMins + 15 || picked.length === 0) {
        picked.push(v);
        total += d;
        if (total >= targetMins) break;
      }
    }
    root.innerHTML = `<div class="modal-backdrop" id="md-bg">
      <div class="modal-box narrow">
        <button class="modal-close" id="md-x">×</button>
        <h3 style="margin-bottom:12px">🎧 Sesión de Escucha</h3>
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap">
          <label style="font-size:12px;color:var(--muted)">Duración objetivo:</label>
          <select id="ses-min" style="background:var(--card);border:1px solid var(--border);border-radius:7px;padding:5px 8px">
            ${[45,60,90,120,180].map(m => `<option value="${m}" ${targetMins === m ? 'selected' : ''}>${fmtDur(m)}</option>`).join('')}
          </select>
          <label style="font-size:12px;display:flex;align-items:center;gap:5px;cursor:pointer">
            <input id="ses-unp" type="checkbox" ${preferUnplayed ? 'checked' : ''} /> Priorizar menos escuchados
          </label>
          <button id="ses-gen" class="btn btn-xs btn-primary">Regenerar</button>
        </div>
        <div style="font-size:12px;color:var(--green);font-weight:700;margin-bottom:8px">${picked.length} vinilos · ${fmtDur(total)} totales</div>
        <div style="display:flex;flex-direction:column;gap:8px">
          ${picked.map((v, i) => {
            const cu = coverUrl(v.cover_image);
            return `<div style="display:flex;align-items:center;gap:10px;background:var(--card);padding:8px;border-radius:9px">
              <strong style="color:var(--muted)">${i + 1}</strong>
              ${cu ? `<img src="${cu}" style="width:40px;height:40px;border-radius:6px;object-fit:cover" />` : ''}
              <div style="flex:1;min-width:0">
                <div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(v.title)}</div>
                <div style="font-size:11.5px;color:var(--muted)">${esc(v.artist)} · ${v.duration_minutes || 40} min</div>
              </div>
              <button class="btn btn-xs btn-green edit-only" data-splay="${v.id}">▶</button>
            </div>`;
          }).join('')}
        </div>
      </div>
    </div>`;
    document.getElementById('md-x').onclick = closeModal;
    document.getElementById('ses-min').onchange = (e) => { targetMins = Number(e.target.value); build(); };
    document.getElementById('ses-unp').onchange = (e) => { preferUnplayed = e.target.checked; build(); };
    document.getElementById('ses-gen').onclick = build;
    root.querySelectorAll('[data-splay]').forEach(b => b.onclick = async () => { closeModal(); await registerPlay(Number(b.dataset.splay)); });
  };
  build();
}

/* ==================== FULLSCREEN PLAYER WITH REAL ALBUM COLORS ==================== */
function extractAlbumPalette(imgEl, cb) {
  try {
    const c = document.createElement('canvas');
    c.width = 48; c.height = 48;
    const ctx = c.getContext('2d');
    ctx.drawImage(imgEl, 0, 0, 48, 48);
    const d = ctx.getImageData(0, 0, 48, 48).data;
    const buckets = {};
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i] >> 4, g = d[i + 1] >> 4, b = d[i + 2] >> 4;
      const k = `${r},${g},${b}`;
      if (!buckets[k]) buckets[k] = { r: 0, g: 0, b: 0, n: 0 };
      buckets[k].r += d[i]; buckets[k].g += d[i + 1]; buckets[k].b += d[i + 2]; buckets[k].n++;
    }
    const sorted = Object.values(buckets).sort((a, b) => b.n - a.n).map(b => [Math.round(b.r / b.n), Math.round(b.g / b.n), Math.round(b.b / b.n)]);
    const base = sorted[0] || [20, 26, 48];
    // Pick distinct accents
    const accents = [];
    for (const col of sorted.slice(1)) {
      const dist = Math.hypot(col[0] - base[0], col[1] - base[1], col[2] - base[2]);
      if (dist > 45 && accents.every(a => Math.hypot(col[0] - a[0], col[1] - a[1], col[2] - a[2]) > 40)) {
        accents.push(col);
        if (accents.length === 3) break;
      }
    }
    while (accents.length < 3) accents.push(sorted[accents.length + 1] || base);
    cb(base, accents);
  } catch { /* fallback if CORS blocks canvas read */ }
}

function renderFullscreenPlayer() {
  const root = document.getElementById('fs-root');
  if (!state.fsOpen || !state.np.active) { root.innerHTML = ''; return; }
  const v = state.vinyls.find(x => x.id === state.np.vinylId);
  if (!v) { state.fsOpen = false; root.innerHTML = ''; return; }
  const cu = coverUrl(v.cover_image);
  const el = npElapsed();
  const pct = Math.min(100, (el / state.np.durSec) * 100);

  root.innerHTML = `<div class="fs-player" id="fs-wrap">
    <div class="fs-bg" id="fs-bg">
      <div class="fs-orb" id="fs-orb-1" style="width:48vw;height:48vw;left:6%;top:6%;background:#1e3a8a"></div>
      <div class="fs-orb" id="fs-orb-2" style="width:42vw;height:42vw;right:6%;bottom:10%;background:#7e22ce;animation-delay:-3.5s"></div>
      <div class="fs-orb" id="fs-orb-3" style="width:32vw;height:32vw;left:44%;top:28%;background:#0f766e;animation-delay:-6.5s"></div>
    </div>
    <div class="fs-top">
      <div class="np-live" style="font-size:13px"><span class="dot-pulse"></span>REPRODUCIENDO AHORA</div>
      <button id="fs-close" class="btn btn-sm">Cerrar</button>
    </div>
    <div class="fs-center">
      <div id="fs-vinyl-disc" class="fs-vinyl ${state.np.paused ? 'paused' : ''}">${cu ? `<img id="fs-cov-img" src="${cu}" crossorigin="anonymous" />` : ''}</div>
    </div>
    <div class="fs-bar">
      <div style="display:flex;align-items:center;gap:12px;min-width:0">
        ${cu ? `<img src="${cu}" style="width:58px;height:58px;border-radius:8px;object-fit:cover" />` : ''}
        <div style="min-width:0">
          <div style="font-weight:700;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(v.title)}</div>
          <div style="font-size:13px;color:#b6bfd3">${esc(v.artist || '')}</div>
          <div style="font-size:11px;color:#7c879f">${esc(v.format || '12" LP')} · ${esc(v.speed || '33 RPM')} · ${v.duration_minutes || 40} min</div>
        </div>
      </div>
      <div>
        <div style="text-align:center;margin-bottom:10px">
          <button id="fs-pp" class="btn ${state.np.paused ? 'btn-green' : ''}" style="min-width:130px">${state.np.paused ? 'Reanudar' : 'Pausar'}</button>
        </div>
        <div class="np-bar" style="height:6px"><div class="np-bar-fill" id="fs-bar-fill" style="width:${pct}%"></div></div>
        <div class="np-times"><span id="fs-el">${fmtMMSS(el)}</span><span>${fmtMMSS(state.np.durSec)}</span></div>
      </div>
      <div style="text-align:right">
        <button id="fs-detail" class="btn btn-sm">Ver Ficha</button>
      </div>
    </div>
  </div>`;

  const img = document.getElementById('fs-cov-img');
  if (img) {
    const applyPal = () => extractAlbumPalette(img, (base, acc) => {
      const w = document.getElementById('fs-wrap');
      if (w) w.style.background = `rgb(${Math.round(base[0] * 0.35)}, ${Math.round(base[1] * 0.35)}, ${Math.round(base[2] * 0.35)})`;
      acc.forEach((c, i) => {
        const o = document.getElementById(`fs-orb-${i + 1}`);
        if (o) o.style.background = `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
      });
    });
    if (img.complete) applyPal(); else img.onload = applyPal;
  }

  document.getElementById('fs-close').onclick = () => { state.fsOpen = false; renderFullscreenPlayer(); };
  document.getElementById('fs-pp').onclick = togglePauseNowPlaying;
  document.getElementById('fs-detail').onclick = () => openVinylDetailModal(v.id);
}

function vinylRpmFromSpeed(speed) {
  const s = String(speed || '');
  if (s.includes('78')) return 78;
  if (s.includes('45')) return 45;
  if (s.includes('33')) return 33.333333333333336;
  const n = parseFloat(s);
  if (!isNaN(n) && n >= 15 && n <= 100) return n;
  return 33.333333333333336;
}

// Smooth RPM-accurate vinyl rotation synchronized to system Unix clock (matches Desktop C in multi-screen!)
(function syncVinylSpinLoop() {
  if (state.np.active && !state.np.paused) {
    const v = state.vinyls.find(x => x.id === state.np.vinylId);
    const rpm = vinylRpmFromSpeed(v?.speed);
    const deg = ((Date.now() / 1000) * (rpm * 6)) % 360;
    const rot = `rotate(${deg.toFixed(2)}deg)`;
    const fsDisc = document.getElementById('fs-vinyl-disc');
    if (fsDisc) fsDisc.style.transform = rot;
    const miniDisc = document.querySelector('.np-disc');
    if (miniDisc) miniDisc.style.transform = rot;
  }
  requestAnimationFrame(syncVinylSpinLoop);
})();

// Live progress ticker every second
setInterval(() => {
  if (!state.np.active || state.np.paused) return;
  const el = npElapsed();
  if (el >= state.np.durSec) { state.np.active = false; state.fsOpen = false; renderActivityPanel(); renderFullscreenPlayer(); return; }
  const pct = `${Math.min(100, (el / state.np.durSec) * 100)}%`;
  const bf = document.getElementById('np-bar-fill'); if (bf) bf.style.width = pct;
  const te = document.getElementById('np-el'); if (te) te.textContent = fmtMMSS(el);
  const fbf = document.getElementById('fs-bar-fill'); if (fbf) fbf.style.width = pct;
  const fte = document.getElementById('fs-el'); if (fte) fte.textContent = fmtMMSS(el);
}, 1000);
