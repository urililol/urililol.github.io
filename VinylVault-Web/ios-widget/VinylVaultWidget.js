// Vinyl Vault — Widget Multi-Modo para iOS (Scriptable)
// Modos disponibles (escribe el nombre en "Parameter" al editar el widget en iOS):
//   now          -> Sonando ahora (en vivo) / Último vinilo escuchado (por defecto)
//   stats        -> Estilo stats.fm: minutos, álbumes reproducidos, álbumes distintos, artistas distintos
//                   (soporta rangos: stats:7d, stats:30d, stats:ytd, stats:all)
//   gallery      -> Galería/mosaico de portadas de tu colección (gallery:recent, gallery:top, gallery:random)
//   top          -> Ranking de tus discos más escuchados con portadas y barras
//   daily        -> Sugerencia del día (un disco distinto cada día de tu colección)
//
// Instalación:
//   1. Copia este script en Scriptable con el nombre "Vinyl Vault" y pulsa Play (▶) para iniciar sesión.
//   2. Añade uno o varios widgets de Scriptable a tu pantalla de inicio.
//   3. Mantén pulsado el widget -> Editar widget -> Script: "Vinyl Vault" -> Parameter: now | stats | stats:30d | gallery | top | daily

const SUPA_URL = "https://xztbjoqwrbwovhnlmfxv.supabase.co";
const SUPA_KEY = "sb_publishable_IP9_GSTO7B8L9cNGUXexNQ_CWIl8b8v";
const DEFAULT_WEB_URL = "https://urililol.github.io/";

const KC_ACCESS   = "vv_widget_access_token";
const KC_REFRESH  = "vv_widget_refresh_token";
const KC_EMAIL    = "vv_widget_email";
const KC_WEBURL   = "vv_widget_web_url";
const KC_DEFMODE  = "vv_widget_default_mode";

const fm = FileManager.local();
const CACHE_DIR = fm.joinPath(fm.documentsDirectory(), "vv_widget_covers");
if (!fm.fileExists(CACHE_DIR)) fm.createDirectory(CACHE_DIR, true);

function kcGet(k) { return Keychain.contains(k) ? Keychain.get(k) : ""; }
function kcSet(k, v) { if (v) Keychain.set(k, String(v)); else if (Keychain.contains(k)) Keychain.remove(k); }
function getWebUrl() { return kcGet(KC_WEBURL) || DEFAULT_WEB_URL; }

async function supaFetch(path, { method = "GET", token = "", body = null } = {}) {
  const req = new Request(`${SUPA_URL}${path}`);
  req.method = method;
  req.headers = {
    "apikey": SUPA_KEY,
    "Accept": "application/json",
    ...(token ? { "Authorization": `Bearer ${token}` } : {}),
    ...(body ? { "Content-Type": "application/json" } : {})
  };
  if (body) req.body = JSON.stringify(body);
  let data = null;
  try { data = await req.loadJSON(); } catch (_) { data = null; }
  const status = req.response ? req.response.statusCode : 0;
  return { status, data };
}

async function signIn(email, password) {
  const res = await supaFetch("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: { email, password }
  });
  if (res.status === 200 && res.data && res.data.access_token) {
    kcSet(KC_ACCESS, res.data.access_token);
    kcSet(KC_REFRESH, res.data.refresh_token || "");
    kcSet(KC_EMAIL, email);
    return true;
  }
  return false;
}

async function refreshSession() {
  const rt = kcGet(KC_REFRESH);
  if (!rt) return false;
  const res = await supaFetch("/auth/v1/token?grant_type=refresh_token", {
    method: "POST",
    body: { refresh_token: rt }
  });
  if (res.status === 200 && res.data && res.data.access_token) {
    kcSet(KC_ACCESS, res.data.access_token);
    if (res.data.refresh_token) kcSet(KC_REFRESH, res.data.refresh_token);
    return true;
  }
  return false;
}

async function authedGet(path) {
  let token = kcGet(KC_ACCESS);
  if (!token) {
    if (!(await refreshSession())) return { status: 401, data: null };
    token = kcGet(KC_ACCESS);
  }
  let res = await supaFetch(path, { token });
  if (res.status === 401) {
    if (await refreshSession()) {
      token = kcGet(KC_ACCESS);
      res = await supaFetch(path, { token });
    }
  }
  return res;
}

async function loadCoversBatch(coverPaths) {
  const out = {};
  const missing = [];
  const unique = Array.from(new Set(coverPaths.filter(Boolean)));

  for (const p of unique) {
    const safeName = p.replace(/[^a-zA-Z0-9._-]/g, "_");
    const localPath = fm.joinPath(CACHE_DIR, safeName);
    if (fm.fileExists(localPath)) {
      try {
        const im = fm.readImage(localPath);
        if (im) { out[p] = im; continue; }
      } catch (_) {}
    }
    missing.push(p);
  }
  if (!missing.length) return out;

  const storagePaths = missing.filter(p => !p.startsWith("http://") && !p.startsWith("https://"));
  const signedMap = {};
  if (storagePaths.length > 0) {
    const token = kcGet(KC_ACCESS);
    const res = await supaFetch("/storage/v1/object/sign/covers", {
      method: "POST",
      token,
      body: { expiresIn: 300, paths: storagePaths }
    });
    if (res.status === 200 && Array.isArray(res.data)) {
      for (const s of res.data) {
        if (s.path && s.signedURL) {
          signedMap[s.path] = s.signedURL.startsWith("http")
            ? s.signedURL
            : `${SUPA_URL}/storage/v1${s.signedURL}`;
        }
      }
    }
  }

  for (const p of missing) {
    const url = (p.startsWith("http://") || p.startsWith("https://")) ? p : (signedMap[p] || "");
    if (!url) continue;
    try {
      const req = new Request(url);
      const img = await req.loadImage();
      if (img) {
        out[p] = img;
        const safeName = p.replace(/[^a-zA-Z0-9._-]/g, "_");
        try { fm.writeImage(fm.joinPath(CACHE_DIR, safeName), img); } catch (_) {}
      }
    } catch (_) {}
  }
  return out;
}

function parseLocalTs(s) {
  if (!s) return NaN;
  const str = String(s).trim();
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const y = Number(m[1]), mo = Number(m[2]) - 1, d = Number(m[3]);
    const h = m[4] !== undefined ? Number(m[4]) : 12;
    const mi = m[5] !== undefined ? Number(m[5]) : 0;
    const se = m[6] !== undefined ? Number(m[6]) : 0;
    return new Date(y, mo, d, h, mi, se).getTime();
  }
  return new Date(str.replace(" ", "T")).getTime();
}

function fmtMoney(v) {
  return `${Math.round(Number(v || 0)).toLocaleString("es-ES")} €`;
}

function fmtNum(v) {
  return Math.round(Number(v || 0)).toLocaleString("es-ES");
}

function fmtRelTime(ms) {
  if (isNaN(ms) || ms <= 0) return "";
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (diffMin < 1) return "Ahora mismo";
  if (diffMin < 60) return `Hace ${diffMin}m`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `Hace ${h}h`;
  return `Hace ${Math.floor(h / 24)}d`;
}

function dailyPick(list) {
  if (!list.length) return null;
  const d = new Date();
  const seed = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  return list[seed % list.length];
}

function parseModeParam(raw) {
  const s = String(raw || kcGet(KC_DEFMODE) || "now").trim().toLowerCase();
  const [mode, sub = ""] = s.split(":");
  const valid = ["now", "stats", "gallery", "top", "daily"];
  return { mode: valid.includes(mode) ? mode : "now", sub };
}

function filterPlaysByRange(plays, range) {
  const now = Date.now();
  if (range === "7d") {
    const cut = now - 7 * 86400000;
    return { plays: plays.filter(p => parseLocalTs(p.played_at) >= cut), label: "ÚLTIMOS 7 DÍAS" };
  }
  if (range === "30d") {
    const cut = now - 30 * 86400000;
    return { plays: plays.filter(p => parseLocalTs(p.played_at) >= cut), label: "ÚLTIMOS 30 DÍAS" };
  }
  if (range === "ytd" || range === "year") {
    const y = new Date().getFullYear();
    const cut = new Date(y, 0, 1).getTime();
    return { plays: plays.filter(p => parseLocalTs(p.played_at) >= cut), label: `AÑO ${y}` };
  }
  return { plays, label: "HISTÓRICO TOTAL" };
}

async function fetchVaultData() {
  const [vRes, pRes] = await Promise.all([
    authedGet("/rest/v1/vinyls?select=id,title,artist,year,format,status,duration_minutes,current_price,cover_image,is_hidden&order=id.asc"),
    authedGet("/rest/v1/plays?select=id,vinyl_id,played_at&order=played_at.desc,id.desc&limit=5000")
  ]);
  if (vRes.status === 401 || pRes.status === 401) return { authError: true };
  if (vRes.status !== 200 || !Array.isArray(vRes.data)) {
    return { errMsg: `Error cargando vinilos (HTTP ${vRes.status})` };
  }
  const vinyls = vRes.data.filter(v => !v.is_hidden);
  const visIds = new Set(vinyls.map(v => v.id));
  const plays = (Array.isArray(pRes.data) ? pRes.data : []).filter(p => visIds.has(p.vinyl_id));

  const active = vinyls.filter(v => v.status === 0 || v.status === 1);
  const owned = vinyls.filter(v => v.status === 0);
  const totalValue = active.reduce((s, v) => s + Number(v.current_price || 0), 0);

  const byId = {};
  vinyls.forEach(v => { byId[v.id] = v; });

  // Recuentos por vinilo
  const playCounts = {};
  const lastPlayedByVinyl = {};
  for (const p of plays) {
    playCounts[p.vinyl_id] = (playCounts[p.vinyl_id] || 0) + 1;
    if (!lastPlayedByVinyl[p.vinyl_id]) lastPlayedByVinyl[p.vinyl_id] = p.played_at;
  }

  let featured = null;
  let isPlayingNow = false;
  let progressPct = 0;
  let remainingMin = 0;
  let lastPlayedMs = 0;

  if (plays.length > 0) {
    // Buscar primero si alguna reproducción está sonando ahora mismo (tolera ±2 min de desfase entre dispositivos)
    for (const p of plays) {
      const v = byId[p.vinyl_id];
      if (!v) continue;
      const ms = parseLocalTs(p.played_at);
      if (isNaN(ms)) continue;
      const durMin = Number(v.duration_minutes) > 0 ? Number(v.duration_minutes) : 40;
      const durSec = durMin * 60;
      const elapsedSec = (Date.now() - ms) / 1000;
      if (elapsedSec >= -120 && elapsedSec < durSec) {
        featured = v;
        lastPlayedMs = ms;
        isPlayingNow = true;
        const clamped = Math.max(0, elapsedSec);
        progressPct = Math.min(1, clamped / durSec);
        remainingMin = Math.max(1, Math.ceil((durSec - clamped) / 60));
        break;
      }
    }
    if (!featured) {
      const lp = plays[0];
      featured = byId[lp.vinyl_id] || null;
      lastPlayedMs = parseLocalTs(lp.played_at);
    }
  }
  if (!featured && owned.length > 0) featured = dailyPick(owned);

  const suggestion = dailyPick(owned.filter(v => !featured || v.id !== featured.id)) || featured;

  return {
    authError: false,
    errMsg: "",
    vinyls,
    owned,
    plays,
    byId,
    playCounts,
    lastPlayedByVinyl,
    ownedCount: owned.length,
    totalPlays: plays.length,
    totalValue,
    featured,
    isPlayingNow,
    progressPct,
    remainingMin,
    lastPlayedMs,
    suggestion,
    recentPlays: plays.slice(0, 4).map(p => ({ ...p, vinyl: byId[p.vinyl_id] })).filter(x => x.vinyl)
  };
}

// ==================== UI HELPERS ====================
function makeBgGradient(c1, c2) {
  const g = new LinearGradient();
  g.locations = [0, 1];
  g.colors = [new Color(c1), new Color(c2)];
  return g;
}

function drawProgressBar(pct, width = 160, height = 5, colorHex = "#ef4444") {
  const dc = new DrawContext();
  dc.size = new Size(width, height);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const bg = new Path();
  bg.addRoundedRect(new Rect(0, 0, width, height), height / 2, height / 2);
  dc.addPath(bg);
  dc.setFillColor(new Color("#ffffff", 0.14));
  dc.fillPath();

  const fw = Math.max(height, Math.round(width * Math.max(0, Math.min(1, pct))));
  const fg = new Path();
  fg.addRoundedRect(new Rect(0, 0, fw, height), height / 2, height / 2);
  dc.addPath(fg);
  dc.setFillColor(new Color(colorHex));
  dc.fillPath();
  return dc.getImage();
}

function addCover(stack, img, size, radius = null) {
  const r = radius !== null ? radius : Math.round(size * 0.14);
  const box = stack.addStack();
  box.size = new Size(size, size);
  box.cornerRadius = r;
  box.backgroundColor = new Color("#1c2333");
  box.centerAlignContent();
  if (img) {
    const im = box.addImage(img);
    im.imageSize = new Size(size, size);
    im.cornerRadius = r;
    im.applyFillingContentMode();
  } else {
    const t = box.addText("●");
    t.font = Font.boldSystemFont(Math.round(size * 0.32));
    t.textColor = new Color("#38bdf8");
  }
  return box;
}

function buildMessageWidget(title, subtitle) {
  const w = new ListWidget();
  w.backgroundGradient = makeBgGradient("#111726", "#0d0f14");
  w.setPadding(14, 14, 14, 14);
  const t1 = w.addText(title);
  t1.font = Font.boldSystemFont(11);
  t1.textColor = new Color("#38bdf8");
  w.addSpacer(6);
  const t2 = w.addText(subtitle);
  t2.font = Font.semiboldSystemFont(13);
  t2.textColor = Color.white();
  return w;
}

// ==================== MODE 1: NOW / LAST PLAYED ====================
async function renderNowWidget(d, family) {
  const w = new ListWidget();
  w.url = getWebUrl();
  w.refreshAfterDate = new Date(Date.now() + (d.isPlayingNow ? 5 : 20) * 60000);

  if (family === "accessoryRectangular") {
    const h = w.addText(d.isPlayingNow ? "● SONANDO AHORA" : "VINYL VAULT");
    h.font = Font.boldSystemFont(10);
    const l1 = w.addText(d.featured ? d.featured.title : `${d.ownedCount} vinilos`);
    l1.font = Font.semiboldSystemFont(13);
    l1.lineLimit = 1;
    const l2 = w.addText(d.featured ? `${d.featured.artist} · ${d.totalPlays} esc.` : `${d.totalPlays} escuchas`);
    l2.font = Font.systemFont(11);
    l2.lineLimit = 1;
    return w;
  }

  const paths = [];
  if (d.featured && d.featured.cover_image) paths.push(d.featured.cover_image);
  if (family === "large" && d.suggestion && d.suggestion.cover_image) paths.push(d.suggestion.cover_image);
  const covers = await loadCoversBatch(paths);
  const featuredImg = d.featured ? (covers[d.featured.cover_image] || null) : null;
  const suggestionImg = d.suggestion ? (covers[d.suggestion.cover_image] || null) : null;

  w.backgroundGradient = d.isPlayingNow
    ? makeBgGradient("#210d17", "#0d0f14")
    : makeBgGradient("#111726", "#0d0f14");
  const accent = d.isPlayingNow ? new Color("#ef4444") : new Color("#38bdf8");
  const muted = new Color("#94a3b8");

  if (family === "small") {
    w.setPadding(12, 12, 12, 12);
    const top = w.addStack();
    top.centerAlignContent();
    addCover(top, featuredImg, 54);
    top.addSpacer(8);
    const meta = top.addStack();
    meta.layoutVertically();
    const badge = meta.addText(d.isPlayingNow ? "● EN VIVO" : "ÚLTIMO");
    badge.font = Font.boldSystemFont(9);
    badge.textColor = accent;
    meta.addSpacer(3);
    const cnt = meta.addText(`${d.ownedCount}`);
    cnt.font = Font.boldSystemFont(20);
    cnt.textColor = Color.white();
    const lbl = meta.addText("vinilos");
    lbl.font = Font.mediumSystemFont(10);
    lbl.textColor = muted;

    w.addSpacer(8);
    const tt = w.addText(d.featured ? d.featured.title : "Tu colección");
    tt.font = Font.boldSystemFont(13);
    tt.textColor = Color.white();
    tt.lineLimit = 1;
    const ar = w.addText(d.featured ? d.featured.artist : "Sin escuchas aún");
    ar.font = Font.mediumSystemFont(11);
    ar.textColor = muted;
    ar.lineLimit = 1;

    w.addSpacer();
    if (d.isPlayingNow) {
      const bar = w.addImage(drawProgressBar(d.progressPct, 130, 4));
      bar.imageSize = new Size(130, 4);
    } else {
      const ft = w.addText(d.lastPlayedMs ? `${fmtRelTime(d.lastPlayedMs)} · ${d.totalPlays} esc.` : `${d.totalPlays} escuchas`);
      ft.font = Font.mediumSystemFont(10);
      ft.textColor = new Color("#38bdf8");
      ft.lineLimit = 1;
    }
    return w;
  }

  w.setPadding(14, 14, 14, 14);
  const row = w.addStack();
  row.centerAlignContent();
  addCover(row, featuredImg, 108);
  row.addSpacer(12);

  const info = row.addStack();
  info.layoutVertically();

  const statusTxt = d.isPlayingNow
    ? `● SONANDO AHORA · -${d.remainingMin} min`
    : (d.lastPlayedMs ? `ÚLTIMO VINILO · ${fmtRelTime(d.lastPlayedMs).toUpperCase()}` : "VINYL VAULT");
  const st = info.addText(statusTxt);
  st.font = Font.boldSystemFont(10);
  st.textColor = accent;
  st.lineLimit = 1;

  info.addSpacer(4);
  const title = info.addText(d.featured ? d.featured.title : "Sin discos aún");
  title.font = Font.boldSystemFont(16);
  title.textColor = Color.white();
  title.lineLimit = 2;

  const artist = info.addText(d.featured ? d.featured.artist : "Añade tu primer vinilo");
  artist.font = Font.mediumSystemFont(12);
  artist.textColor = muted;
  artist.lineLimit = 1;

  info.addSpacer(8);
  if (d.isPlayingNow) {
    const bar = info.addImage(drawProgressBar(d.progressPct, 170, 5));
    bar.imageSize = new Size(170, 5);
    info.addSpacer(6);
  }

  const kpis = info.addStack();
  kpis.spacing = 12;
  const addKpi = (val, lbl, col) => {
    const k = kpis.addStack();
    k.layoutVertically();
    const v = k.addText(String(val));
    v.font = Font.boldSystemFont(13);
    v.textColor = col;
    const l = k.addText(lbl);
    l.font = Font.mediumSystemFont(9);
    l.textColor = muted;
  };
  addKpi(d.ownedCount, "DISCOS", Color.white());
  addKpi(d.totalPlays, "ESCUCHAS", new Color("#38bdf8"));
  addKpi(fmtMoney(d.totalValue), "VALOR", new Color("#22c55e"));

  if (family === "large") {
    w.addSpacer(14);
    const sep = w.addStack();
    sep.size = new Size(300, 1);
    sep.backgroundColor = new Color("#ffffff", 0.08);
    w.addSpacer(12);

    if (d.suggestion) {
      const sh = w.addText("SUGERENCIA DEL DÍA");
      sh.font = Font.boldSystemFont(10);
      sh.textColor = new Color("#a855f7");
      w.addSpacer(6);

      const sr = w.addStack();
      sr.centerAlignContent();
      addCover(sr, suggestionImg, 46);
      sr.addSpacer(10);
      const si = sr.addStack();
      si.layoutVertically();
      const stt = si.addText(d.suggestion.title);
      stt.font = Font.boldSystemFont(13);
      stt.textColor = Color.white();
      stt.lineLimit = 1;
      const sar = si.addText(d.suggestion.artist);
      sar.font = Font.mediumSystemFont(11);
      sar.textColor = muted;
      sar.lineLimit = 1;
    }

    if (d.recentPlays.length > 0) {
      w.addSpacer(12);
      const rh = w.addText("ÚLTIMAS ESCUCHAS");
      rh.font = Font.boldSystemFont(10);
      rh.textColor = muted;
      w.addSpacer(4);
      for (const rp of d.recentPlays.slice(0, 3)) {
        const line = w.addStack();
        const lt = line.addText(`• ${rp.vinyl.title} — ${rp.vinyl.artist}`);
        lt.font = Font.mediumSystemFont(11);
        lt.textColor = new Color("#e2e8f0");
        lt.lineLimit = 1;
        line.addSpacer();
        const dt = line.addText(fmtRelTime(parseLocalTs(rp.played_at)));
        dt.font = Font.systemFont(10);
        dt.textColor = muted;
        w.addSpacer(3);
      }
    }
  }
  return w;
}

// ==================== MODE 2: STATS.FM STYLE ====================
async function renderStatsWidget(d, family, subRange) {
  const { plays, label } = filterPlaysByRange(d.plays, subRange);
  let totalMin = 0;
  const uniqueAlbums = new Set();
  const uniqueArtists = new Set();
  const albumCounts = {};

  for (const p of plays) {
    const v = d.byId[p.vinyl_id];
    if (!v) continue;
    totalMin += Number(v.duration_minutes) > 0 ? Number(v.duration_minutes) : 40;
    uniqueAlbums.add(v.id);
    if (v.artist) uniqueArtists.add(v.artist.trim().toLowerCase());
    albumCounts[v.id] = (albumCounts[v.id] || 0) + 1;
  }
  const totalHours = (totalMin / 60).toFixed(1);

  const w = new ListWidget();
  w.url = getWebUrl();
  w.refreshAfterDate = new Date(Date.now() + 30 * 60000);
  w.backgroundGradient = makeBgGradient("#0f172a", "#0b0e14");

  if (family === "accessoryRectangular") {
    const h = w.addText(`VINYL VAULT · ${label}`);
    h.font = Font.boldSystemFont(9);
    const l1 = w.addText(`${fmtNum(totalMin)} min · ${fmtNum(plays.length)} esc.`);
    l1.font = Font.semiboldSystemFont(13);
    const l2 = w.addText(`${uniqueAlbums.size} álbumes · ${uniqueArtists.size} artistas`);
    l2.font = Font.systemFont(11);
    return w;
  }

  const muted = new Color("#94a3b8");
  w.setPadding(12, 13, 12, 13);

  const hdr = w.addStack();
  hdr.centerAlignContent();
  const hTitle = hdr.addText("VINYL VAULT STATS");
  hTitle.font = Font.boldSystemFont(10);
  hTitle.textColor = new Color("#22c55e");
  hdr.addSpacer();
  const hRng = hdr.addText(label);
  hRng.font = Font.boldSystemFont(9);
  hRng.textColor = muted;
  w.addSpacer(8);

  const makeStatTile = (parent, value, sub, caption, colorHex, compact) => {
    const card = parent.addStack();
    card.layoutVertically();
    card.backgroundColor = new Color("#1e293b", 0.55);
    card.cornerRadius = 10;
    card.setPadding(compact ? 7 : 9, compact ? 8 : 11, compact ? 7 : 9, compact ? 8 : 11);
    const vRow = card.addStack();
    vRow.bottomAlignContent();
    const vTxt = vRow.addText(String(value));
    vTxt.font = Font.boldSystemFont(compact ? 16 : 20);
    vTxt.textColor = new Color(colorHex);
    vTxt.minimumScaleFactor = 0.7;
    vTxt.lineLimit = 1;
    if (sub && !compact) {
      vRow.addSpacer(4);
      const sTxt = vRow.addText(sub);
      sTxt.font = Font.mediumSystemFont(10);
      sTxt.textColor = muted;
    }
    card.addSpacer(2);
    const cTxt = card.addText(caption);
    cTxt.font = Font.mediumSystemFont(compact ? 9 : 10);
    cTxt.textColor = new Color("#cbd5e1");
    cTxt.lineLimit = 1;
    card.addSpacer();
  };

  const compact = (family === "small");
  const r1 = w.addStack();
  r1.spacing = 8;
  makeStatTile(r1, fmtNum(totalMin), `(${totalHours}h)`, "Minutos", "#22c55e", compact);
  makeStatTile(r1, fmtNum(plays.length), "", "Reproducciones", "#38bdf8", compact);

  w.addSpacer(8);
  const r2 = w.addStack();
  r2.spacing = 8;
  makeStatTile(r2, fmtNum(uniqueAlbums.size), "", "Álbumes distintos", "#a855f7", compact);
  makeStatTile(r2, fmtNum(uniqueArtists.size), "", "Artistas distintos", "#f59e0b", compact);

  if (family === "large") {
    const topIds = Object.entries(albumCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, cnt]) => ({ vinyl: d.byId[Number(id)], cnt }))
      .filter(x => x.vinyl);
    const covers = await loadCoversBatch(topIds.map(x => x.vinyl.cover_image));

    w.addSpacer(14);
    const th = w.addText("TOP ÁLBUMES DEL PERIODO");
    th.font = Font.boldSystemFont(10);
    th.textColor = muted;
    w.addSpacer(8);

    for (let i = 0; i < topIds.length; i++) {
      const item = topIds[i];
      const tr = w.addStack();
      tr.centerAlignContent();
      const rk = tr.addText(`#${i + 1}`);
      rk.font = Font.boldSystemFont(13);
      rk.textColor = i === 0 ? new Color("#f59e0b") : muted;
      tr.addSpacer(8);
      addCover(tr, covers[item.vinyl.cover_image], 36, 6);
      tr.addSpacer(10);
      const ti = tr.addStack();
      ti.layoutVertically();
      const tn = ti.addText(item.vinyl.title);
      tn.font = Font.boldSystemFont(12);
      tn.textColor = Color.white();
      tn.lineLimit = 1;
      const ta = ti.addText(item.vinyl.artist);
      ta.font = Font.mediumSystemFont(10);
      ta.textColor = muted;
      ta.lineLimit = 1;
      tr.addSpacer();
      const tc = tr.addText(`${item.cnt}×`);
      tc.font = Font.boldSystemFont(13);
      tc.textColor = new Color("#38bdf8");
      if (i < topIds.length - 1) w.addSpacer(8);
    }
  }
  return w;
}

// ==================== MODE 3: GALLERY / COVER WALL ====================
async function renderGalleryWidget(d, family, subMode) {
  const w = new ListWidget();
  w.url = getWebUrl();
  w.refreshAfterDate = new Date(Date.now() + 30 * 60000);
  w.backgroundGradient = makeBgGradient("#0f131c", "#090b10");

  const cols = family === "small" ? 2 : 4;
  const rows = family === "large" ? 4 : 2;
  const need = cols * rows;

  let pool = d.owned.filter(v => v.cover_image);
  if (subMode === "top") {
    pool = [...pool].sort((a, b) => (d.playCounts[b.id] || 0) - (d.playCounts[a.id] || 0));
  } else if (subMode === "recent") {
    const seen = new Set();
    const rec = [];
    for (const p of d.plays) {
      const v = d.byId[p.vinyl_id];
      if (v && v.cover_image && !seen.has(v.id)) { seen.add(v.id); rec.push(v); }
    }
    pool = rec.concat(pool.filter(v => !seen.has(v.id)));
  } else {
    // Rotación determinista cada hora
    const hrSeed = Math.floor(Date.now() / 3600000);
    pool = [...pool].sort((a, b) => ((a.id * 2654435761 + hrSeed) % 997) - ((b.id * 2654435761 + hrSeed) % 997));
  }

  const chosen = pool.slice(0, need);
  const covers = await loadCoversBatch(chosen.map(v => v.cover_image));

  const pad = family === "small" ? 10 : 12;
  const gap = family === "small" ? 7 : 8;
  const tile = family === "small" ? 62 : (family === "medium" ? 64 : 70);
  w.setPadding(pad, pad, pad, pad);

  for (let r = 0; r < rows; r++) {
    const row = w.addStack();
    row.spacing = gap;
    for (let c = 0; c < cols; c++) {
      const v = chosen[r * cols + c];
      addCover(row, v ? covers[v.cover_image] : null, tile, 8);
    }
    if (r < rows - 1) w.addSpacer(gap);
  }
  return w;
}

// ==================== MODE 4: TOP VINYLS RANKING ====================
async function renderTopWidget(d, family) {
  const w = new ListWidget();
  w.url = getWebUrl();
  w.refreshAfterDate = new Date(Date.now() + 30 * 60000);
  w.backgroundGradient = makeBgGradient("#141226", "#0d0f14");
  w.setPadding(12, 14, 12, 14);
  const muted = new Color("#94a3b8");

  const ranked = d.vinyls
    .map(v => ({ vinyl: v, cnt: d.playCounts[v.id] || 0 }))
    .filter(x => x.cnt > 0)
    .sort((a, b) => b.cnt - a.cnt);

  const count = family === "small" ? 1 : (family === "medium" ? 3 : 5);
  const top = ranked.slice(0, count);
  const maxCnt = top.length ? top[0].cnt : 1;
  const covers = await loadCoversBatch(top.map(x => x.vinyl.cover_image));

  const hdr = w.addText("TOP VINILOS MÁS ESCUCHADOS");
  hdr.font = Font.boldSystemFont(10);
  hdr.textColor = new Color("#f59e0b");
  w.addSpacer(8);

  if (!top.length) {
    const em = w.addText("Aún no hay escuchas registradas");
    em.font = Font.mediumSystemFont(12);
    em.textColor = muted;
    return w;
  }

  if (family === "small") {
    const item = top[0];
    const r = w.addStack();
    r.centerAlignContent();
    addCover(r, covers[item.vinyl.cover_image], 56);
    r.addSpacer(8);
    const meta = r.addStack();
    meta.layoutVertically();
    const rk = meta.addText("#1");
    rk.font = Font.boldSystemFont(12);
    rk.textColor = new Color("#f59e0b");
    const c = meta.addText(`${item.cnt}×`);
    c.font = Font.boldSystemFont(20);
    c.textColor = Color.white();
    w.addSpacer(8);
    const tt = w.addText(item.vinyl.title);
    tt.font = Font.boldSystemFont(13);
    tt.textColor = Color.white();
    tt.lineLimit = 1;
    const ar = w.addText(item.vinyl.artist);
    ar.font = Font.mediumSystemFont(11);
    ar.textColor = muted;
    ar.lineLimit = 1;
    return w;
  }

  for (let i = 0; i < top.length; i++) {
    const item = top[i];
    const row = w.addStack();
    row.centerAlignContent();
    addCover(row, covers[item.vinyl.cover_image], family === "large" ? 44 : 32, 6);
    row.addSpacer(10);
    const col = row.addStack();
    col.layoutVertically();
    const tRow = col.addStack();
    const tt = tRow.addText(`${i + 1}. ${item.vinyl.title}`);
    tt.font = Font.boldSystemFont(12);
    tt.textColor = Color.white();
    tt.lineLimit = 1;
    tRow.addSpacer();
    const cnt = tRow.addText(`${item.cnt} esc.`);
    cnt.font = Font.boldSystemFont(11);
    cnt.textColor = new Color("#38bdf8");
    const ar = col.addText(item.vinyl.artist);
    ar.font = Font.mediumSystemFont(10);
    ar.textColor = muted;
    ar.lineLimit = 1;
    col.addSpacer(3);
    const bar = col.addImage(drawProgressBar(item.cnt / maxCnt, 210, 4, i === 0 ? "#f59e0b" : "#38bdf8"));
    bar.imageSize = new Size(210, 4);
    if (i < top.length - 1) w.addSpacer(family === "large" ? 10 : 6);
  }
  return w;
}

// ==================== MODE 5: DAILY PICK ====================
async function renderDailyWidget(d, family) {
  const w = new ListWidget();
  w.url = getWebUrl();
  w.refreshAfterDate = new Date(Date.now() + 60 * 60000);
  w.backgroundGradient = makeBgGradient("#1b1228", "#0d0f14");
  w.setPadding(14, 14, 14, 14);
  const muted = new Color("#94a3b8");

  const pick = dailyPick(d.owned);
  if (!pick) return buildMessageWidget("DISCO DEL DÍA", "Añade vinilos a tu colección");
  const covers = await loadCoversBatch([pick.cover_image]);
  const img = covers[pick.cover_image] || null;
  const cnt = d.playCounts[pick.id] || 0;
  const last = d.lastPlayedByVinyl[pick.id] ? fmtRelTime(parseLocalTs(d.lastPlayedByVinyl[pick.id])) : "Nunca escuchado";

  if (family === "small") {
    const h = w.addText("DISCO DEL DÍA");
    h.font = Font.boldSystemFont(9);
    h.textColor = new Color("#c084fc");
    w.addSpacer(6);
    const r = w.addStack();
    r.centerAlignContent();
    addCover(r, img, 54);
    r.addSpacer(8);
    const m = r.addStack();
    m.layoutVertically();
    const y = m.addText(pick.year ? String(pick.year) : "LP");
    y.font = Font.boldSystemFont(14);
    y.textColor = Color.white();
    const pc = m.addText(`${cnt} esc.`);
    pc.font = Font.mediumSystemFont(10);
    pc.textColor = new Color("#c084fc");
    w.addSpacer(8);
    const tt = w.addText(pick.title);
    tt.font = Font.boldSystemFont(13);
    tt.textColor = Color.white();
    tt.lineLimit = 1;
    const ar = w.addText(pick.artist);
    ar.font = Font.mediumSystemFont(11);
    ar.textColor = muted;
    ar.lineLimit = 1;
    return w;
  }

  const row = w.addStack();
  row.centerAlignContent();
  addCover(row, img, family === "large" ? 130 : 108);
  row.addSpacer(14);
  const info = row.addStack();
  info.layoutVertically();
  const h = info.addText("DISCO DEL DÍA · SUGERENCIA");
  h.font = Font.boldSystemFont(10);
  h.textColor = new Color("#c084fc");
  info.addSpacer(5);
  const tt = info.addText(pick.title);
  tt.font = Font.boldSystemFont(17);
  tt.textColor = Color.white();
  tt.lineLimit = 2;
  const ar = info.addText(pick.artist);
  ar.font = Font.semiboldSystemFont(13);
  ar.textColor = muted;
  ar.lineLimit = 1;
  info.addSpacer(8);
  const meta = info.addText([pick.year || "", pick.format || "", `${pick.duration_minutes || 40} min`].filter(Boolean).join(" · "));
  meta.font = Font.mediumSystemFont(11);
  meta.textColor = new Color("#e2e8f0");
  info.addSpacer(4);
  const st = info.addText(`${cnt} escuchas · ${last}`);
  st.font = Font.mediumSystemFont(11);
  st.textColor = new Color("#38bdf8");
  return w;
}

async function buildByMode(data, family, paramStr) {
  if (data.authError) return buildMessageWidget("VINYL VAULT", "Abre Scriptable y pulsa ▶ para iniciar sesión");
  if (data.errMsg) return buildMessageWidget("VINYL VAULT", data.errMsg);
  const { mode, sub } = parseModeParam(paramStr);
  if (mode === "stats") return await renderStatsWidget(data, family, sub);
  if (mode === "gallery") return await renderGalleryWidget(data, family, sub);
  if (mode === "top") return await renderTopWidget(data, family);
  if (mode === "daily") return await renderDailyWidget(data, family);
  return await renderNowWidget(data, family);
}

async function interactiveSetup() {
  const a = new Alert();
  a.title = "Vinyl Vault — Iniciar Sesión";
  a.message = "Tu contraseña solo se usa una vez para obtener el token, guardado cifrado en el Llavero de iOS.";
  a.addTextField("Correo electrónico", kcGet(KC_EMAIL));
  a.addSecureTextField("Contraseña", "");
  a.addTextField("URL de tu Vinyl Vault Web", getWebUrl());
  a.addAction("Conectar");
  a.addCancelAction("Cancelar");
  const idx = await a.presentAlert();
  if (idx !== 0) return false;
  const email = a.textFieldValue(0).trim();
  const pass = a.textFieldValue(1);
  const wurl = a.textFieldValue(2).trim();
  if (wurl) kcSet(KC_WEBURL, wurl);
  const ok = await signIn(email, pass);
  if (!ok) {
    const err = new Alert();
    err.title = "Error al iniciar sesión";
    err.message = "Comprueba tu correo y contraseña.";
    err.addAction("OK");
    await err.presentAlert();
  }
  return ok;
}

async function main() {
  if (config.runsInWidget) {
    if (!kcGet(KC_REFRESH) && !kcGet(KC_ACCESS)) {
      Script.setWidget(buildMessageWidget("VINYL VAULT", "Abre Scriptable y pulsa ▶ para iniciar sesión"));
      Script.complete();
      return;
    }
    const data = await fetchVaultData();
    const w = await buildByMode(data, config.widgetFamily || "medium", args.widgetParameter);
    Script.setWidget(w);
    Script.complete();
    return;
  }

  if (!kcGet(KC_REFRESH) && !kcGet(KC_ACCESS)) {
    const ok = await interactiveSetup();
    if (!ok) return;
  }

  const menu = new Alert();
  menu.title = "Vinyl Vault Widget";
  menu.message = `Conectado: ${kcGet(KC_EMAIL) || "usuario"}\nModo por defecto: ${kcGet(KC_DEFMODE) || "now"}`;
  menu.addAction("Vista previa: Sonando / Último (now)");
  menu.addAction("Vista previa: Stats.fm (stats)");
  menu.addAction("Vista previa: Galería portadas (gallery)");
  menu.addAction("Vista previa: Top vinilos (top)");
  menu.addAction("Vista previa: Disco del día (daily)");
  menu.addAction("Cambiar modo por defecto");
  menu.addAction("Cambiar URL de la web");
  menu.addAction("Vaciar caché de portadas");
  menu.addDestructiveAction("Cerrar sesión");
  menu.addCancelAction("Cerrar");
  const pick = await menu.presentSheet();

  if (pick >= 0 && pick <= 4) {
    const modes = ["now", "stats", "gallery", "top", "daily"];
    const sz = new Alert();
    sz.title = `Tamaño de vista previa (${modes[pick]})`;
    sz.addAction("Pequeño");
    sz.addAction("Mediano");
    sz.addAction("Grande");
    sz.addCancelAction("Cancelar");
    const si = await sz.presentSheet();
    if (si < 0) return;
    const fam = si === 0 ? "small" : (si === 1 ? "medium" : "large");
    const data = await fetchVaultData();
    const w = await buildByMode(data, fam, modes[pick]);
    if (fam === "small") await w.presentSmall();
    else if (fam === "large") await w.presentLarge();
    else await w.presentMedium();
  } else if (pick === 5) {
    const m = new Alert();
    m.title = "Modo por defecto (si Parameter está vacío)";
    m.message = "Puedes usar: now, stats, stats:30d, stats:ytd, gallery, gallery:top, gallery:recent, top, daily";
    m.addTextField("Modo", kcGet(KC_DEFMODE) || "now");
    m.addAction("Guardar");
    m.addCancelAction("Cancelar");
    if ((await m.presentAlert()) === 0) kcSet(KC_DEFMODE, m.textFieldValue(0).trim() || "now");
  } else if (pick === 6) {
    const u = new Alert();
    u.title = "URL de Vinyl Vault Web";
    u.addTextField("https://...", getWebUrl());
    u.addAction("Guardar");
    u.addCancelAction("Cancelar");
    if ((await u.presentAlert()) === 0) kcSet(KC_WEBURL, u.textFieldValue(0).trim());
  } else if (pick === 7) {
    if (fm.fileExists(CACHE_DIR)) fm.remove(CACHE_DIR);
    fm.createDirectory(CACHE_DIR, true);
  } else if (pick === 8) {
    kcSet(KC_ACCESS, "");
    kcSet(KC_REFRESH, "");
    kcSet(KC_EMAIL, "");
  }
}

await main();
