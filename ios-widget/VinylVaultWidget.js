// Vinyl Vault — Widget nativo para iOS (Scriptable)
// Compatible con tamaño Pequeño, Mediano, Grande y Pantalla de Bloqueo.
// Instalación:
//   1. Descarga "Scriptable" (gratis en la App Store).
//   2. Crea un nuevo script llamado "Vinyl Vault", pega este archivo y pulsa Play (▶) para iniciar sesión.
//   3. En tu pantalla de inicio de iPhone: mantén pulsado -> "+" -> Scriptable -> elige tamaño -> selecciona "Vinyl Vault".

const SUPA_URL = "https://obfmdeqbnwlwksczduod.supabase.co";
const SUPA_KEY = "sb_publishable_TAHMYJLlVJq1HYRh2VSNKA_cFNVCvPe";
const DEFAULT_WEB_URL = "https://urililol.github.io/";

const KC_ACCESS  = "vv_widget_access_token";
const KC_REFRESH = "vv_widget_refresh_token";
const KC_EMAIL   = "vv_widget_email";
const KC_WEBURL  = "vv_widget_web_url";

const fm = FileManager.local();
const CACHE_DIR = fm.joinPath(fm.documentsDirectory(), "vv_widget_covers");
if (!fm.fileExists(CACHE_DIR)) fm.createDirectory(CACHE_DIR, true);

function kcGet(k) { return Keychain.contains(k) ? Keychain.get(k) : ""; }
function kcSet(k, v) { if (v) Keychain.set(k, String(v)); else if (Keychain.contains(k)) Keychain.remove(k); }

function getWebUrl() {
  return kcGet(KC_WEBURL) || DEFAULT_WEB_URL;
}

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

async function loadCoverImage(coverPath) {
  if (!coverPath) return null;
  const safeName = coverPath.replace(/[^a-zA-Z0-9._-]/g, "_");
  const localPath = fm.joinPath(CACHE_DIR, safeName);
  if (fm.fileExists(localPath)) {
    try { return fm.readImage(localPath); } catch (_) {}
  }

  let url = "";
  if (coverPath.startsWith("https://") || coverPath.startsWith("http://")) {
    url = coverPath;
  } else {
    const token = kcGet(KC_ACCESS);
    const res = await supaFetch(`/storage/v1/object/sign/covers/${encodeURI(coverPath)}`, {
      method: "POST",
      token,
      body: { expiresIn: 300 }
    });
    if (res.status === 200 && res.data && res.data.signedURL) {
      url = res.data.signedURL.startsWith("http")
        ? res.data.signedURL
        : `${SUPA_URL}/storage/v1${res.data.signedURL}`;
    }
  }
  if (!url) return null;

  try {
    const req = new Request(url);
    const img = await req.loadImage();
    if (img) {
      try { fm.writeImage(localPath, img); } catch (_) {}
      return img;
    }
  } catch (_) {}
  return null;
}

function parseLocalTs(s) {
  if (!s) return NaN;
  const clean = s.length === 10 ? `${s}T12:00:00` : s.replace(" ", "T");
  return new Date(clean).getTime();
}

function fmtMoney(v) {
  return `${Math.round(Number(v || 0)).toLocaleString("es-ES")} €`;
}

function fmtRelTime(ms) {
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60000));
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

async function fetchVaultData() {
  const [vRes, pRes, cRes] = await Promise.all([
    authedGet("/rest/v1/vinyls?select=id,title,artist,status,duration_min,current_price,cover_image&order=id.asc"),
    authedGet("/rest/v1/plays?select=vinyl_id,played_at&order=played_at.desc&limit=10"),
    authedGet("/rest/v1/plays?select=id")
  ]);
  if (vRes.status === 401) return { authError: true };
  const vinyls = Array.isArray(vRes.data) ? vRes.data : [];
  const recentPlays = Array.isArray(pRes.data) ? pRes.data : [];
  const totalPlays = Array.isArray(cRes.data) ? cRes.data.length : recentPlays.length;

  const active = vinyls.filter(v => v.status === 0 || v.status === 1);
  const owned = vinyls.filter(v => v.status === 0);
  const totalValue = active.reduce((s, v) => s + Number(v.current_price || 0), 0);

  const byId = {};
  vinyls.forEach(v => { byId[v.id] = v; });

  let featured = null;
  let isPlayingNow = false;
  let progressPct = 0;
  let remainingMin = 0;
  let lastPlayedMs = 0;

  if (recentPlays.length > 0) {
    const lp = recentPlays[0];
    featured = byId[lp.vinyl_id] || null;
    lastPlayedMs = parseLocalTs(lp.played_at);
    if (featured && !isNaN(lastPlayedMs)) {
      const durMin = Number(featured.duration_min || 40);
      const elapsedSec = (Date.now() - lastPlayedMs) / 1000;
      const durSec = durMin * 60;
      if (elapsedSec >= 0 && elapsedSec < durSec) {
        isPlayingNow = true;
        progressPct = Math.min(1, elapsedSec / durSec);
        remainingMin = Math.max(1, Math.ceil((durSec - elapsedSec) / 60));
      }
    }
  }
  if (!featured && owned.length > 0) featured = dailyPick(owned);

  const suggestion = dailyPick(owned.filter(v => !featured || v.id !== featured.id)) || featured;
  const [featuredImg, suggestionImg] = await Promise.all([
    featured ? loadCoverImage(featured.cover_image) : Promise.resolve(null),
    (suggestion && (!featured || suggestion.id !== featured.id))
      ? loadCoverImage(suggestion.cover_image)
      : Promise.resolve(null)
  ]);

  return {
    authError: false,
    ownedCount: owned.length,
    totalPlays,
    totalValue,
    featured,
    featuredImg,
    isPlayingNow,
    progressPct,
    remainingMin,
    lastPlayedMs,
    suggestion,
    suggestionImg: suggestionImg || featuredImg,
    recentPlays: recentPlays.slice(0, 3).map(p => ({ ...p, vinyl: byId[p.vinyl_id] })).filter(x => x.vinyl)
  };
}

function makeBgGradient(isPlaying) {
  const g = new LinearGradient();
  g.locations = [0, 1];
  g.colors = isPlaying
    ? [new Color("#190d16"), new Color("#0d0f14")]
    : [new Color("#111726"), new Color("#0d0f14")];
  return g;
}

function drawProgressBar(pct, width = 160, height = 5) {
  const dc = new DrawContext();
  dc.size = new Size(width, height);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const bg = new Path();
  bg.addRoundedRect(new Rect(0, 0, width, height), height / 2, height / 2);
  dc.addPath(bg);
  dc.setFillColor(new Color("#ffffff", 0.16));
  dc.fillPath();

  const fw = Math.max(height, Math.round(width * Math.max(0, Math.min(1, pct))));
  const fg = new Path();
  fg.addRoundedRect(new Rect(0, 0, fw, height), height / 2, height / 2);
  dc.addPath(fg);
  dc.setFillColor(new Color("#ef4444"));
  dc.fillPath();
  return dc.getImage();
}

function addCover(stack, img, size) {
  const box = stack.addStack();
  box.size = new Size(size, size);
  box.cornerRadius = Math.round(size * 0.14);
  box.backgroundColor = new Color("#1c2333");
  box.centerAlignContent();
  if (img) {
    const im = box.addImage(img);
    im.imageSize = new Size(size, size);
    im.cornerRadius = Math.round(size * 0.14);
    im.applyFillingContentMode();
  } else {
    const t = box.addText("●");
    t.font = Font.boldSystemFont(Math.round(size * 0.35));
    t.textColor = new Color("#38bdf8");
  }
  return box;
}

function buildAuthNeededWidget() {
  const w = new ListWidget();
  w.backgroundGradient = makeBgGradient(false);
  w.setPadding(14, 14, 14, 14);
  const t1 = w.addText("VINYL VAULT");
  t1.font = Font.boldSystemFont(11);
  t1.textColor = new Color("#38bdf8");
  w.addSpacer(6);
  const t2 = w.addText("Abre Scriptable y pulsa ▶ para iniciar sesión");
  t2.font = Font.semiboldSystemFont(13);
  t2.textColor = Color.white();
  return w;
}

function buildWidget(d, family) {
  const w = new ListWidget();
  w.url = getWebUrl();
  const refreshMin = d.isPlayingNow ? 5 : 30;
  w.refreshAfterDate = new Date(Date.now() + refreshMin * 60000);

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

  w.backgroundGradient = makeBgGradient(d.isPlayingNow);
  const accent = d.isPlayingNow ? new Color("#ef4444") : new Color("#38bdf8");
  const muted = new Color("#94a3b8");

  if (family === "small") {
    w.setPadding(12, 12, 12, 12);
    const top = w.addStack();
    top.centerAlignContent();
    addCover(top, d.featuredImg, 54);
    top.addSpacer(8);
    const meta = top.addStack();
    meta.layoutVertically();
    const badge = meta.addText(d.isPlayingNow ? "● EN VIVO" : "VINYL VAULT");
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
      const ft = w.addText(`${d.totalPlays} escuchas · ${fmtMoney(d.totalValue)}`);
      ft.font = Font.mediumSystemFont(10);
      ft.textColor = new Color("#38bdf8");
      ft.lineLimit = 1;
    }
    return w;
  }

  // Medium & Large share the top header card
  w.setPadding(14, 14, 14, 14);
  const row = w.addStack();
  row.centerAlignContent();
  addCover(row, d.featuredImg, 108);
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
      const sh = w.addText("🎲 SUGERENCIA DEL DÍA");
      sh.font = Font.boldSystemFont(10);
      sh.textColor = new Color("#a855f7");
      w.addSpacer(6);

      const sr = w.addStack();
      sr.centerAlignContent();
      addCover(sr, d.suggestionImg, 46);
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
      for (const rp of d.recentPlays) {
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

async function interactiveSetup() {
  const a = new Alert();
  a.title = "Vinyl Vault — Iniciar Sesión";
  a.message = "Tu contraseña solo se usa una vez para obtener el token, que se guarda cifrado en el Llavero de iOS.";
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
      Script.setWidget(buildAuthNeededWidget());
      Script.complete();
      return;
    }
    const data = await fetchVaultData();
    const w = data.authError ? buildAuthNeededWidget() : buildWidget(data, config.widgetFamily || "medium");
    Script.setWidget(w);
    Script.complete();
    return;
  }

  // Ejecución manual dentro de Scriptable: login o menú de vista previa/ajustes
  if (!kcGet(KC_REFRESH) && !kcGet(KC_ACCESS)) {
    const ok = await interactiveSetup();
    if (!ok) return;
  }

  const menu = new Alert();
  menu.title = "Vinyl Vault Widget";
  menu.message = `Conectado como ${kcGet(KC_EMAIL) || "usuario"}`;
  menu.addAction("Vista previa: Mediano");
  menu.addAction("Vista previa: Pequeño");
  menu.addAction("Vista previa: Grande");
  menu.addAction("Cambiar URL de la web");
  menu.addAction("Vaciar caché de portadas");
  menu.addDestructiveAction("Cerrar sesión");
  menu.addCancelAction("Cerrar");
  const pick = await menu.presentSheet();

  if (pick === 0 || pick === 1 || pick === 2) {
    const fam = pick === 0 ? "medium" : (pick === 1 ? "small" : "large");
    const data = await fetchVaultData();
    const w = data.authError ? buildAuthNeededWidget() : buildWidget(data, fam);
    if (fam === "small") await w.presentSmall();
    else if (fam === "large") await w.presentLarge();
    else await w.presentMedium();
  } else if (pick === 3) {
    const u = new Alert();
    u.title = "URL de Vinyl Vault Web";
    u.addTextField("https://...", getWebUrl());
    u.addAction("Guardar");
    u.addCancelAction("Cancelar");
    if ((await u.presentAlert()) === 0) kcSet(KC_WEBURL, u.textFieldValue(0).trim());
  } else if (pick === 4) {
    if (fm.fileExists(CACHE_DIR)) fm.remove(CACHE_DIR);
    fm.createDirectory(CACHE_DIR, true);
  } else if (pick === 5) {
    kcSet(KC_ACCESS, "");
    kcSet(KC_REFRESH, "");
    kcSet(KC_EMAIL, "");
  }
}

await main();
