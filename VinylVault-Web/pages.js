/* Vinyl Vault Web - Devices, Artists, Modular Display, Tracking, Stats, Settings & Wrapped */

const APP_CHANGELOG_WEB = [
  { v: 'v3.6.2', t: 'Optimización extrema de Egress y compresión automática de portadas', items: [
    'Caché local persistente de portadas en el navegador (Cache Storage): 0 bytes de descarga en recargas.',
    'Compresión automática a JPEG (600×600) al subir nuevas portadas y herramienta 1-clic en Ajustes para comprimir las ya existentes en la nube.',
    'Sincronización Realtime quirúrgica por tabla y comprobación ligera por marcador sync_rev.',
    'Escritorio: compresión HTTP gzip/deflate y polling ligero cada 45s (~99,9% menos tráfico en reposo).'
  ] },
  { v: 'v3.6.1', t: 'Auditoría de seguridad completa (Web, Escritorio y Base de datos)', items: [
    'Content-Security-Policy, integridad SRI en scripts externos y bloqueo de incrustación en webs ajenas.',
    'Base de datos endurecida: portadas limitadas a imágenes de 5 MB, anti-spam en solicitudes y reportes, y sin privilegios anónimos en tablas.',
    'Funciones de administración con CORS restringido, validación estricta de IDs y borrado completo de datos del usuario.',
    'Escritorio: tokens cifrados con DPAPI y actualizador con verificación SHA-256.'
  ] },
  { v: 'v3.6.0', t: 'Sincronización en tiempo real, panel Admin y autocompletado global', items: [
    'Autocompletado inteligente en buscadores de Colección, Wishlist, Artistas, Expositor (salto directo a ubicación) y campo Artista al añadir/editar vinilos.',
    'Sincronización bidireccional en vivo con Supabase Realtime, borrados propagados y ajustes compartidos entre Web y Escritorio.',
    'Reproduciendo Ahora sincronizado en tiempo real al iniciar o eliminar escuchas.',
    'Panel Admin con uso de almacenamiento por usuario, vaciado de datos, revocación de acceso y límite de 1 solicitud por correo.'
  ]},
  { v: 'v3.5.3', t: 'Sincronización instantánea en vivo (Escritorio) y descarga sin conexión', items: [
    'La app de escritorio sincroniza automáticamente al instante con Supabase (sin botones manuales) con respaldo local y modo sin conexión.',
    'Añadida opción en la pantalla de Solicitar Acceso web para descargar directamente la versión de escritorio sin conexión.'
  ]},
  { v: 'v3.5.2', t: 'Actualizaciones automáticas de escritorio desde GitHub', items: [
    'La app de escritorio comprueba y descarga automáticamente nuevas versiones desde GitHub (urililol.github.io/Descargas/VinylVault_Setup.exe) sin depender de Google Drive.'
  ]},
  { v: 'v3.5.1', t: 'Paridad visual total Web/Escritorio, Wrapped congelado al 21 Dic y mejoras de sesión', items: [
    'Panel lateral web con iconos de escritorio e indicador de versión sincronizado.',
    'Vinyl Wrapped automático cada año del 21 de diciembre al 14 de enero con datos congelados al 21 de diciembre (retirado el modo prueba de Ajustes).',
    'Al pulsar el enlace a un artista oculto por el filtro activo, se activa automáticamente su estado para abrir siempre su ficha correcta.',
    'En Expositor con filtro "Solo en colección", los álbumes pendientes se muestran atenuados con etiqueta "Pendiente" en lugar de vacíos.',
    'En escritorio: corregido el desplazamiento completo del panel lateral y reforzada la persistencia de sesión de Supabase al reiniciar.'
  ]},
  { v: 'v3.5.0', t: 'Cuenta Vinyl Vault (Supabase Cloud) y Port Web completo', items: [
    'Autenticación privada por invitación con Recordar dispositivo y panel de aprobación admin.',
    'Modo Básico en el menú lateral para vista limpia sin botones de edición ni textos sobre portadas.',
    'Sincronización directa de las 17 tablas y portadas entre la app de escritorio y la web.'
  ]},
  { v: 'v3.4.9', t: 'Paleta proporcional multicolor del álbum en pantalla completa', items: [
    'Extracción de color dominante y destellos secundarios reales de la portada en el reproductor ampliado.'
  ]},
  { v: 'v3.4.6', t: 'Reproductor ampliado estilo Spotify y ficha superpuesta', items: [
    'Vinilo giratorio con surcos, barra inferior de progreso y apertura de ficha sin salir de pantalla completa.'
  ]},
  { v: 'v3.4.0', t: 'Panel modular de Actividad, Vinyl Wrapped y Acotar Fechas', items: [
    'Vinyl Wrapped (7 Dic - 14 Ene) exportable en PNG con modo prueba local.',
    'Botón Acotar fechas en todos los gráficos (Todo, YTD, 6M, 1M, 1S y Personalizado).'
  ]},
  { v: 'v3.3.0', t: 'Dispositivos (Tocadiscos y Equipo), Estadísticas ampliadas y CSV', items: [
    'Soporte para altavoces, amplificadores, auriculares y otros con tracking de horas y repros retroactivas.',
    'Estadísticas con modo Solo Vinilos o Vinilos + Equipo, gastos en agujas y coste/hora.',
    'Exportación/Importación CSV con artista, precinto (sellado/abierto), conservación y prensaje/matriz.'
  ]},
  { v: 'v3.2.0', t: 'Expositor Modular y Armarios con Estanterías', items: [
    'Expositores personalizables H×V con soporte para múltiples vinilos por casilla y armarios numerados.',
    'Búsqueda de ubicación, movimiento sencillo, Deshacer y Guardar cambios.'
  ]},
  { v: 'v3.1.0', t: 'Gráficas de precisión, Tiempo de Reproducción y Wishlist', items: [
    'Alternancia entre Reproducciones y Tiempo de reproducción en todas las vistas y gráficas.',
    'Precio deseado en Wishlist como línea discontinua horizontal y curvas suaves / líneas rectas.'
  ]}
];

/* ==================== 1. DISPOSITIVOS ==================== */
const TT_PRESETS = [
  ['Audio-Technica', 'AT-LP60X', 'Tracción por correa', 'ATN3600L', 'ATN', 500],
  ['Audio-Technica', 'AT-LP120XUSB', 'Tracción directa', 'AT-VMN95E', 'AT-VM95', 300],
  ['Technics', 'SL-1200MK7', 'Tracción directa', 'Ortofon 2M Red', 'SME', 1000],
  ['Rega', 'Planar 1', 'Tracción por correa', 'Rega Carbon', 'ATN', 500],
  ['Pro-Ject', 'Debut Carbon EVO', 'Tracción por correa', 'Ortofon 2M Red', '1/2"', 1000],
  ['Vulkkano', 'TD10', 'Tracción por correa', 'ATN3600L', 'ATN', 500]
];

const STYLUS_PRESETS = [
  ['ATN3600L (Cónica)', 'ATN3600L', 500, 25],
  ['AT-VMN95E (Elíptica)', 'AT-VMN95E', 300, 39],
  ['AT-VMN95ML (Microlinear)', 'AT-VMN95ML', 1000, 149],
  ['Ortofon 2M Red', 'Ortofon 2M Red', 1000, 99],
  ['Ortofon 2M Blue', 'Ortofon 2M Blue', 1000, 199],
  ['Ortofon OM 10', 'Ortofon OM 10', 1000, 69]
];

function ttGraphicSvg(size = 56) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" style="flex-shrink:0">
    <rect x="2" y="2" width="60" height="60" rx="10" fill="#10131c" stroke="#283147" stroke-width="1.5"/>
    <circle cx="28" cy="34" r="19" fill="#141822" stroke="#2a334a" stroke-width="1.5"/>
    <circle cx="28" cy="34" r="13" stroke="#1f2739" stroke-width="1"/>
    <circle cx="28" cy="34" r="7" fill="#38bdf8"/>
    <circle cx="28" cy="34" r="2.2" fill="#0d0f14"/>
    <circle cx="51" cy="15" r="3.5" fill="#94a3b8"/>
    <line x1="51" y1="15" x2="36" y2="39" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round"/>
    <circle cx="36" cy="39" r="2.2" fill="#38bdf8"/>
  </svg>`;
}

function getDevicePlays(dev) {
  if (dev.device_type === 0) {
    return state.plays.filter(p => p.turntable_id === dev.id);
  }
  const pids = new Set(state.playDevices.filter(pd => pd.device_id === dev.id).map(pd => pd.play_id));
  return state.plays.filter(p => pids.has(p.id) || p.turntable_id === dev.id);
}

function getDeviceHours(dev) {
  const dPlays = getDevicePlays(dev);
  const playHrs = dPlays.reduce((s, p) => s + ((state.vinyls.find(v => v.id === p.vinyl_id)?.duration_minutes || 40) / 60), 0);
  return Number(dev.base_hours || 0) + playHrs;
}

function getStylusStats(dev) {
  const allP = getDevicePlays(dev);
  const styPlays = allP.filter(p => !dev.stylus_installed_at || (p.played_at || '') >= dev.stylus_installed_at);
  const mins = styPlays.reduce((s, p) => s + (state.vinyls.find(v => v.id === p.vinyl_id)?.duration_minutes || 40), 0);
  const hrs = Number(dev.stylus_base_hours || 0) + mins / 60;
  const max = Math.max(1, Number(dev.stylus_max_hours || 500));
  const pct = Math.min(100, (hrs / max) * 100);
  return { hrs, mins: Math.round(hrs * 60), max, pct, plays: styPlays.length };
}

function renderDevices(root) {
  destroyCharts();
  if (state.devFilter === undefined) state.devFilter = 0;
  if (state.devDetailTab === undefined) state.devDetailTab = 0;
  if (state.devDetailSearch === undefined) state.devDetailSearch = '';
  if (state.devDetailFilterVinylId === undefined) state.devDetailFilterVinylId = 0;

  const sel = state.selectedDeviceId ? state.turntables.find(t => t.id === state.selectedDeviceId) : null;

  /* ---------- VISTA FICHA DETALLADA DE DISPOSITIVO ---------- */
  if (sel) {
    const isTT = sel.device_type === 0;
    const allPlays = getDevicePlays(sel);
    const totalHrs = getDeviceHours(sel);
    const totalMins = Math.round(totalHrs * 60);
    const st = getStylusStats(sel);
    const hist = state.stylusHistory.filter(h => h.turntable_id === sel.id);

    // Unique vinyls played on this device
    const vMap = {};
    allPlays.forEach(p => {
      const v = state.vinyls.find(x => x.id === p.vinyl_id);
      if (!v) return;
      if (!vMap[v.id]) vMap[v.id] = { v, count: 0, mins: 0, last: '' };
      vMap[v.id].count++;
      vMap[v.id].mins += (v.duration_minutes || 40);
      if ((p.played_at || '') > vMap[v.id].last) vMap[v.id].last = p.played_at;
    });
    const uniqueVinyls = Object.values(vMap).sort((a, b) => b.count - a.count || (b.last || '').localeCompare(a.last || ''));
    const q = state.devDetailSearch.trim().toLowerCase();
    const filteredUnique = q ? uniqueVinyls.filter(x => (x.v.title || '').toLowerCase().includes(q) || (x.v.artist || '').toLowerCase().includes(q)) : uniqueVinyls;

    let tabBody = '';
    if (state.devDetailTab === 0) {
      tabBody = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap">
          <input id="dv-vsearch" type="search" placeholder="🔍 Buscar por título o artista..." value="${esc(state.devDetailSearch)}" style="flex:1;min-width:200px;background:var(--card);border:1px solid var(--border);border-radius:8px;padding:7px 10px;font-size:12.5px" />
          <span style="font-size:11.5px;color:var(--muted)">${uniqueVinyls.length} vinilos reproducidos · ${allPlays.length} escuchas · ${totalHrs.toFixed(1)} horas totales</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px">
          ${filteredUnique.map(({ v, count, mins, last }) => {
            const cu = coverUrl(v.cover_image);
            return `<div style="display:flex;align-items:center;gap:12px;background:var(--card);border:1px solid var(--border);border-radius:10px;padding:8px 12px">
              ${cu ? `<img src="${cu}" style="width:44px;height:44px;border-radius:6px;object-fit:cover;cursor:pointer" data-dv-open-v="${v.id}" />` : `<div style="width:44px;height:44px;border-radius:6px;background:var(--bg);display:grid;place-items:center">♫</div>`}
              <div style="flex:1;min-width:0;cursor:pointer" data-dv-open-v="${v.id}">
                <div style="font-weight:700;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(v.title)}</div>
                <div style="font-size:11.5px;color:var(--muted)">${esc(v.artist)} · ${v.year || '-'} · ${esc(v.format || '12" LP')}</div>
              </div>
              <span class="tag-out-cyan" style="margin:0">${count} ${count === 1 ? 'escucha' : 'escuchas'}</span>
              <span style="font-size:12px;font-weight:700;min-width:60px;text-align:right">${fmtDur(mins)}</span>
              <span style="font-size:11.5px;color:var(--muted);min-width:115px;text-align:right">Última: ${(last || '').slice(0, 10)}</span>
              <button class="btn btn-xs" style="color:var(--accent)" data-dv-graph="${v.id}">Gráfica</button>
              <button class="btn btn-xs edit-only" data-dv-play="${v.id}">Play</button>
            </div>`;
          }).join('') || '<p style="color:var(--muted);text-align:center;padding:24px">Sin vinilos reproducidos todavía.</p>'}
        </div>`;
    } else if (state.devDetailTab === 1) {
      let chartPlays = filterByDate(allPlays, p => p.played_at);
      if (state.devDetailFilterVinylId > 0) chartPlays = chartPlays.filter(p => p.vinyl_id === state.devDetailFilterVinylId);
      const selV = state.devDetailFilterVinylId > 0 ? state.vinyls.find(x => x.id === state.devDetailFilterVinylId) : null;

      tabBody = `
        <div class="pills" style="margin-bottom:10px">
          <button class="pill pill-cyan ${state.devDetailFilterVinylId === 0 ? 'active' : ''}" data-dv-fv="0">Total Acumulado (Todos los vinilos)</button>
          ${uniqueVinyls.slice(0, 5).map(({ v, count }) => `
            <button class="pill ${state.devDetailFilterVinylId === v.id ? 'active' : ''}" data-dv-fv="${v.id}">${esc(v.title.slice(0, 18))} (${count})</button>
          `).join('')}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px">
          <strong style="font-size:11px;color:var(--accent);letter-spacing:.04em">${selV ? `CURVA ACUMULADA: ${esc(selV.title.toUpperCase())}` : 'CURVA ACUMULADA TOTAL DE ESTE DISPOSITIVO'} (${chartPlays.length} escuchas)</strong>
          <div style="display:flex;gap:4px">
            <button id="dv-flt" class="btn btn-xs">${dfLabel()}</button>
            <button id="dv-pm-0" class="btn btn-xs ${!state.playTimeMode ? 'btn-primary' : ''}">Repros</button>
            <button id="dv-pm-1" class="btn btn-xs ${state.playTimeMode ? 'btn-primary' : ''}">Tiempo</button>
          </div>
        </div>
        <div class="chart-box" style="height:210px;margin-bottom:14px"><canvas id="chart-device"></canvas></div>
        <div style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:8px;letter-spacing:.04em">HISTORIAL CRONOLÓGICO DE SESIONES EN ESTE PLATO (${chartPlays.length}) · Haz clic en un vinilo para ver su gráfica</div>
        <div style="display:flex;flex-direction:column;gap:6px">
          ${[...chartPlays].reverse().map((p, rIdx) => {
            const v = state.vinyls.find(x => x.id === p.vinyl_id);
            const cu = v ? coverUrl(v.cover_image) : '';
            const num = chartPlays.length - rIdx;
            return `<div style="display:flex;align-items:center;gap:10px;background:var(--card);border:1px solid var(--border);border-radius:9px;padding:7px 11px">
              <span class="nav-badge" style="color:var(--accent);font-weight:700">#${num}</span>
              ${cu ? `<img src="${cu}" style="width:38px;height:38px;border-radius:6px;object-fit:cover" />` : `<div style="width:38px;height:38px;border-radius:6px;background:var(--bg);display:grid;place-items:center">♫</div>`}
              <div style="flex:1;min-width:0">
                <div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(v?.title || 'Vinilo')}</div>
                <div style="font-size:11px;color:var(--muted)">${esc(v?.artist || '-')} · Fecha: ${(p.played_at || '').slice(0, 16)}</div>
              </div>
              <span style="font-size:11.5px;color:var(--muted)">+${v?.duration_minutes || 40} min</span>
              <button class="btn btn-xs" style="color:var(--accent)" data-dv-graph="${p.vinyl_id}">${state.devDetailFilterVinylId === p.vinyl_id ? 'Ver Todo' : 'Gráfica'}</button>
            </div>`;
          }).join('') || '<p style="color:var(--muted);text-align:center;padding:18px">Sin sesiones en este rango.</p>'}
        </div>`;
    } else {
      tabBody = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
          <span style="font-size:12.5px;color:var(--text-sec)">Este tocadiscos ha utilizado ${1 + hist.length} agujas en total: 1 en servicio activo y ${hist.length} retiradas en su historial.</span>
          <button id="dv-sty-reg" class="btn btn-sm btn-primary edit-only">Registrar Cambio</button>
        </div>
        <div style="background:rgba(56,189,248,.06);border:1.5px solid var(--accent);border-radius:10px;padding:14px;margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
            <strong style="font-size:15px">${esc(sel.stylus_name || 'Estándar')}</strong>
            <span class="btn btn-xs btn-primary" style="pointer-events:none">EN SERVICIO ACTIVO</span>
          </div>
          <div style="font-size:12px;color:var(--green);margin-bottom:4px">${st.hrs.toFixed(1)} horas (${st.mins} minutos) reproducidos de ${st.max} h recomendadas · Desgaste: ${st.pct.toFixed(1)}%</div>
          <div style="font-size:11.5px;color:var(--muted)">Instalada: ${esc(sel.stylus_installed_at || '-')} · Coste: ${fmtMoney(sel.stylus_cost || 0)} · ${st.plays} vinilos escuchados con esta aguja</div>
        </div>
        ${hist.map(h => `
          <div style="background:var(--card);border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:8px">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
              <strong>${esc(h.stylus_name)}</strong>
              <span class="nav-badge">Retirada: ${esc(h.retired_at || '-')}</span>
            </div>
            <div style="font-size:12px;color:var(--text-sec)">${Number(h.hours_used || 0).toFixed(1)} h / ${h.max_hours || 500} h · Coste: ${fmtMoney(h.cost)} · Instalada: ${esc(h.installed_at || '-')}</div>
            ${h.notes ? `<div style="font-size:11.5px;color:var(--muted);margin-top:4px">${esc(h.notes)}</div>` : ''}
          </div>
        `).join('')}`;
    }

    root.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <button id="dv-back" class="btn btn-sm">← Volver a Dispositivos</button>
        <div class="edit-only" style="display:flex;flex-wrap:wrap;gap:6px">
          <button id="dv-edit" class="btn btn-sm">Editar</button>
          <button id="dv-retro" class="btn btn-sm" style="color:var(--accent)">Contar Repros...</button>
          ${isTT && sel.status === 0 ? `<button id="dv-stylus" class="btn btn-sm" style="color:var(--accent)">Cambiar Aguja</button>` : ''}
          ${sel.status === 0 ? `<button id="dv-sell" class="btn btn-sm btn-amber">Vender</button>` : ''}
          <button id="dv-del" class="btn btn-sm btn-danger">Eliminar</button>
        </div>
      </div>

      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px">
        <h2 style="font-size:22px;font-weight:800">${esc(sel.brand)} ${esc(sel.model)}</h2>
        ${sel.is_primary ? `<span class="btn btn-xs btn-primary" style="pointer-events:none">Principal (Activo)</span>` : ''}
        <span class="pill" style="pointer-events:none">${esc(isTT ? (sel.drive_type || 'Tracción por correa') : (sel.device_category || sel.device_custom_type || 'Otro'))}</span>
      </div>

      <div class="kpi-grid">
        ${isTT ? `<div class="kpi"><div class="kpi-lbl">AGUJA INSTALADA</div><div class="kpi-val" style="color:var(--green);font-size:18px">${esc(sel.stylus_name || 'Estándar')} (${Math.round(st.pct)}%)</div><div class="kpi-sub">${st.hrs.toFixed(1)} h de ${st.max} h (${st.mins} min reproducidos)</div></div>` : ''}
        <div class="kpi"><div class="kpi-lbl">TIEMPO TOTAL EN PLATO</div><div class="kpi-val" style="color:var(--accent);font-size:18px">${totalHrs.toFixed(1)} horas (${totalMins} min)</div><div class="kpi-sub">${allPlays.length} reproducciones acumuladas</div></div>
        ${isTT ? `<div class="kpi"><div class="kpi-lbl">HISTORIAL DE AGUJAS</div><div class="kpi-val" style="font-size:18px">${1 + hist.length} agujas en total</div><div class="kpi-sub">1 actual en uso · ${hist.length} retiradas</div></div>` : ''}
        <div class="kpi"><div class="kpi-lbl">DISCOS REPRODUCIDOS</div><div class="kpi-val" style="color:var(--green);font-size:18px">${uniqueVinyls.length} vinilos</div><div class="kpi-sub">${allPlays.length} escuchas registradas (${totalHrs.toFixed(1)} horas)</div></div>
      </div>

      <div style="display:grid;grid-template-columns:270px 1fr;gap:16px;align-items:start">
        <div style="display:flex;flex-direction:column;gap:12px">
          <div class="panel-card" style="margin:0;display:grid;place-items:center;padding:22px;border-color:var(--accent)">${ttGraphicSvg(108)}</div>
          ${isTT ? `
            <div class="panel-card" style="margin:0">
              <div style="font-size:10.5px;color:var(--muted);font-weight:700;margin-bottom:6px">AGUJA ACTUAL EN SERVICIO</div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                <strong>${esc(sel.stylus_name || 'Estándar')}</strong>
                <span style="color:var(--green);font-weight:700;font-size:12px">${st.pct.toFixed(1)}% uso</span>
              </div>
              <div class="np-bar" style="height:6px;margin-bottom:8px"><div class="np-bar-fill" style="width:${st.pct}%;background:${st.pct > 85 ? 'var(--red)' : (st.pct > 65 ? 'var(--amber)' : 'var(--green)')}"></div></div>
              <div style="font-size:11px;color:var(--text-sec);margin-bottom:4px">${st.hrs.toFixed(1)} h (${st.mins} min) de ${st.max} h recomendadas</div>
              <div style="font-size:11px;color:var(--muted);margin-bottom:10px">${sel.stylus_mount ? `Montura: ${esc(sel.stylus_mount)} · ` : ''}Inst.: ${esc(sel.stylus_installed_at || '-')} · ${fmtMoney(sel.stylus_cost || 0)}</div>
              <button id="dv-sty-left" class="btn btn-sm btn-full edit-only" style="color:var(--accent)">Cambiar Aguja</button>
            </div>
          ` : ''}
          <div class="panel-card" style="margin:0">
            <div style="font-size:10.5px;color:var(--muted);font-weight:700;margin-bottom:8px">FICHA TÉCNICA Y ECONÓMICA</div>
            <div style="font-size:12px;line-height:1.8;color:var(--text-sec)">
              <div><strong>${isTT ? 'Tracción' : 'Tipo'}:</strong> ${esc(isTT ? (sel.drive_type || '-') : (sel.device_category || sel.device_custom_type || 'Otro'))}</div>
              <div>Horas base previas: ${Number(sel.base_hours || 0).toFixed(1)} h · En la app: ${(totalHrs - Number(sel.base_hours || 0)).toFixed(1)} h</div>
              <div>Compra: <strong>${fmtMoney(sel.purchase_price || 0)}</strong> (${esc(sel.purchase_date || '-')})</div>
              ${sel.notes ? `<div style="color:var(--muted);margin-top:4px">${esc(sel.notes)}</div>` : ''}
            </div>
          </div>
        </div>

        <div class="panel-card" style="margin:0">
          <div class="pills" style="margin-bottom:14px">
            <button class="pill pill-cyan ${state.devDetailTab === 0 ? 'active' : ''}" data-dv-tab="0">Vinilos en este Plato (${uniqueVinyls.length})</button>
            <button class="pill pill-cyan ${state.devDetailTab === 1 ? 'active' : ''}" data-dv-tab="1">Historial y Gráficos (${allPlays.length})</button>
            ${isTT ? `<button class="pill pill-cyan ${state.devDetailTab === 2 ? 'active' : ''}" data-dv-tab="2">Historial de Agujas (${1 + hist.length})</button>` : ''}
          </div>
          ${tabBody}
        </div>
      </div>
    `;

    document.getElementById('dv-back').onclick = () => { state.selectedDeviceId = null; state.devDetailFilterVinylId = 0; renderDevices(root); };
    const be = document.getElementById('dv-edit'); if (be) be.onclick = () => openDeviceModal(sel, sel.device_type);
    const br = document.getElementById('dv-retro'); if (br) br.onclick = () => openRetroPlaysModal(sel);
    const bs = document.getElementById('dv-stylus'); if (bs) bs.onclick = () => openStylusChangeModal(sel);
    const bsl2 = document.getElementById('dv-sty-left'); if (bsl2) bsl2.onclick = () => openStylusChangeModal(sel);
    const bsr = document.getElementById('dv-sty-reg'); if (bsr) bsr.onclick = () => openStylusChangeModal(sel);
    const bsl = document.getElementById('dv-sell');
    if (bsl) bsl.onclick = async () => {
      const sp = prompt('Precio de venta (€):', sel.purchase_price || '');
      if (sp === null) return;
      await sb.from('turntables').update({ status: 1, is_primary: 0, sale_price: Number(sp.replace(',', '.') || 0), sale_date: todayYMD() }).eq('id', sel.id);
      showToast('Dispositivo marcado como vendido');
      await loadAllData();
    };
    const bd = document.getElementById('dv-del');
    if (bd) bd.onclick = async () => {
      if (!confirm(`¿Eliminar ${sel.brand} ${sel.model}?`)) return;
      await sb.from('turntables').delete().eq('id', sel.id);
      state.selectedDeviceId = null;
      showToast('Dispositivo eliminado');
      await loadAllData();
    };
    root.querySelectorAll('[data-dv-tab]').forEach(b => b.onclick = () => { state.devDetailTab = Number(b.dataset.dvTab); renderDevices(root); });
    const vs = document.getElementById('dv-vsearch');
    if (vs) vs.oninput = (e) => { state.devDetailSearch = e.target.value; renderDevices(root); const i = document.getElementById('dv-vsearch'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } };
    root.querySelectorAll('[data-dv-open-v]').forEach(el => el.onclick = () => {
      state.devDetailFilterVinylId = Number(el.dataset.dvOpenV);
      state.devDetailTab = 1;
      renderDevices(root);
    });
    root.querySelectorAll('[data-dv-play]').forEach(b => b.onclick = () => registerPlay(Number(b.dataset.dvPlay), null, sel.id));
    root.querySelectorAll('[data-dv-graph]').forEach(b => b.onclick = () => {
      const vid = Number(b.dataset.dvGraph);
      state.devDetailFilterVinylId = (state.devDetailTab === 1 && state.devDetailFilterVinylId === vid) ? 0 : vid;
      state.devDetailTab = 1;
      renderDevices(root);
    });
    root.querySelectorAll('[data-dv-fv]').forEach(b => b.onclick = () => { state.devDetailFilterVinylId = Number(b.dataset.dvFv); renderDevices(root); });
    const bFlt = document.getElementById('dv-flt'); if (bFlt) bFlt.onclick = () => openDateFilterModal();
    const bPm0 = document.getElementById('dv-pm-0'); if (bPm0) bPm0.onclick = () => { state.playTimeMode = false; renderDevices(root); };
    const bPm1 = document.getElementById('dv-pm-1'); if (bPm1) bPm1.onclick = () => { state.playTimeMode = true; renderDevices(root); };

    if (state.devDetailTab === 1) {
      let chartPlays = filterByDate(allPlays, p => p.played_at);
      if (state.devDetailFilterVinylId > 0) chartPlays = chartPlays.filter(p => p.vinyl_id === state.devDetailFilterVinylId);
      if (chartPlays.length) buildPlayEvolutionChart(document.getElementById('chart-device'), chartPlays, state.playTimeMode, state.devDetailFilterVinylId > 0 ? '#22c55e' : '#38bdf8');
    }
    return;
  }

  /* ---------- VISTA GENERAL DE DISPOSITIVOS Y AGUJAS ---------- */
  const actDevs = state.turntables.filter(t => t.status === 0);
  const arcDevs = state.turntables.filter(t => t.status !== 0);
  const shown = state.devFilter === 0 ? actDevs : (state.devFilter === 1 ? arcDevs : state.turntables);
  const primaryTt = actDevs.find(t => t.device_type === 0 && t.is_primary) || actDevs.find(t => t.device_type === 0);
  const sumHrs = actDevs.filter(t => t.device_type === 0).reduce((s, t) => s + getDeviceHours(t), 0);
  const sumPlays = actDevs.filter(t => t.device_type === 0).reduce((s, t) => s + getDevicePlays(t).length, 0);
  const maxWear = actDevs.filter(t => t.device_type === 0).reduce((m, t) => Math.max(m, getStylusStats(t).pct), 0);

  root.innerHTML = `
    <div class="page-hdr">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
        <h2>Dispositivos y Agujas</h2>
        <div class="pills" style="margin:0">
          <button class="pill pill-cyan ${state.devFilter === 0 ? 'active' : ''}" data-df="0">Activos (${actDevs.length})</button>
          <button class="pill ${state.devFilter === 1 ? 'active' : ''}" data-df="1">Archivados / Vendidos (${arcDevs.length})</button>
          <button class="pill ${state.devFilter === 2 ? 'active' : ''}" data-df="2">Todos (${state.turntables.length})</button>
        </div>
      </div>
      <button id="btn-add-dev" class="btn btn-sm btn-primary edit-only">+ Añadir Dispositivo</button>
    </div>

    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-lbl">TOCADISCOS PRINCIPAL</div><div class="kpi-val" style="color:var(--accent)">${esc(primaryTt ? primaryTt.model : '-')}</div><div class="kpi-sub">${primaryTt ? `Principal (${esc(primaryTt.brand)}) · Auto-asignado` : 'Sin tocadiscos principal'}</div></div>
      <div class="kpi"><div class="kpi-lbl">TIEMPO TOTAL EN PLATO</div><div class="kpi-val">${sumHrs.toFixed(1)} horas</div><div class="kpi-sub">${sumPlays} discos reproducidos en plato</div></div>
      <div class="kpi"><div class="kpi-lbl">DESGASTE DE AGUJA</div><div class="kpi-val" style="color:${maxWear > 85 ? 'var(--red)' : (maxWear > 65 ? 'var(--amber)' : 'var(--green)')}">${maxWear.toFixed(1)}% máx.</div><div class="kpi-sub">Agujas activas en rango óptimo</div></div>
      <div class="kpi"><div class="kpi-lbl">PARQUE DE EQUIPOS</div><div class="kpi-val" style="color:var(--green)">${actDevs.length} activos</div><div class="kpi-sub">${arcDevs.length} vendidos / archivados</div></div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(310px, 1fr));gap:14px">
      ${shown.map(t => {
        const isTT = t.device_type === 0;
        const hrs = getDeviceHours(t);
        const playsCnt = getDevicePlays(t).length;
        const st = getStylusStats(t);
        return `<div class="panel-card" style="margin:0;border-color:${t.is_primary ? 'var(--accent)' : 'var(--border)'}">
          <div style="display:flex;gap:12px;align-items:center;margin-bottom:12px">
            ${ttGraphicSvg(58)}
            <div style="min-width:0">
              <div style="font-weight:800;font-size:15px">${esc(t.brand)} ${esc(t.model)}</div>
              <div style="font-size:12px;color:var(--muted)">${esc(isTT ? (t.drive_type || 'Tracción por correa') : (t.device_category || t.device_custom_type || 'Otro'))}</div>
              <div style="font-size:12px;color:var(--accent);font-weight:600;margin-top:2px">${hrs.toFixed(1)} h totales · ${playsCnt} discos</div>
            </div>
          </div>
          ${isTT ? `
            <div style="background:var(--card);border:1px solid var(--border);border-radius:9px;padding:10px 12px;margin-bottom:12px">
              <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px">
                <strong>Aguja: ${esc(t.stylus_name || 'Estándar')}${t.stylus_mount ? ` (${esc(t.stylus_mount)})` : ''}</strong>
                <strong style="color:var(--green)">${Math.round(st.pct)}%</strong>
              </div>
              <div class="np-bar" style="height:6px;margin-bottom:6px"><div class="np-bar-fill" style="width:${st.pct}%;background:${st.pct > 85 ? 'var(--red)' : (st.pct > 65 ? 'var(--amber)' : 'var(--green)')}"></div></div>
              <div style="font-size:11px;color:var(--muted)">${st.hrs.toFixed(1)} h / ${st.max} h recomendadas para cambio</div>
            </div>
          ` : `<div style="font-size:12px;color:var(--muted);margin-bottom:12px">${t.track_hours ? 'Tracking de horas activo' : 'Sin tracking de horas'}</div>`}
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
            ${isTT ? `<button class="btn btn-xs ${t.is_primary ? 'btn-primary' : ''} edit-only" data-ov-prim="${t.id}">${t.is_primary ? 'Principal' : 'Hacer Principal'}</button>` : '<span></span>'}
            ${isTT ? `<button class="btn btn-xs edit-only" data-ov-sty="${t.id}">Aguja...</button>` : '<span></span>'}
            <button class="btn btn-xs" data-ov-open="${t.id}">Ver Ficha</button>
          </div>
        </div>`;
      }).join('') || '<div class="panel-card" style="color:var(--muted)">No hay dispositivos en esta categoría.</div>'}
    </div>
  `;

  root.querySelectorAll('[data-df]').forEach(b => b.onclick = () => { state.devFilter = Number(b.dataset.df); renderDevices(root); });
  const bAdd = document.getElementById('btn-add-dev');
  if (bAdd) bAdd.onclick = () => openDeviceModal(null, 0);
  root.querySelectorAll('[data-ov-open]').forEach(b => b.onclick = () => { state.selectedDeviceId = Number(b.dataset.ovOpen); state.devDetailTab = 0; state.devDetailFilterVinylId = 0; renderDevices(root); });
  root.querySelectorAll('[data-ov-sty]').forEach(b => b.onclick = () => { const t = state.turntables.find(x => x.id === Number(b.dataset.ovSty)); if (t) openStylusChangeModal(t); });
  root.querySelectorAll('[data-ov-prim]').forEach(b => b.onclick = async () => {
    const id = Number(b.dataset.ovPrim);
    const t = state.turntables.find(x => x.id === id);
    if (!t) return;
    if (t.is_primary) {
      await sb.from('turntables').update({ is_primary: 0 }).eq('id', id);
      showToast('Tocadiscos quitado como principal');
    } else {
      await sb.from('turntables').update({ is_primary: 0 }).eq('device_type', 0);
      await sb.from('turntables').update({ is_primary: 1 }).eq('id', id);
      showToast('Tocadiscos marcado como principal');
    }
    await loadAllData();
  });
}

function openDeviceModal(dev, initType = 0) {
  const isEdit = Boolean(dev);
  let devType = isEdit ? (dev.device_type || 0) : initType;

  const render = () => {
    const isTT = devType === 0;
    const root = document.getElementById('modal-root');
    root.innerHTML = `<div class="modal-backdrop" id="md-bg">
      <div class="modal-box" style="max-width:680px">
        <button class="modal-close" id="md-x">×</button>
        <h3 style="margin-bottom:14px;color:var(--accent);font-size:20px">${isEdit ? 'Editar Dispositivo' : 'Añadir Dispositivo'}</h3>
        ${!isEdit ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px">
            <button type="button" class="btn btn-sm ${isTT ? 'btn-primary' : ''}" data-dtype="0">Tocadiscos</button>
            <button type="button" class="btn btn-sm ${!isTT ? 'btn-primary' : ''}" data-dtype="1">Otros (Altavoz, Amplificador, Auriculares...)</button>
          </div>
        ` : ''}
        <form id="f-dev">
          ${isTT ? `
            <div class="field"><label>Catálogo rápido de tocadiscos populares (o elige Manual para escribir el tuyo):</label>
              <select id="dev-preset">
                <option value="-1">-- Personalizado / Manual --</option>
                ${TT_PRESETS.map((p, i) => `<option value="${i}">${esc(p[0])} ${esc(p[1])} (${esc(p[3])})</option>`).join('')}
              </select>
            </div>
          ` : ''}
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div class="field"><label>Marca *</label><input name="brand" required placeholder="e.g. Technics, Audio-Technica, Rega" value="${esc(dev?.brand || '')}" /></div>
            <div class="field"><label>Modelo *</label><input name="model" required placeholder="e.g. SL-1200MK7, AT-LP120XUSB" value="${esc(dev?.model || '')}" /></div>
          </div>
          ${!isTT ? `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
              <div class="field"><label>Categoría</label>
                <select name="device_category">${['Altavoz','Amplificador','Auriculares','Previo Phono','Otro'].map(c => `<option ${dev?.device_category === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
              </div>
              <div class="field"><label>Tipo personalizado</label><input name="device_custom_type" value="${esc(dev?.device_custom_type || '')}" placeholder="Si elegiste Otro..." /></div>
              <div class="field"><label>Precio compra (€)</label><input name="purchase_price" type="number" step="0.01" value="${dev?.purchase_price || 0}" /></div>
              <div class="field"><label>Fecha compra</label><input name="purchase_date" type="date" value="${esc(dev?.purchase_date || todayYMD())}" /></div>
              <div class="field"><label>Horas previas</label><input name="base_hours" type="number" step="0.1" value="${dev?.base_hours || 0}" /></div>
              <div class="field"><label>Trackear horas</label>
                <select name="track_hours"><option value="1" ${dev?.track_hours !== 0 ? 'selected' : ''}>Sí (activo)</option><option value="0" ${dev?.track_hours === 0 ? 'selected' : ''}>No</option></select>
              </div>
            </div>
          ` : `
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
              <div class="field"><label>Tracción</label>
                <select name="drive_type">
                  ${['Tracción directa','Tracción por correa','Tracción por polea'].map(dr => `<option ${(dev?.drive_type || 'Tracción directa') === dr ? 'selected' : ''}>${dr}</option>`).join('')}
                </select>
              </div>
              <div class="field"><label>Precio compra (€)</label><input name="purchase_price" type="number" step="0.01" value="${dev?.purchase_price || 0}" /></div>
              <div class="field"><label>Fecha compra (YYYY-MM-DD)</label><input name="purchase_date" type="date" value="${esc(dev?.purchase_date || todayYMD())}" /></div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:center">
              <div class="field"><label>Horas previas del plato</label><input name="base_hours" type="number" step="0.1" value="${dev?.base_hours || 0}" /></div>
              <label class="check-row" style="margin:6px 0 0"><input name="is_primary" type="checkbox" ${(dev?.is_primary || (!isEdit && state.turntables.filter(t => t.device_type === 0).length === 0)) ? 'checked' : ''} /><span>Marcar como Tocadiscos Principal</span></label>
            </div>
            <div style="font-size:11px;font-weight:800;color:var(--accent);margin:10px 0 8px;padding-top:10px;border-top:1px solid var(--border)">AGUJA / CÁPSULA INSTALADA ACTUALMENTE</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
              <div class="field"><label>Nombre específico de la aguja *</label><input name="stylus_name" placeholder="e.g. Ortofon 2M Red, AT-VMN95E" value="${esc(dev?.stylus_name || '')}" /></div>
              <div class="field"><label>Tipo de montura de la aguja</label><input name="stylus_mount" placeholder="e.g. ATN (VM / VMx), Ortofon OM, P-Mount" value="${esc(dev?.stylus_mount || '')}" /></div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
              <div class="field"><label>Horas recomendadas</label><input name="stylus_max_hours" type="number" value="${dev?.stylus_max_hours || 500}" /></div>
              <div class="field"><label>Horas previas aguja</label><input name="stylus_base_hours" type="number" step="0.1" value="${dev?.stylus_base_hours || 0}" /></div>
              <div class="field"><label>Coste aguja (€)</label><input name="stylus_cost" type="number" step="0.01" value="${dev?.stylus_cost || 0}" /></div>
            </div>
            <div style="display:grid;grid-template-columns:180px 1fr;gap:10px">
              <div class="field"><label>Fecha instalación aguja</label><input name="stylus_installed_at" type="date" value="${esc(dev?.stylus_installed_at || todayYMD())}" /></div>
              <div class="field"><label>Notas del equipo</label><input name="notes" placeholder="Preamp, contrapeso, notas..." value="${esc(dev?.notes || '')}" /></div>
            </div>
          `}
          ${!isTT ? `<div class="field"><label>Notas del equipo</label><input name="notes" placeholder="Notas..." value="${esc(dev?.notes || '')}" /></div>` : ''}
          <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:10px">
            <button type="button" id="dv-m-cancel" class="btn" style="min-width:110px">Cancelar</button>
            <button type="submit" class="btn btn-primary" style="min-width:130px">Guardar</button>
          </div>
        </form>
      </div>
    </div>`;

    document.getElementById('md-x').onclick = closeModal;
    document.getElementById('dv-m-cancel').onclick = closeModal;
    root.querySelectorAll('[data-dtype]').forEach(b => b.onclick = () => { devType = Number(b.dataset.dtype); render(); });
    const pre = document.getElementById('dev-preset');
    if (pre) pre.onchange = () => {
      const idx = Number(pre.value);
      if (idx < 0) return;
      const p = TT_PRESETS[idx];
      const f = document.getElementById('f-dev');
      f.brand.value = p[0]; f.model.value = p[1]; f.drive_type.value = p[2];
      f.stylus_name.value = p[3]; f.stylus_mount.value = p[4]; f.stylus_max_hours.value = p[5];
    };
    document.getElementById('f-dev').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const isPrim = isTT ? (fd.get('is_primary') === 'on' ? 1 : 0) : 0;
      if (isPrim) await sb.from('turntables').update({ is_primary: 0 }).eq('device_type', 0);
      const payload = {
        device_type: devType,
        brand: fd.get('brand').trim(),
        model: fd.get('model').trim(),
        purchase_price: Number(fd.get('purchase_price') || 0),
        purchase_date: fd.get('purchase_date') || '',
        base_hours: Number(fd.get('base_hours') || 0),
        notes: (fd.get('notes') || '').trim(),
        status: dev ? dev.status : 0,
        is_primary: isPrim,
        track_hours: isTT ? 1 : Number(fd.get('track_hours') || 0)
      };
      if (isTT) {
        payload.drive_type = fd.get('drive_type') || 'Tracción directa';
        payload.stylus_mount = (fd.get('stylus_mount') || '').trim();
        payload.stylus_name = (fd.get('stylus_name') || '').trim();
        payload.stylus_max_hours = Number(fd.get('stylus_max_hours') || 500);
        payload.stylus_base_hours = Number(fd.get('stylus_base_hours') || 0);
        payload.stylus_cost = Number(fd.get('stylus_cost') || 0);
        payload.stylus_installed_at = fd.get('stylus_installed_at') || todayYMD();
      } else {
        payload.device_category = fd.get('device_category') || 'Otro';
        payload.device_custom_type = (fd.get('device_custom_type') || '').trim();
      }
      if (isEdit) await sb.from('turntables').update(payload).eq('id', dev.id);
      else await sb.from('turntables').insert(payload);
      closeModal();
      showToast(isEdit ? 'Dispositivo actualizado' : 'Dispositivo añadido');
      await loadAllData();
    };
  };
  render();
}

function openStylusChangeModal(dev) {
  const st = getStylusStats(dev);
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop" id="md-bg">
    <div class="modal-box" style="max-width:620px">
      <button class="modal-close" id="md-x">×</button>
      <h3 style="margin-bottom:4px;color:var(--accent);font-size:20px">Cambiar / Upgrade de Aguja</h3>
      <p style="font-size:12px;color:var(--muted);margin-bottom:14px">La aguja actual '${esc(dev.stylus_name || 'Estándar')}' (${st.hrs.toFixed(1)} h) se guardará en el historial de ${esc(dev.brand)} ${esc(dev.model)}.</p>
      <form id="f-sty">
        <div class="field"><label>Catálogo de agujas y upgrades populares (o escribe manualmente):</label>
          <select id="sty-preset">
            <option value="-1">-- Escribir nombre de aguja manualmente --</option>
            ${STYLUS_PRESETS.map((p, i) => `<option value="${i}">${esc(p[0])} (${p[2]}h · ~${p[3]}€)</option>`).join('')}
          </select>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="field"><label>Nombre de la nueva aguja *</label><input name="name" required placeholder="e.g. Ortofon 2M Blue, AT-VMN95ML" /></div>
          <div class="field"><label>Horas recomendadas de cambio</label><input name="max_h" type="number" value="${dev.stylus_max_hours || 500}" /></div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
          <div class="field"><label>Horas previas (0 si es nueva)</label><input name="base_h" type="number" step="0.1" value="0" /></div>
          <div class="field"><label>Coste de la aguja (€)</label><input name="cost" type="number" step="0.01" value="0.00" /></div>
          <div class="field"><label>Fecha de instalación</label><input name="date" type="date" value="${todayYMD()}" /></div>
        </div>
        <div class="field"><label>Notas del cambio o motivo (e.g. Upgrade a Microlinear, fin de vida útil):</label><input name="notes" value="Upgrade de aguja / Recambio" /></div>
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px">
          <button type="button" id="sty-cancel" class="btn" style="min-width:110px">Cancelar</button>
          <button class="btn btn-primary" type="submit" style="min-width:135px">Instalar Aguja</button>
        </div>
      </form>
    </div>
  </div>`;
  document.getElementById('md-x').onclick = closeModal;
  document.getElementById('sty-cancel').onclick = closeModal;
  document.getElementById('sty-preset').onchange = (e) => {
    const idx = Number(e.target.value);
    if (idx < 0) return;
    const p = STYLUS_PRESETS[idx];
    const f = document.getElementById('f-sty');
    f.name.value = p[1]; f.max_h.value = p[2]; f.cost.value = p[3];
  };
  document.getElementById('f-sty').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const dt = fd.get('date') || todayYMD();
    await sb.from('stylus_history').insert({
      turntable_id: dev.id,
      stylus_name: dev.stylus_name || 'Anterior',
      installed_at: dev.stylus_installed_at || dev.purchase_date || '',
      retired_at: dt,
      hours_used: st.hrs,
      max_hours: dev.stylus_max_hours || 500,
      cost: dev.stylus_cost || 0,
      notes: fd.get('notes').trim()
    });
    await sb.from('turntables').update({
      stylus_name: fd.get('name').trim(),
      stylus_cost: Number(fd.get('cost') || 0),
      stylus_max_hours: Number(fd.get('max_h') || 500),
      stylus_installed_at: dt,
      stylus_base_hours: Number(fd.get('base_h') || 0)
    }).eq('id', dev.id);
    closeModal();
    showToast('Cambio de aguja registrado');
    await loadAllData();
  };
}

function openRetroPlaysModal(dev) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop" id="md-bg">
    <div class="modal-box narrow">
      <button class="modal-close" id="md-x">×</button>
      <h3 style="margin-bottom:10px">Contar Repros Retroactivas</h3>
      <p style="font-size:12.5px;color:var(--muted);margin-bottom:14px">Asigna a <strong>${esc(dev.brand)} ${esc(dev.model)}</strong> reproducciones ya registradas anteriormente.</p>
      <form id="f-retro">
        <div class="field"><label>Alcance</label>
          <select name="mode" id="rt-mode">
            <option value="all">Todas las reproducciones registradas (${state.plays.length})</option>
            <option value="range">Intervalo de fechas</option>
          </select>
        </div>
        <div id="rt-dates" class="hidden" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="field"><label>Desde</label><input name="start" type="date" /></div>
          <div class="field"><label>Hasta</label><input name="end" type="date" value="${todayYMD()}" /></div>
        </div>
        <button class="btn btn-amber btn-full" type="submit">Aplicar Repros al Dispositivo</button>
      </form>
    </div>
  </div>`;
  document.getElementById('md-x').onclick = closeModal;
  document.getElementById('rt-mode').onchange = (e) => {
    document.getElementById('rt-dates').classList.toggle('hidden', e.target.value !== 'range');
  };
  document.getElementById('f-retro').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    let target = state.plays;
    if (fd.get('mode') === 'range') {
      const s = fd.get('start') || '0000-01-01';
      const en = (fd.get('end') || '9999-12-31') + ' 23:59:59';
      target = target.filter(p => (p.played_at || '') >= s && (p.played_at || '') <= en);
    }
    if (dev.device_type === 0) {
      const ids = target.map(p => p.id);
      if (ids.length) await sb.from('plays').update({ turntable_id: dev.id }).in('id', ids);
    } else {
      const existing = new Set(state.playDevices.filter(pd => pd.device_id === dev.id).map(pd => pd.play_id));
      const rows = target.filter(p => !existing.has(p.id)).map(p => ({ play_id: p.id, device_id: dev.id }));
      if (rows.length) await sb.from('play_devices').insert(rows);
    }
    closeModal();
    showToast(`${target.length} reproducciones vinculadas`);
    await loadAllData();
  };
}

/* ==================== 2. ARTISTAS (Lista default + Mosaico + Wishlist) ==================== */
function renderArtists(root) {
  destroyCharts();
  if (state.artistViewMode === undefined) state.artistViewMode = 'list'; // default = Lista
  if (state.artistFilterVinylId === undefined) state.artistFilterVinylId = 0;

  const allArtMask = 0b11111; // En colección(0), Pendiente(1), Vendido(2), Cancelado(3), Wishlist(4)
  if (!state.artistStatusMask) state.artistStatusMask = (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3);

  const stCounts = [0, 1, 2, 3, 4].map(st => state.vinyls.filter(v => v.status === st).length);
  const isAllArt = (state.artistStatusMask & allArtMask) === allArtMask;

  // Build artist stats across selected statuses (supporting multi-artist separated by '/' or ',')
  const map = {};
  state.vinyls.filter(v => (state.artistStatusMask & (1 << v.status)) !== 0).forEach(v => {
    const raw = (v.artist || 'Sin artista').trim();
    const parts = raw.split(/\s*[/,]\s*/).filter(Boolean);
    const names = parts.length ? parts : ['Sin artista'];
    names.forEach(a => {
      const k = a.toLowerCase();
      if (!map[k]) map[k] = { name: a, vinyls: [], plays: 0, mins: 0, value: 0, invested: 0 };
      if (!map[k].vinyls.some(x => x.id === v.id)) {
        map[k].vinyls.push(v);
        map[k].plays += v.play_count || 0;
        map[k].mins += (v.play_count || 0) * (v.duration_minutes || 40);
        map[k].value += Number(v.current_price || 0);
        map[k].invested += Number(v.purchase_price || 0);
      }
    });
  });

  let list = Object.values(map);
  const q = state.artistSearch.trim().toLowerCase();
  if (q) list = list.filter(a => a.name.toLowerCase().includes(q));
  list.sort((a, b) => {
    let r = 0;
    if (state.artistSortBy === 'name') r = a.name.localeCompare(b.name);
    else if (state.artistSortBy === 'value') r = b.value - a.value;
    else if (state.artistSortBy === 'roi') r = (b.value - b.invested) - (a.value - a.invested);
    else if (state.artistSortBy === 'plays') r = b.plays - a.plays;
    else if (state.artistSortBy === 'time') r = b.mins - a.mins;
    else r = b.vinyls.length - a.vinyls.length || b.plays - a.plays;
    return state.artistSortInv ? -r : r;
  });

  const hdrHtml = `
    <div class="page-hdr">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
        <h2>Artistas</h2>
        <div class="pills" style="margin:0">
          <button class="pill pill-cyan ${isAllArt ? 'active' : ''}" id="ar-st-all">Todos (${state.vinyls.length})</button>
          <button class="pill pill-green ${(state.artistStatusMask & (1 << 0)) ? 'active' : ''}" data-abit="0">En colección (${stCounts[0]})</button>
          <button class="pill pill-amber ${(state.artistStatusMask & (1 << 1)) ? 'active' : ''}" data-abit="1">Pendientes (${stCounts[1]})</button>
          <button class="pill pill-blue ${(state.artistStatusMask & (1 << 2)) ? 'active' : ''}" data-abit="2">Vendidos (${stCounts[2]})</button>
          <button class="pill pill-purple ${(state.artistStatusMask & (1 << 4)) ? 'active' : ''}" data-abit="4">Wishlist (${stCounts[4]})</button>
          <button class="pill pill-red ${(state.artistStatusMask & (1 << 3)) ? 'active' : ''}" data-abit="3">Cancelados (${stCounts[3]})</button>
        </div>
      </div>
      <div style="display:flex;gap:6px">
        <button id="ar-view-list" class="btn btn-sm ${state.artistViewMode === 'list' ? 'btn-primary' : ''}">Vista Lista</button>
        <button id="ar-view-mos" class="btn btn-sm ${state.artistViewMode === 'mosaic' ? 'btn-primary' : ''}">Vista Mosaico</button>
      </div>
    </div>`;

  /* ---------- VISTA MOSAICO ---------- */
  if (state.artistViewMode === 'mosaic') {
    root.innerHTML = `
      ${hdrHtml}
      <div class="toolbar">
        <input id="ar-q" type="search" list="dl-art-search" placeholder="🔍 Buscar artista..." value="${esc(state.artistSearch)}" />
        ${buildDatalistHtml('dl-art-search', Object.values(map).map(a => a.name))}
        <select id="ar-sort">
          <option value="count" ${state.artistSortBy === 'count' ? 'selected' : ''}>Orden: N.º de vinilos</option>
          <option value="plays" ${state.artistSortBy === 'plays' ? 'selected' : ''}>Orden: Escuchas</option>
          <option value="value" ${state.artistSortBy === 'value' ? 'selected' : ''}>Orden: Precio total</option>
          <option value="roi" ${state.artistSortBy === 'roi' ? 'selected' : ''}>Orden: ROI total</option>
          <option value="name" ${state.artistSortBy === 'name' ? 'selected' : ''}>Orden: Nombre</option>
          <option value="time" ${state.artistSortBy === 'time' ? 'selected' : ''}>Orden: Duración total</option>
        </select>
        <button id="ar-inv" class="btn btn-sm">${state.artistSortInv ? '↑' : '↓'}</button>
      </div>
      <div class="vinyl-grid">
        ${list.map(ar => {
          const img = coverUrl(state.artistImages[ar.name.toLowerCase()]);
          return `<div class="v-card" data-art-pick="${esc(ar.name)}">
            <div class="v-cov">
              ${img ? `<img src="${img}" loading="lazy" />` : `<div class="v-cov-empty">${esc(ar.name[0] || '?')}</div>`}
              ${ar.value > 0 ? `<div class="v-badge-tr">${fmtMoney(ar.value)}</div>` : ''}
            </div>
            <div class="v-meta">
              <div class="v-title">${esc(ar.name)}</div>
              <div class="v-sub"><span>${ar.vinyls.length} vinilos</span><span>${state.playTimeMode ? fmtDur(ar.mins) : `${ar.plays} escuchas`}</span></div>
            </div>
          </div>`;
        }).join('') || '<div class="panel-card" style="color:var(--muted)">Sin artistas con los filtros actuales.</div>'}
      </div>`;

    bindArtistCommonHandlers(root, isAllArt, allArtMask);
    root.querySelectorAll('[data-art-pick]').forEach(el => el.onclick = () => {
      state.selectedArtist = el.dataset.artPick;
      state.artistFilterVinylId = 0;
      state.artistViewMode = 'list';
      renderArtists(root);
    });
    return;
  }

  /* ---------- VISTA LISTA (DEFAULT - DESKTOP SPLIT LAYOUT) ---------- */
  if (!state.selectedArtist || !list.some(a => a.name.toLowerCase() === state.selectedArtist.toLowerCase())) {
    state.selectedArtist = list[0]?.name || null;
    state.artistFilterVinylId = 0;
  }
  const cur = list.find(a => a.name.toLowerCase() === (state.selectedArtist || '').toLowerCase()) || null;

  let rightHtml = '<div class="panel-card" style="color:var(--muted);text-align:center;padding:48px">Selecciona un artista del listado.</div>';
  let chartPlays = [];
  let filterV = null;

  if (cur) {
    const img = coverUrl(state.artistImages[cur.name.toLowerCase()]);
    const vids = new Set(cur.vinyls.map(v => v.id));
    const allArtPlays = state.plays.filter(p => vids.has(p.vinyl_id)).sort((a, b) => (a.played_at || '').localeCompare(b.played_at || ''));
    const firstP = allArtPlays[0] || null;
    const lastP = allArtPlays[allArtPlays.length - 1] || null;
    const firstV = firstP ? state.vinyls.find(x => x.id === firstP.vinyl_id) : null;
    const lastV = lastP ? state.vinyls.find(x => x.id === lastP.vinyl_id) : null;

    filterV = state.artistFilterVinylId > 0 ? cur.vinyls.find(v => v.id === state.artistFilterVinylId) : null;
    if (state.artistFilterVinylId > 0 && !filterV) state.artistFilterVinylId = 0;
    chartPlays = filterByDate(filterV ? allArtPlays.filter(p => p.vinyl_id === filterV.id) : allArtPlays, p => p.played_at);

    rightHtml = `
      <div class="panel-card" style="margin:0">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap;margin-bottom:14px">
          <div style="display:flex;align-items:center;gap:14px">
            ${img ? `<img src="${img}" style="width:68px;height:68px;border-radius:10px;object-fit:cover;border:1.5px solid var(--accent)" />`
                  : `<div style="width:68px;height:68px;border-radius:10px;background:var(--card);display:grid;place-items:center;font-size:26px;font-weight:800;color:var(--accent)">${esc(cur.name[0] || '?')}</div>`}
            <div>
              <h2 style="font-size:22px;font-weight:800;margin-bottom:6px">${esc(cur.name)}</h2>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                <span class="tag-out-cyan" style="margin:0">${cur.vinyls.length} vinilos</span>
                <span class="tag-out-cyan" style="margin:0">${cur.plays} escuchas acumuladas</span>
                <label class="btn btn-xs edit-only" style="color:var(--accent);cursor:pointer">
                  Cambiar Foto
                  <input id="ar-photo-inp" type="file" accept="image/*" style="display:none" />
                </label>
              </div>
            </div>
          </div>
          <div style="font-size:12px;color:var(--muted);text-align:right">
            Inversión: <strong style="color:var(--text)">${fmtMoney(cur.invested)}</strong> · Valor estimado: <strong style="color:var(--green)">${fmtMoney(cur.value)}</strong>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi"><div class="kpi-lbl">TIEMPO REPRODUCIDO</div><div class="kpi-val" style="color:var(--accent);font-size:18px">${(cur.mins / 60).toFixed(1)} horas</div><div class="kpi-sub">${cur.mins} minutos en giradiscos</div></div>
          <div class="kpi"><div class="kpi-lbl">VECES REPRODUCIDO</div><div class="kpi-val" style="font-size:18px">${cur.plays} escuchas</div><div class="kpi-sub">Promedio: ${cur.vinyls.length ? (cur.plays / cur.vinyls.length).toFixed(1) : '0.0'} escuchas/disco</div></div>
          <div class="kpi"><div class="kpi-lbl">PRIMERA REPRODUCCIÓN</div><div class="kpi-val" style="color:var(--green);font-size:17px">${firstP ? (firstP.played_at || '').slice(0, 10) : '-'}</div><div class="kpi-sub">${firstV ? `1ª vez: ${esc(firstV.title)}` : 'Sin reproducciones'}</div></div>
          <div class="kpi"><div class="kpi-lbl">ÚLTIMA REPRODUCCIÓN</div><div class="kpi-val" style="color:var(--amber);font-size:17px">${lastP ? (lastP.played_at || '').slice(0, 10) : '-'}</div><div class="kpi-sub">${lastV ? `Última: ${esc(lastV.title)}` : 'Sin reproducciones'}</div></div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin:8px 0 6px;flex-wrap:wrap;gap:6px">
          <strong style="font-size:11px;color:${filterV ? 'var(--green)' : 'var(--accent)'};letter-spacing:.04em">
            ${filterV ? `EVOLUCIÓN ACUMULADA: ${esc(cur.name)} — ${esc(filterV.title.toUpperCase())}` : `EVOLUCIÓN ACUMULADA TOTAL DE ${esc(cur.name)}`} (${chartPlays.length} escuchas)
          </strong>
          <div style="display:flex;gap:4px">
            <button id="ar-flt" class="btn btn-xs">${dfLabel()}</button>
            <button id="ar-pm-0" class="btn btn-xs ${!state.playTimeMode ? 'btn-primary' : ''}">Repros</button>
            <button id="ar-pm-1" class="btn btn-xs ${state.playTimeMode ? 'btn-primary' : ''}">Tiempo</button>
            ${filterV ? `<button id="ar-ver-tot" class="btn btn-xs">Ver Total</button>` : ''}
          </div>
        </div>
        <div class="chart-box" style="height:185px;margin-bottom:14px;display:grid;place-items:center">
          ${chartPlays.length ? `<canvas id="chart-artist"></canvas>` : `<span style="font-size:12px;color:var(--muted)">Sin reproducciones registradas para mostrar curva</span>`}
        </div>

        <div style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:8px;letter-spacing:.04em">DISCOS DE ${esc(cur.name)} (${cur.vinyls.length}) · Haz clic en un disco para ver su gráfica individual</div>
        <div style="display:flex;flex-direction:column;gap:7px">
          ${cur.vinyls.map(v => {
            const cu = coverUrl(v.cover_image);
            const vP = allArtPlays.filter(p => p.vinyl_id === v.id);
            const isAct = filterV && filterV.id === v.id;
            const mins = (v.play_count || 0) * (v.duration_minutes || 40);
            const dtInfo = vP.length ? `1ª: ${(vP[0].played_at || '').slice(0, 10)} · Última: ${(vP[vP.length - 1].played_at || '').slice(0, 10)}` : 'Sin reproducciones';
            return `<div data-ar-vrow="${v.id}" style="display:flex;align-items:center;gap:12px;background:${isAct ? 'rgba(34,197,94,.08)' : 'var(--card)'};border:1px solid ${isAct ? 'var(--green)' : 'var(--border)'};border-radius:10px;padding:8px 12px;cursor:pointer">
              ${cu ? `<img src="${cu}" style="width:44px;height:44px;border-radius:6px;object-fit:cover" />` : `<div style="width:44px;height:44px;border-radius:6px;background:var(--bg);display:grid;place-items:center">♫</div>`}
              <div style="flex:1;min-width:0">
                <div style="font-weight:700;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(v.title)}</div>
                <div style="font-size:11.5px;color:var(--muted)">${v.year || '-'} · ${esc(v.format || '12" LP')} · ${esc(v.cond || 'NM')} · <span style="color:${STATUS_COLORS[v.status]}">${STATUS_LABELS[v.status]}</span></div>
              </div>
              <span class="${isAct ? 'tag-out-green' : 'tag-out-cyan'}" style="margin:0">${v.play_count || 0} ${(v.play_count || 0) === 1 ? 'escucha' : 'escuchas'}</span>
              <span style="font-size:12px;font-weight:700;min-width:52px;text-align:right">${fmtDur(mins)}</span>
              <span style="font-size:11px;color:var(--muted);min-width:155px;text-align:right">${dtInfo}</span>
              <button class="btn btn-xs ${isAct ? 'btn-green' : ''}" style="${isAct ? '' : 'color:var(--accent)'}" data-ar-vgr="${v.id}">${isAct ? 'Activa' : 'Gráfica'}</button>
              ${v.status === 0 ? `<button class="btn btn-xs edit-only" data-ar-vplay="${v.id}">Play</button>` : ''}
            </div>`;
          }).join('')}
        </div>
      </div>`;
  }

  root.innerHTML = `
    ${hdrHtml}
    <div style="display:grid;grid-template-columns:260px 1fr;gap:14px;align-items:start">
      <div class="panel-card" style="margin:0;padding:12px;max-height:calc(100vh - 120px);display:flex;flex-direction:column">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <strong style="font-size:14px">Listado</strong>
          <span style="font-size:11px;color:var(--muted)">${list.length} filtrados</span>
        </div>
        <input id="ar-q" type="search" list="dl-art-search" placeholder="🔍 Buscar artista..." value="${esc(state.artistSearch)}" style="width:100%;background:var(--card);border:1px solid var(--border);border-radius:8px;padding:7px 9px;font-size:12px;margin-bottom:8px" />
        ${buildDatalistHtml('dl-art-search', Object.values(map).map(a => a.name))}
        <div style="display:flex;gap:5px;margin-bottom:10px">
          <select id="ar-sort" style="flex:1;background:var(--card);border:1px solid var(--border);border-radius:8px;padding:6px 8px;font-size:11.5px">
            <option value="count" ${state.artistSortBy === 'count' ? 'selected' : ''}>Orden: N.º de vinilos</option>
            <option value="plays" ${state.artistSortBy === 'plays' ? 'selected' : ''}>Orden: Escuchas</option>
            <option value="value" ${state.artistSortBy === 'value' ? 'selected' : ''}>Orden: Precio total</option>
            <option value="roi" ${state.artistSortBy === 'roi' ? 'selected' : ''}>Orden: ROI total</option>
            <option value="name" ${state.artistSortBy === 'name' ? 'selected' : ''}>Orden: Nombre</option>
            <option value="time" ${state.artistSortBy === 'time' ? 'selected' : ''}>Orden: Duración total</option>
          </select>
          <button id="ar-inv" class="btn btn-xs">${state.artistSortInv ? '↑' : '↓'}</button>
        </div>
        <div style="overflow-y:auto;display:flex;flex-direction:column;gap:5px">
          ${list.map(ar => {
            const img = coverUrl(state.artistImages[ar.name.toLowerCase()]);
            const selA = cur && cur.name.toLowerCase() === ar.name.toLowerCase();
            return `<div data-art-sel="${esc(ar.name)}" style="display:flex;align-items:center;gap:9px;padding:7px 8px;border-radius:8px;cursor:pointer;background:${selA ? 'var(--accent-soft)' : 'var(--card)'};border:1px solid ${selA ? 'var(--accent)' : 'var(--border)'}">
              ${img ? `<img src="${img}" style="width:34px;height:34px;border-radius:6px;object-fit:cover;flex-shrink:0" />`
                    : `<div style="width:34px;height:34px;border-radius:6px;background:var(--bg);display:grid;place-items:center;font-weight:800;font-size:13px;color:var(--muted);flex-shrink:0">${esc(ar.name[0] || '?')}</div>`}
              <div style="min-width:0;flex:1">
                <div style="font-weight:700;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:${selA ? 'var(--accent)' : 'var(--text)'}">${esc(ar.name)}</div>
                <div style="font-size:11px;color:var(--muted)">${ar.vinyls.length} vinilos · ${ar.plays} escuchas</div>
              </div>
            </div>`;
          }).join('') || '<div style="color:var(--muted);font-size:12px;text-align:center;padding:20px">Sin resultados</div>'}
        </div>
      </div>
      <div>${rightHtml}</div>
    </div>`;

  bindArtistCommonHandlers(root, isAllArt, allArtMask);
  root.querySelectorAll('[data-art-sel]').forEach(el => el.onclick = () => {
    state.selectedArtist = el.dataset.artSel;
    state.artistFilterVinylId = 0;
    renderArtists(root);
  });
  const pInp = document.getElementById('ar-photo-inp');
  if (pInp && cur) pInp.onchange = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const path = await uploadImageToStorage(f, 'artist');
    if (path) {
      await sb.from('artist_images').upsert({ artist_name: cur.name, image_path: path }, { onConflict: 'user_id,artist_name' });
      showToast('Foto de artista actualizada');
      await loadAllData();
    }
  };
  const bFlt = document.getElementById('ar-flt'); if (bFlt) bFlt.onclick = () => openDateFilterModal();
  const bPm0 = document.getElementById('ar-pm-0'); if (bPm0) bPm0.onclick = () => { state.playTimeMode = false; renderArtists(root); };
  const bPm1 = document.getElementById('ar-pm-1'); if (bPm1) bPm1.onclick = () => { state.playTimeMode = true; renderArtists(root); };
  const bTot = document.getElementById('ar-ver-tot'); if (bTot) bTot.onclick = () => { state.artistFilterVinylId = 0; renderArtists(root); };

  const toggleVinylGraph = (vid) => {
    state.artistFilterVinylId = (state.artistFilterVinylId === vid) ? 0 : vid;
    renderArtists(root);
  };
  root.querySelectorAll('[data-ar-vrow]').forEach(el => el.onclick = () => toggleVinylGraph(Number(el.dataset.arVrow)));
  root.querySelectorAll('[data-ar-vgr]').forEach(b => b.onclick = (e) => { e.stopPropagation(); toggleVinylGraph(Number(b.dataset.arVgr)); });
  root.querySelectorAll('[data-ar-vplay]').forEach(b => b.onclick = (e) => { e.stopPropagation(); registerPlay(Number(b.dataset.arVplay)); });

  if (chartPlays.length) {
    buildPlayEvolutionChart(document.getElementById('chart-artist'), chartPlays, state.playTimeMode, filterV ? '#22c55e' : '#38bdf8');
  }
}

function bindArtistCommonHandlers(root, isAllArt, allArtMask) {
  document.getElementById('ar-view-list').onclick = () => { state.artistViewMode = 'list'; renderArtists(root); };
  document.getElementById('ar-view-mos').onclick = () => { state.artistViewMode = 'mosaic'; renderArtists(root); };
  document.getElementById('ar-st-all').onclick = () => {
    state.artistStatusMask = isAllArt ? ((1 << 0) | (1 << 1)) : allArtMask;
    renderArtists(root);
  };
  root.querySelectorAll('[data-abit]').forEach(p => p.onclick = () => {
    state.artistStatusMask ^= (1 << Number(p.dataset.abit));
    if ((state.artistStatusMask & allArtMask) === 0) state.artistStatusMask = 1;
    renderArtists(root);
  });
  const qInp = document.getElementById('ar-q');
  if (qInp) qInp.oninput = (e) => {
    state.artistSearch = e.target.value;
    renderArtists(root);
    const ni = document.getElementById('ar-q');
    if (ni) { ni.focus(); ni.setSelectionRange(ni.value.length, ni.value.length); }
  };
  const sEl = document.getElementById('ar-sort');
  if (sEl) sEl.onchange = (e) => { state.artistSortBy = e.target.value; renderArtists(root); };
  const iEl = document.getElementById('ar-inv');
  if (iEl) iEl.onclick = () => { state.artistSortInv = !state.artistSortInv; renderArtists(root); };
}

/* ==================== 3. EXPOSITOR MODULAR Y ARMARIOS ==================== */
function pushDispUndo() {
  state.dispUndo.push(JSON.parse(JSON.stringify(state.dispDraft)));
  if (state.dispUndo.length > 25) state.dispUndo.shift();
  state.dispDirty = true;
}

function dispFilterVinyl(v) {
  if (!v) return false;
  if (state.dispFilterMode === 1) return v.status === 0;
  if (state.dispFilterMode === 2) return v.status === 0 || v.status === 1;
  return true;
}

function moveVinylToTarget(vid, unitId, shelfId, pos) {
  pushDispUndo();
  state.dispDraft.items = state.dispDraft.items.filter(it => it.vinyl_id !== vid);
  const newPos = pos !== null ? pos : state.dispDraft.items.filter(it => it.unit_id === unitId && it.shelf_id === shelfId).length;
  state.dispDraft.items.push({ id: -Date.now(), unit_id: unitId, shelf_id: shelfId || 0, position: newPos, vinyl_id: vid });
  state.dispMovingVinylId = 0;
  state.dispHighlightId = vid;
  showToast('Vinilo movido (recuerda pulsar Guardar Cambios)');
}

async function saveDisplayDraftToSupabase() {
  const d = state.dispDraft;
  if (!d) return;
  showToast('Guardando cambios del expositor...');
  await sb.from('storage_items').delete().neq('id', -999999);
  await sb.from('storage_shelves').delete().neq('id', -999999);
  await sb.from('storage_units').delete().neq('id', -999999);

  const unitIdMap = {};
  for (let i = 0; i < d.units.length; i++) {
    const u = d.units[i];
    const { data } = await sb.from('storage_units').insert({
      name: u.name, unit_type: u.unit_type, cols: u.cols || 6, rows: u.rows || 3, sort_order: i
    }).select().single();
    if (data) unitIdMap[u.id] = data.id;
  }

  const shelfIdMap = {};
  for (let i = 0; i < d.shelves.length; i++) {
    const sh = d.shelves[i];
    const newUid = unitIdMap[sh.unit_id];
    if (!newUid) continue;
    const { data } = await sb.from('storage_shelves').insert({
      unit_id: newUid, name: sh.name, sort_order: i
    }).select().single();
    if (data) shelfIdMap[sh.id] = data.id;
  }

  const itemRows = d.items
    .filter(it => unitIdMap[it.unit_id])
    .map(it => ({
      unit_id: unitIdMap[it.unit_id],
      shelf_id: it.shelf_id ? (shelfIdMap[it.shelf_id] || 0) : 0,
      position: it.position || 0,
      vinyl_id: it.vinyl_id
    }));
  if (itemRows.length) await sb.from('storage_items').insert(itemRows);

  state.dispDirty = false;
  state.dispUndo = [];
  if (state.selectedUnitId && unitIdMap[state.selectedUnitId]) state.selectedUnitId = unitIdMap[state.selectedUnitId];
  if (state.selectedShelfId && shelfIdMap[state.selectedShelfId]) state.selectedShelfId = shelfIdMap[state.selectedShelfId];
  showToast('¡Expositor guardado en Supabase!');
  await loadAllData();
}

async function exportExpositorPng(unit, d) {
  if (!unit) return;
  const cols = unit.cols || 6;
  const rows = unit.rows || 3;
  const pad = 28;
  const gap = 18;
  const cellW = 240;
  const cellH = 296;
  const hdrH = 68;
  const W = pad * 2 + cols * cellW + (cols - 1) * gap;
  const H = pad * 2 + hdrH + rows * cellH + (rows - 1) * gap;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0d1017';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${unit.name} (${cols}×${rows})`, pad, pad + 34);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '14px system-ui, -apple-system, sans-serif';
  ctx.fillText('Vinyl Vault · Expositor Modular', pad, pad + 56);

  const loadImg = (url) => new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });

  const items = d.items.filter(it => it.unit_id === unit.id && dispFilterVinyl(state.vinyls.find(x => x.id === it.vinyl_id)));
  const totalSlots = cols * rows;

  for (let idx = 0; idx < totalSlots; idx++) {
    const c = idx % cols;
    const r = Math.floor(idx / cols);
    const x = pad + c * (cellW + gap);
    const y = pad + hdrH + r * (cellH + gap);

    ctx.fillStyle = '#151924';
    ctx.strokeStyle = '#252c3d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, cellW, cellH, 12);
    ctx.fill();
    ctx.stroke();

    const covPad = 10;
    const covSize = cellW - covPad * 2;
    const covX = x + covPad;
    const covY = y + covPad;
    ctx.fillStyle = '#0f131c';
    ctx.beginPath();
    ctx.roundRect(covX, covY, covSize, covSize, 8);
    ctx.fill();

    const slotVinyls = items.filter(it => it.position === idx).map(it => state.vinyls.find(v => v.id === it.vinyl_id)).filter(Boolean);
    if (slotVinyls.length === 1) {
      const img = await loadImg(coverUrl(slotVinyls[0].cover_image));
      if (img) ctx.drawImage(img, covX, covY, covSize, covSize);
    } else if (slotVinyls.length > 1) {
      const small = slotVinyls.find(v => isSmallFormat(v.format));
      const big = slotVinyls.find(v => v !== small) || slotVinyls[0];
      const front = small || slotVinyls[1];
      const imgBig = await loadImg(coverUrl(big.cover_image));
      const imgFront = await loadImg(coverUrl(front.cover_image));
      if (small && !isSmallFormat(big.format)) {
        if (imgBig) ctx.drawImage(imgBig, covX, covY, covSize, covSize);
        if (imgFront) {
          const s = Math.round(covSize * 0.64);
          ctx.drawImage(imgFront, covX + (covSize - s) / 2, covY + covSize - s - 8, s, s);
        }
      } else {
        const s = Math.round(covSize * 0.82);
        if (imgBig) ctx.drawImage(imgBig, covX + 6, covY + 6, s, s);
        if (imgFront) ctx.drawImage(imgFront, covX + covSize - s - 6, covY + covSize - s - 6, s, s);
      }
    }

    // Slot number pill
    const numTxt = slotVinyls.length > 1 ? `#${idx + 1} · ×${slotVinyls.length}` : `#${idx + 1}`;
    ctx.fillStyle = 'rgba(13,15,20,0.88)';
    ctx.beginPath();
    ctx.roundRect(covX + 6, covY + 6, ctx.measureText(numTxt).width + 14, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(numTxt, covX + 13, covY + 21);

    // Title & Artist
    const textY = covY + covSize + 22;
    ctx.save();
    ctx.beginPath();
    ctx.rect(covX, covY + covSize + 4, covSize, 52);
    ctx.clip();
    if (slotVinyls.length === 1) {
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(slotVinyls[0].title || '-', covX, textY);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText(slotVinyls[0].artist || '-', covX, textY + 18);
    } else if (slotVinyls.length > 1) {
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(`${slotVinyls[0].title} (+${slotVinyls.length - 1})`, covX, textY);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText(`${slotVinyls.length} discos en casilla`, covX, textY + 18);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText('Vacía', covX, textY);
    }
    ctx.restore();
  }

  try {
    const a = document.createElement('a');
    a.download = `${(unit.name || 'expositor').replace(/[^a-z0-9_\-]/gi, '_')}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
    showToast('PNG exportado correctamente');
  } catch (e) {
    showToast('Error al exportar PNG (CORS de imagen): ' + e.message);
  }
}

function renderDisplay(root) {
  if (!state.dispDraft) {
    state.dispDraft = {
      units: JSON.parse(JSON.stringify(state.storageUnits)),
      shelves: JSON.parse(JSON.stringify(state.storageShelves)),
      items: JSON.parse(JSON.stringify(state.storageItems))
    };
  }
  const d = state.dispDraft;
  const unit = state.selectedUnitId ? (d.units.find(u => u.id === state.selectedUnitId) || null) : null;
  if (state.selectedUnitId && !unit) state.selectedUnitId = null;
  const movingVinyl = state.dispMovingVinylId ? state.vinyls.find(v => v.id === state.dispMovingVinylId) : null;

  const dispPlacedVinyls = d.items.map(it => state.vinyls.find(x => x.id === it.vinyl_id)).filter(Boolean);
  const filterBarHtml = `
    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:16px">
      <input id="dp-search" type="search" list="dl-disp-search" placeholder="🔍 Buscar vinilo en expositores y armarios..." value="${esc(state.dispSearch)}"
        style="flex:0 1 290px;min-width:210px;background:var(--panel);border:1px solid var(--border);border-radius:8px;padding:7px 11px;color:var(--text);font-size:12.5px" />
      ${buildDatalistHtml('dl-disp-search', dispPlacedVinyls.flatMap(v => [v.title, v.artist]))}
      <button class="pill ${state.dispFilterMode === 0 ? 'active' : ''}" data-dp-flt="0">Todos</button>
      <button class="pill ${state.dispFilterMode === 1 ? 'active' : ''}" data-dp-flt="1">Solo en colección</button>
      <button class="pill ${state.dispFilterMode === 2 ? 'active' : ''}" data-dp-flt="2">Colección y pendientes</button>
    </div>
  `;

  const moveBannerHtml = movingVinyl ? `
    <div class="panel-card" style="border-color:var(--green);display:flex;justify-content:space-between;align-items:center;padding:10px 14px;margin-bottom:14px">
      <span>📦 Moviendo <strong>${esc(movingVinyl.title)}</strong> — haz clic en la casilla o estantería destino</span>
      <button id="dp-cancel-move" class="btn btn-xs btn-danger">Cancelar</button>
    </div>
  ` : '';

  const undoSaveBtnsHtml = `
    <button id="dp-undo" class="btn btn-sm edit-only ${state.dispUndo.length ? 'btn-amber' : ''}" ${state.dispUndo.length ? '' : 'disabled style="opacity:.55"'}>Deshacer${state.dispUndo.length ? ` (${state.dispUndo.length})` : ''}</button>
    <button id="dp-save" class="btn btn-sm edit-only ${state.dispDirty ? 'btn-green' : ''}" ${state.dispDirty ? '' : 'disabled style="opacity:.55"'}>${state.dispDirty ? 'Guardar Cambios' : 'Guardado'}</button>
  `;

  // ==================== VISTA PRINCIPAL (OVERVIEW DE SITIOS) ====================
  if (!unit) {
    const cardsHtml = d.units.map(u => {
      const isExp = u.unit_type === 0;
      const uItems = d.items.filter(it => it.unit_id === u.id && dispFilterVinyl(state.vinyls.find(v => v.id === it.vinyl_id)));
      const uShelves = d.shelves.filter(s => s.unit_id === u.id);
      const badgeText = isExp
        ? `EXPOSITOR ${u.cols || 6}×${u.rows || 3}`
        : `ARMARIO · ${uShelves.length} ${uShelves.length === 1 ? 'estantería' : 'estanterías'}`;
      const countText = isExp
        ? `${uItems.length} / ${(u.cols || 6) * (u.rows || 3)} casillas`
        : `${uItems.length} vinilos`;

      const orderedItems = isExp
        ? [...uItems].sort((a, b) => a.position - b.position)
        : uItems;
      const previewCovers = [];
      for (const it of orderedItems) {
        if (previewCovers.length >= 5) break;
        const v = state.vinyls.find(x => x.id === it.vinyl_id);
        const cu = v ? coverUrl(v.cover_image) : '';
        if (cu) previewCovers.push({ cu, title: v.title });
      }

      return `
        <div class="disp-site-card">
          <div class="disp-site-top">
            <span class="disp-type-badge ${isExp ? 'exp' : 'cab'}">${badgeText}</span>
            <span style="font-size:12px;color:var(--muted)">${countText}</span>
          </div>
          <div style="font-size:17px;font-weight:800">${esc(u.name)}</div>
          <div class="disp-site-thumbs">
            ${previewCovers.length
              ? previewCovers.map(p => `<img src="${p.cu}" title="${esc(p.title)}" />`).join('')
              : '<span style="font-size:12px;color:var(--muted)">Sin vinilos asignados</span>'}
          </div>
          <div style="display:flex;gap:8px;margin-top:auto">
            <button class="btn btn-primary" style="flex:1;justify-content:center" data-open-unit="${u.id}">Abrir</button>
            <button class="btn edit-only" data-cfg-unit="${u.id}">Editar</button>
          </div>
        </div>`;
    }).join('');

    root.innerHTML = `
      <div class="page-hdr">
        <h2>Expositor y Almacenaje Modular</h2>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <button id="dp-new-site" class="btn btn-sm btn-primary edit-only">+ Añadir Sitio</button>
          ${undoSaveBtnsHtml}
        </div>
      </div>
      ${moveBannerHtml}
      ${filterBarHtml}
      <div class="disp-site-grid">
        ${cardsHtml}
        <div id="dp-add-card" class="disp-add-card edit-only">
          <div class="disp-add-circle">+</div>
          <div style="font-size:13px;font-weight:600">+ Añadir Sitio (Expositor o Armario)</div>
        </div>
      </div>
    `;
  } else if (unit.unit_type === 0) {
    // ==================== VISTA INTERIOR: EXPOSITOR (CUADRÍCULA) ====================
    const cols = unit.cols || 6;
    const rows = unit.rows || 3;
    const totalSlots = cols * rows;
    const items = d.items.filter(it => {
      if (it.unit_id !== unit.id) return false;
      const v = state.vinyls.find(x => x.id === it.vinyl_id);
      if (!v) return false;
      if (state.dispFilterMode === 1) return v.status === 0 || v.status === 1;
      return dispFilterVinyl(v);
    });

    const gridHtml = `<div class="disp-grid" style="grid-template-columns:repeat(${cols}, minmax(0, 1fr))">
      ${Array.from({ length: totalSlots }, (_, idx) => {
        const slotVinyls = items.filter(it => it.position === idx).map(it => state.vinyls.find(x => x.id === it.vinyl_id)).filter(Boolean);
        const isHl = slotVinyls.some(v => v.id === state.dispHighlightId);
        const isPendingDim = state.dispFilterMode === 1 && slotVinyls.length > 0 && slotVinyls.every(v => v.status === 1);
        let coverInner = `<span style="color:var(--muted);font-size:20px;opacity:.5">+</span>`;
        let metaHtml = `<div class="disp-slot-title" style="color:var(--muted)">Vacía</div><div class="disp-slot-sub">&nbsp;</div>`;

        if (slotVinyls.length === 1) {
          const v = slotVinyls[0], cu = coverUrl(v.cover_image);
          coverInner = cu
            ? `<img class="slot-main" src="${cu}" title="${esc(v.title)}" />`
            : `<small style="padding:6px;text-align:center;color:var(--muted)">${esc(v.title)}</small>`;
          metaHtml = `<div class="disp-slot-title" title="${esc(v.title)}">${esc(v.title)}</div>
                      <div class="disp-slot-sub" title="${esc(v.artist)}">${esc(v.artist)}</div>`;
        } else if (slotVinyls.length > 1) {
          const small = slotVinyls.find(v => isSmallFormat(v.format));
          const big = slotVinyls.find(v => v !== small) || slotVinyls[0];
          const front = small || slotVinyls[1];
          const cuBig = coverUrl(big.cover_image);
          const cuFront = coverUrl(front.cover_image);
          if (small && !isSmallFormat(big.format)) {
            coverInner = `${cuBig ? `<img class="slot-main" src="${cuBig}" />` : ''}
                          ${cuFront ? `<img class="slot-front-small" src="${cuFront}" title="${esc(front.title)}" />` : ''}`;
          } else {
            coverInner = `${cuBig ? `<img class="slot-back" src="${cuBig}" />` : ''}
                          ${cuFront ? `<img class="slot-front-same" src="${cuFront}" title="${esc(front.title)}" />` : ''}`;
          }
          metaHtml = `<div class="disp-slot-title" title="${esc(slotVinyls[0].title)}">${esc(slotVinyls[0].title)} (+${slotVinyls.length - 1})</div>
                      <div class="disp-slot-sub" style="color:var(--accent)">${slotVinyls.length} discos en casilla</div>`;
        }

        const badgeTxt = slotVinyls.length > 1 ? `#${idx + 1} · ×${slotVinyls.length}` : `#${idx + 1}`;
        return `<div class="disp-slot-card ${slotVinyls.length ? '' : 'empty'} ${isHl ? 'highlight' : ''} ${movingVinyl ? 'move-target' : ''}" data-slot="${idx}">
          <div class="disp-slot-cover ${isPendingDim ? 'is-pending' : ''}">
            <span class="disp-slot-num">${badgeTxt}</span>
            ${coverInner}
            ${isPendingDim ? '<span class="disp-slot-pending-lbl">Pendiente</span>' : ''}
          </div>
          <div class="disp-slot-meta">${metaHtml}</div>
        </div>`;
      }).join('')}
    </div>`;

    root.innerHTML = `
      <div class="page-hdr">
        <div style="display:flex;align-items:center;gap:12px">
          <button id="dp-back" class="btn btn-sm">&lt;- Sitios</button>
          <h2>${esc(unit.name)} (${cols}×${rows})</h2>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <button id="dp-cfg-cur" class="btn btn-sm edit-only">Configurar</button>
          <button id="dp-export-png" class="btn btn-sm btn-primary">Exportar PNG</button>
          ${undoSaveBtnsHtml}
        </div>
      </div>
      ${moveBannerHtml}
      ${filterBarHtml}
      ${gridHtml}
    `;
  } else {
    // ==================== VISTA INTERIOR: ARMARIO (ESTANTERÍAS) ====================
    const shelves = d.shelves.filter(s => s.unit_id === unit.id);
    if ((!state.selectedShelfId || !shelves.some(s => s.id === state.selectedShelfId)) && shelves.length) {
      state.selectedShelfId = shelves[0].id;
    }
    const curShelf = shelves.find(s => s.id === state.selectedShelfId) || null;
    const shItems = curShelf ? d.items
      .filter(it => it.unit_id === unit.id && it.shelf_id === curShelf.id)
      .filter(it => dispFilterVinyl(state.vinyls.find(x => x.id === it.vinyl_id)))
      .sort((a, b) => a.position - b.position) : [];

    const shelfTabsHtml = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:14px">
        ${shelves.map(sh => {
          const cnt = d.items.filter(it => it.unit_id === unit.id && it.shelf_id === sh.id && dispFilterVinyl(state.vinyls.find(v => v.id === it.vinyl_id))).length;
          return `<button class="pill ${sh.id === state.selectedShelfId ? 'active' : ''}" data-sh="${sh.id}">${esc(sh.name)} (${cnt})</button>`;
        }).join('')}
        <button id="sh-new" class="btn btn-xs edit-only">+ Subdivisión</button>
        ${curShelf ? `<button id="sh-edit" class="btn btn-xs edit-only">Editar Estantería</button>` : ''}
      </div>
    `;

    const shelfPanelHtml = curShelf ? `
      <div class="panel-card" style="min-height:360px">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px">
          <strong style="font-size:13.5px">${esc(unit.name)} · ${esc(curShelf.name)} (${shItems.length} ${shItems.length === 1 ? 'vinilo' : 'vinilos'}${shItems.length ? ` numerados del #1 al #${shItems.length}` : ''})</strong>
          <div style="display:flex;gap:8px;align-items:center">
            ${movingVinyl ? `<button id="sh-drop-here" class="btn btn-sm btn-green edit-only">📥 Colocar aquí</button>` : ''}
            <button id="sh-add-vinyl" class="btn btn-sm btn-primary edit-only">+ Añadir Vinilo Aquí</button>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px">
          ${shItems.length ? shItems.map((it, idx) => {
            const v = state.vinyls.find(x => x.id === it.vinyl_id);
            const cu = v ? coverUrl(v.cover_image) : '';
            const hl = v && v.id === state.dispHighlightId;
            return `<div class="disp-shelf-row ${hl ? 'highlight' : ''}" data-vid="${v?.id || 0}">
              <span class="disp-shelf-num">#${idx + 1}</span>
              ${cu ? `<img src="${cu}" style="width:44px;height:44px;border-radius:6px;object-fit:cover;background:var(--panel)" />` : `<div style="width:44px;height:44px;border-radius:6px;background:var(--panel)"></div>`}
              <div style="flex:1;min-width:0">
                <div style="font-weight:700;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(v?.title || '-')}</div>
                <div style="font-size:11.5px;color:var(--muted)">${esc(v?.artist || '-')}${v?.year ? ` · ${v.year}` : ''} · ${esc(v?.format || '12" LP')}</div>
              </div>
              <span style="font-size:11.5px;color:var(--muted);white-space:nowrap">${esc(unit.name)} · ${esc(curShelf.name)} · #${idx + 1}</span>
              <div class="edit-only" style="display:flex;gap:5px;align-items:center">
                ${shItems.length > 1 ? `<button class="btn btn-xs" data-sh-up="${v?.id}" ${idx === 0 ? 'disabled' : ''}>↑</button><button class="btn btn-xs" data-sh-dn="${v?.id}" ${idx === shItems.length - 1 ? 'disabled' : ''}>↓</button>` : ''}
                <button class="btn btn-xs" data-sh-move="${v?.id}">Mover</button>
                <button class="btn btn-xs btn-danger" data-sh-rm="${v?.id}">x</button>
              </div>
            </div>`;
          }).join('') : '<div style="text-align:center;color:var(--muted);padding:42px 0">Estantería vacía. Usa "+ Añadir Vinilo Aquí" para colocar vinilos.</div>'}
        </div>
      </div>
    ` : '<div class="panel-card" style="color:var(--muted)">Este armario todavía no tiene estanterías. Crea una con "+ Subdivisión".</div>';

    root.innerHTML = `
      <div class="page-hdr">
        <div style="display:flex;align-items:center;gap:12px">
          <button id="dp-back" class="btn btn-sm">&lt;- Sitios</button>
          <h2>${esc(unit.name)} (Armario)</h2>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <button id="dp-cfg-cur" class="btn btn-sm edit-only">Configurar</button>
          ${undoSaveBtnsHtml}
        </div>
      </div>
      ${moveBannerHtml}
      ${filterBarHtml}
      ${shelfTabsHtml}
      ${shelfPanelHtml}
    `;
  }

  // ==================== EVENTOS COMUNES Y ESPECÍFICOS ====================
  const bUndo = document.getElementById('dp-undo');
  if (bUndo) bUndo.onclick = () => {
    if (!state.dispUndo.length) return;
    state.dispDraft = state.dispUndo.pop();
    state.dispDirty = state.dispUndo.length > 0;
    renderDisplay(root);
  };
  const bSave = document.getElementById('dp-save');
  if (bSave) bSave.onclick = () => { if (state.dispDirty) saveDisplayDraftToSupabase(); };
  const bCancelM = document.getElementById('dp-cancel-move');
  if (bCancelM) bCancelM.onclick = () => { state.dispMovingVinylId = 0; renderDisplay(root); };
  const bNewSite = document.getElementById('dp-new-site');
  if (bNewSite) bNewSite.onclick = () => openNewStorageUnitModal(0);
  const bAddCard = document.getElementById('dp-add-card');
  if (bAddCard) bAddCard.onclick = () => openNewStorageUnitModal(0);
  const bBack = document.getElementById('dp-back');
  if (bBack) bBack.onclick = () => { state.selectedUnitId = null; state.selectedShelfId = null; state.dispHighlightId = 0; state.dispSearch = ''; renderDisplay(root); };
  const bCfgCur = document.getElementById('dp-cfg-cur');
  if (bCfgCur && unit) bCfgCur.onclick = () => openConfigStorageUnitModal(unit);
  const bExpPng = document.getElementById('dp-export-png');
  if (bExpPng && unit) bExpPng.onclick = () => exportExpositorPng(unit, d);

  root.querySelectorAll('[data-dp-flt]').forEach(b => b.onclick = () => {
    state.dispFilterMode = Number(b.dataset.dpFlt);
    renderDisplay(root);
  });

  const inpSearch = document.getElementById('dp-search');
  if (inpSearch) inpSearch.oninput = (e) => {
    state.dispSearch = e.target.value;
    const q = state.dispSearch.trim().toLowerCase();
    if (q.length >= 2) {
      const hit = d.items.find(it => {
        const v = state.vinyls.find(x => x.id === it.vinyl_id);
        return v && ((v.title || '').toLowerCase().includes(q) || (v.artist || '').toLowerCase().includes(q));
      });
      if (hit) {
        state.selectedUnitId = hit.unit_id;
        state.selectedShelfId = hit.shelf_id || null;
        state.dispHighlightId = hit.vinyl_id;
        renderDisplay(root);
        const inp = document.getElementById('dp-search');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }
    } else {
      state.dispHighlightId = 0;
    }
  };

  root.querySelectorAll('[data-open-unit]').forEach(b => b.onclick = () => {
    state.selectedUnitId = Number(b.dataset.openUnit);
    state.selectedShelfId = null;
    state.dispHighlightId = 0;
    renderDisplay(root);
  });
  root.querySelectorAll('[data-cfg-unit]').forEach(b => b.onclick = () => {
    const u = d.units.find(x => x.id === Number(b.dataset.cfgUnit));
    if (u) openConfigStorageUnitModal(u);
  });
  root.querySelectorAll('[data-sh]').forEach(b => b.onclick = () => {
    state.selectedShelfId = Number(b.dataset.sh);
    renderDisplay(root);
  });

  const bShNew = document.getElementById('sh-new');
  if (bShNew && unit) bShNew.onclick = () => openShelfModal(unit, null);
  const bShEdit = document.getElementById('sh-edit');
  if (bShEdit && unit && state.selectedShelfId) {
    const sh = d.shelves.find(s => s.id === state.selectedShelfId);
    if (sh) bShEdit.onclick = () => openShelfModal(unit, sh);
  }
  const bShDrop = document.getElementById('sh-drop-here');
  if (bShDrop && movingVinyl && unit) bShDrop.onclick = () => {
    moveVinylToTarget(movingVinyl.id, unit.id, state.selectedShelfId, null);
    renderDisplay(root);
  };
  const bShAdd = document.getElementById('sh-add-vinyl');
  if (bShAdd && unit) bShAdd.onclick = () => openAssignVinylModal(unit.id, state.selectedShelfId, null);

  root.querySelectorAll('[data-slot]').forEach(el => {
    el.onclick = () => {
      const pos = Number(el.dataset.slot);
      if (movingVinyl && !state.basicMode) {
        moveVinylToTarget(movingVinyl.id, unit.id, 0, pos);
        renderDisplay(root);
        return;
      }
      const slotItems = d.items.filter(it => it.unit_id === unit.id && it.position === pos);
      if (state.basicMode) {
        if (slotItems.length === 1) openVinylDetailModal(slotItems[0].vinyl_id);
        else if (slotItems.length > 1) openSlotManagerModal(unit, pos);
      } else {
        openSlotManagerModal(unit, pos);
      }
    };
  });

  const swapShelfItem = (vid, dir) => {
    const shItems = d.items.filter(it => it.unit_id === unit.id && it.shelf_id === state.selectedShelfId).sort((a, b) => a.position - b.position);
    const i = shItems.findIndex(it => it.vinyl_id === vid);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= shItems.length) return;
    pushDispUndo();
    const curItems = state.dispDraft.items.filter(it => it.unit_id === unit.id && it.shelf_id === state.selectedShelfId).sort((a, b) => a.position - b.position);
    const tmp = curItems[i].position; curItems[i].position = curItems[j].position; curItems[j].position = tmp;
    renderDisplay(root);
  };
  root.querySelectorAll('[data-sh-up]').forEach(b => b.onclick = (e) => { e.stopPropagation(); swapShelfItem(Number(b.dataset.shUp), -1); });
  root.querySelectorAll('[data-sh-dn]').forEach(b => b.onclick = (e) => { e.stopPropagation(); swapShelfItem(Number(b.dataset.shDn), 1); });
  root.querySelectorAll('[data-sh-move]').forEach(b => b.onclick = (e) => {
    e.stopPropagation();
    state.dispMovingVinylId = Number(b.dataset.shMove);
    renderDisplay(root);
  });
  root.querySelectorAll('[data-sh-rm]').forEach(b => b.onclick = (e) => {
    e.stopPropagation();
    pushDispUndo();
    d.items = d.items.filter(it => it.vinyl_id !== Number(b.dataset.shRm));
    renderDisplay(root);
  });
  root.querySelectorAll('.disp-shelf-row[data-vid]').forEach(row => row.onclick = () => {
    const vid = Number(row.dataset.vid);
    if (vid) openVinylDetailModal(vid);
  });
}

function openNewStorageUnitModal(initialType = 0) {
  let unitType = initialType;
  const render = () => {
    const isExp = unitType === 0;
    const root = document.getElementById('modal-root');
    root.innerHTML = `<div class="modal-backdrop" id="md-bg">
      <div class="modal-box narrow">
        <h3 style="color:var(--accent);margin-bottom:16px">Nuevo Sitio de Almacenaje</h3>
        <form id="f-unit">
          <div class="field">
            <label>Tipo de sección</label>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
              <button type="button" id="nt-exp" class="btn ${isExp ? 'btn-primary' : ''}" style="justify-content:center">Expositor (Cuadrícula)</button>
              <button type="button" id="nt-cab" class="btn ${!isExp ? 'btn-primary' : ''}" style="justify-content:center">Armario (Estanterías)</button>
            </div>
          </div>
          <div class="field">
            <label>Nombre de la sección</label>
            <input name="name" required placeholder="${isExp ? 'Ej. Expositor Salón' : 'Ej. Armario 1'}" />
          </div>
          ${isExp ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
            <div class="field"><label>Columnas (H) [1-12]</label><input name="cols" type="number" min="1" max="12" value="6" /></div>
            <div class="field"><label>Filas (V) [1-8]</label><input name="rows" type="number" min="1" max="8" value="3" /></div>
          </div>` : ''}
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:20px">
            <button type="button" id="md-cancel" class="btn">Cancelar</button>
            <button type="submit" class="btn btn-primary" style="min-width:140px;justify-content:center">Crear Sitio</button>
          </div>
        </form>
      </div>
    </div>`;
    document.getElementById('md-cancel').onclick = closeModal;
    document.getElementById('nt-exp').onclick = () => { unitType = 0; render(); };
    document.getElementById('nt-cab').onclick = () => { unitType = 1; render(); };
    document.getElementById('f-unit').onsubmit = (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      pushDispUndo();
      const nid = -Date.now();
      state.dispDraft.units.push({
        id: nid, name: fd.get('name').trim(), unit_type: unitType,
        cols: isExp ? Math.min(12, Math.max(1, Number(fd.get('cols') || 6))) : 1,
        rows: isExp ? Math.min(8, Math.max(1, Number(fd.get('rows') || 3))) : 1,
        sort_order: state.dispDraft.units.length
      });
      if (!isExp) {
        state.dispDraft.shelves.push({ id: nid - 1, unit_id: nid, name: 'Estantería 1', sort_order: 0 });
      }
      state.selectedUnitId = nid;
      state.selectedShelfId = isExp ? null : (nid - 1);
      closeModal();
      renderAll();
    };
  };
  render();
}

function openConfigStorageUnitModal(unit) {
  const isExp = unit.unit_type === 0;
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop" id="md-bg">
    <div class="modal-box narrow">
      <h3 style="color:var(--accent);margin-bottom:16px">Configurar Sitio</h3>
      <form id="f-cfg-unit">
        <div class="field">
          <label>Nombre de la sección</label>
          <input name="name" required value="${esc(unit.name)}" />
        </div>
        ${isExp ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <div class="field"><label>Columnas (H) [1-12]</label><input name="cols" type="number" min="1" max="12" value="${unit.cols || 6}" /></div>
          <div class="field"><label>Filas (V) [1-8]</label><input name="rows" type="number" min="1" max="8" value="${unit.rows || 3}" /></div>
        </div>` : ''}
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:22px;gap:10px">
          <div style="display:flex;gap:8px">
            <button type="button" id="md-cancel" class="btn">Cancelar</button>
            <button type="button" id="md-del" class="btn btn-danger">Eliminar</button>
          </div>
          <button type="submit" class="btn btn-primary" style="min-width:130px;justify-content:center">Aplicar</button>
        </div>
      </form>
    </div>
  </div>`;
  document.getElementById('md-cancel').onclick = closeModal;
  document.getElementById('md-del').onclick = () => {
    if (!confirm(`¿Eliminar "${unit.name}" y vaciar sus ubicaciones?`)) return;
    pushDispUndo();
    state.dispDraft.units = state.dispDraft.units.filter(x => x.id !== unit.id);
    state.dispDraft.shelves = state.dispDraft.shelves.filter(x => x.unit_id !== unit.id);
    state.dispDraft.items = state.dispDraft.items.filter(x => x.unit_id !== unit.id);
    if (state.selectedUnitId === unit.id) {
      state.selectedUnitId = null;
      state.selectedShelfId = null;
    }
    closeModal();
    renderAll();
  };
  document.getElementById('f-cfg-unit').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    pushDispUndo();
    const target = state.dispDraft.units.find(x => x.id === unit.id);
    if (target) {
      target.name = fd.get('name').trim();
      if (isExp) {
        target.cols = Math.min(12, Math.max(1, Number(fd.get('cols') || 6)));
        target.rows = Math.min(8, Math.max(1, Number(fd.get('rows') || 3)));
      }
    }
    closeModal();
    renderAll();
  };
}

function openShelfModal(unit, shelf) {
  const isEdit = !!shelf;
  const defaultName = isEdit ? shelf.name : `Estantería ${state.dispDraft.shelves.filter(s => s.unit_id === unit.id).length + 1}`;
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop" id="md-bg">
    <div class="modal-box narrow">
      <h3 style="color:var(--accent);margin-bottom:16px">${isEdit ? 'Editar Estantería' : 'Nueva Subdivisión / Estantería'}</h3>
      <form id="f-shelf">
        <div class="field">
          <label>Nombre (Ej. Estantería 2, Balda Superior...)</label>
          <input name="name" required value="${esc(defaultName)}" />
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:22px;gap:10px">
          <div style="display:flex;gap:8px">
            <button type="button" id="md-cancel" class="btn">Cancelar</button>
            ${isEdit ? `<button type="button" id="md-del-sh" class="btn btn-danger">Eliminar</button>` : ''}
          </div>
          <button type="submit" class="btn btn-primary" style="min-width:130px;justify-content:center">${isEdit ? 'Aplicar' : 'Añadir'}</button>
        </div>
      </form>
    </div>
  </div>`;
  document.getElementById('md-cancel').onclick = closeModal;
  const bDel = document.getElementById('md-del-sh');
  if (bDel && isEdit) bDel.onclick = () => {
    if (!confirm(`¿Eliminar la estantería "${shelf.name}"?`)) return;
    pushDispUndo();
    state.dispDraft.shelves = state.dispDraft.shelves.filter(s => s.id !== shelf.id);
    state.dispDraft.items = state.dispDraft.items.filter(it => it.shelf_id !== shelf.id);
    if (state.selectedShelfId === shelf.id) state.selectedShelfId = null;
    closeModal();
    renderAll();
  };
  document.getElementById('f-shelf').onsubmit = (e) => {
    e.preventDefault();
    const nm = new FormData(e.target).get('name').trim();
    if (!nm) return;
    pushDispUndo();
    if (isEdit) {
      const target = state.dispDraft.shelves.find(s => s.id === shelf.id);
      if (target) target.name = nm;
    } else {
      const nid = -Date.now();
      state.dispDraft.shelves.push({ id: nid, unit_id: unit.id, name: nm, sort_order: state.dispDraft.shelves.length });
      state.selectedShelfId = nid;
    }
    closeModal();
    renderAll();
  };
}

function openSlotManagerModal(unit, pos) {
  const slotItems = state.dispDraft.items.filter(it => it.unit_id === unit.id && it.position === pos);
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop" id="md-bg">
    <div class="modal-box narrow">
      <button class="modal-close" id="md-x">×</button>
      <h3 style="margin-bottom:12px">${esc(unit.name)} · Casilla #${pos + 1}</h3>
      ${slotItems.length === 0 ? '<p style="color:var(--muted);margin-bottom:12px">Casilla vacía.</p>' : `
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px">
          ${slotItems.map(it => {
            const v = state.vinyls.find(x => x.id === it.vinyl_id);
            if (!v) return '';
            const cu = coverUrl(v.cover_image);
            return `<div style="display:flex;align-items:center;gap:10px;background:var(--card);padding:8px;border-radius:9px">
              ${cu ? `<img src="${cu}" style="width:44px;height:44px;border-radius:6px;object-fit:cover" />` : ''}
              <div style="flex:1;min-width:0">
                <div style="font-weight:700;font-size:13px">${esc(v.title)}</div>
                <div style="font-size:11.5px;color:var(--muted)">${esc(v.artist)} · ${esc(v.format || '12" LP')}</div>
              </div>
              <button class="btn btn-xs" data-sm-det="${v.id}">Ficha</button>
              <button class="btn btn-xs btn-amber edit-only" data-sm-mv="${v.id}">Mover</button>
              <button class="btn btn-xs btn-danger edit-only" data-sm-rm="${v.id}">Quitar</button>
            </div>`;
          }).join('')}
        </div>
      `}
      <button id="sm-add" class="btn btn-primary btn-full edit-only">+ Añadir Vinilo a esta Casilla</button>
    </div>
  </div>`;
  document.getElementById('md-x').onclick = closeModal;
  const bAdd = document.getElementById('sm-add');
  if (bAdd) bAdd.onclick = () => openAssignVinylModal(unit.id, 0, pos);
  root.querySelectorAll('[data-sm-det]').forEach(b => b.onclick = () => openVinylDetailModal(Number(b.dataset.smDet)));
  root.querySelectorAll('[data-sm-mv]').forEach(b => b.onclick = () => { state.dispMovingVinylId = Number(b.dataset.smMv); closeModal(); renderAll(); });
  root.querySelectorAll('[data-sm-rm]').forEach(b => b.onclick = () => {
    pushDispUndo();
    state.dispDraft.items = state.dispDraft.items.filter(it => !(it.unit_id === unit.id && it.position === pos && it.vinyl_id === Number(b.dataset.smRm)));
    openSlotManagerModal(unit, pos);
  });
}

function openAssignVinylModal(unitId, shelfId, pos) {
  let q = '';
  const render = () => {
    const list = state.vinyls.filter(v => v.status !== 4 && (!q || (v.title || '').toLowerCase().includes(q) || (v.artist || '').toLowerCase().includes(q)));
    const root = document.getElementById('modal-root');
    root.innerHTML = `<div class="modal-backdrop" id="md-bg">
      <div class="modal-box narrow">
        <button class="modal-close" id="md-x">×</button>
        <h3 style="margin-bottom:10px">Seleccionar Vinilo</h3>
        <div class="field"><input id="as-q" type="search" placeholder="Filtrar por título o artista..." value="${esc(q)}" /></div>
        <div style="max-height:360px;overflow-y:auto;display:flex;flex-direction:column;gap:6px">
          ${list.map(v => {
            const loc = getVinylLocation(v.id);
            return `<button class="btn btn-full" data-pick="${v.id}" style="justify-content:space-between;text-align:left">
              <span><strong>${esc(v.title)}</strong> <small style="color:var(--muted)">· ${esc(v.artist)}</small></span>
              <small style="color:var(--amber)">${loc ? esc(loc.label) : ''}</small>
            </button>`;
          }).join('')}
        </div>
      </div>
    </div>`;
    document.getElementById('md-x').onclick = closeModal;
    const inp = document.getElementById('as-q');
    inp.focus();
    inp.setSelectionRange(inp.value.length, inp.value.length);
    inp.oninput = (e) => { q = e.target.value.toLowerCase(); render(); };
    root.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
      moveVinylToTarget(Number(b.dataset.pick), unitId, shelfId, pos);
      closeModal();
      renderAll();
    });
  };
  render();
}

/* ==================== 4. AUDICIONES ==================== */
function renderTracking(root) {
  destroyCharts();
  const rangedAll = filterByDate(state.plays, p => p.played_at);
  const fPlays = state.trackVinylId > 0
    ? rangedAll.filter(p => p.vinyl_id === state.trackVinylId)
    : rangedAll;
  const totalMins = fPlays.reduce((s, p) => s + (state.vinyls.find(v => v.id === p.vinyl_id)?.duration_minutes || 40), 0);

  // Build dropdown vinyl list sorted by play count desc (matching desktop)
  const playCntMap = {};
  state.plays.forEach(p => { playCntMap[p.vinyl_id] = (playCntMap[p.vinyl_id] || 0) + 1; });
  const vinylOpts = state.vinyls
    .filter(v => v.status !== 4 && ((playCntMap[v.id] || 0) > 0 || v.id === state.trackVinylId))
    .sort((a, b) => (playCntMap[b.id] || 0) - (playCntMap[a.id] || 0) || (a.title || '').localeCompare(b.title || ''));

  const ttNameById = (id) => {
    const t = state.turntables.find(x => x.id === id);
    return t ? (t.model || t.brand || '') : '';
  };

  const sortedChron = [...fPlays].sort((a, b) => (b.played_at || '').localeCompare(a.played_at || ''));

  root.innerHTML = `
    <div style="margin-bottom:14px">
      <h2 style="font-size:21px;font-weight:800;margin-bottom:10px">Audiciones y Evolución de Escucha</h2>
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
        <select id="tr-vid" style="min-width:290px;max-width:440px;background:var(--panel);border:1px solid var(--border);border-radius:8px;padding:8px 12px;color:var(--text);font-size:13px">
          <option value="0" ${state.trackVinylId === 0 ? 'selected' : ''}>Toda la colección (Vista global)</option>
          ${vinylOpts.map(v => {
            const c = playCntMap[v.id] || 0;
            return `<option value="${v.id}" ${state.trackVinylId === v.id ? 'selected' : ''}>${esc(v.title)} — ${esc(v.artist)} (${c} ${c === 1 ? 'escucha' : 'escuchas'})</option>`;
          }).join('')}
        </select>
        <button id="tr-add" class="btn btn-sm btn-primary edit-only" style="min-width:155px;justify-content:center">Registrar escucha</button>
      </div>
    </div>

    <div class="track-split">
      <div class="panel-card" style="margin-bottom:0;display:flex;flex-direction:column">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:14px">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
            <button id="tr-cum" class="btn btn-sm ${state.trackTab === 'cum' ? 'btn-primary' : ''}">Curva Acumulada</button>
            <button id="tr-mon" class="btn btn-sm ${state.trackTab === 'mon' ? 'btn-primary' : ''}">Actividad Mensual</button>
            <span style="width:6px"></span>
            <button id="tr-rep" class="btn btn-sm ${!state.playTimeMode ? 'btn-primary' : ''}">Repros</button>
            <button id="tr-tim" class="btn btn-sm ${state.playTimeMode ? 'btn-primary' : ''}">Tiempo</button>
            <button id="tr-flt" class="btn btn-sm ${state.dateFilter.mode !== 'all' ? 'btn-primary' : ''}">${dfLabel()}</button>
          </div>
          <span style="font-size:12px;color:var(--muted)">${state.playTimeMode ? `${fmtDur(totalMins)} (${fPlays.length} escuchas)` : `${fPlays.length} ${fPlays.length === 1 ? 'escucha' : 'escuchas'} en el rango`}</span>
        </div>
        <div class="chart-box" style="flex:1;min-height:520px;background:transparent;border:none;padding:4px">
          ${fPlays.length
            ? '<canvas id="chart-track"></canvas>'
            : '<div style="height:100%;display:grid;place-items:center;color:var(--muted)">Sin reproducciones en este rango.</div>'}
        </div>
      </div>

      <div class="panel-card" style="margin-bottom:0;display:flex;flex-direction:column">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
          <h3 style="font-size:14.5px">Registro Cronológico (${fPlays.length})</h3>
          ${state.trackVinylId > 0 ? `<button id="tr-clear-v" class="btn btn-xs">Ver todos</button>` : ''}
        </div>
        <div class="track-log-list">
          ${sortedChron.length ? sortedChron.map(p => {
            const v = state.vinyls.find(x => x.id === p.vinyl_id);
            const cu = v ? coverUrl(v.cover_image) : '';
            const dt = (p.played_at || '').slice(0, 16);
            const tt = ttNameById(p.turntable_id);
            const isSel = state.trackVinylId > 0 && state.trackVinylId === p.vinyl_id;
            return `<div class="track-log-card ${isSel ? 'selected' : ''}" data-pick-vid="${p.vinyl_id}">
              ${cu ? `<img src="${cu}" style="width:40px;height:40px;border-radius:6px;object-fit:cover;flex:none;background:var(--panel)" />` : `<div style="width:40px;height:40px;border-radius:6px;background:var(--panel);flex:none"></div>`}
              <div style="flex:1;min-width:0">
                <div class="track-log-title">${esc(v?.title || 'Vinilo')}</div>
                <div class="track-log-sub">${esc(dt)}${tt ? ` · ${esc(tt)}` : ''}${v?.artist ? ` · ${esc(v.artist)}` : ''}</div>
              </div>
              <button class="btn btn-xs btn-danger edit-only" data-del-play="${p.id}" title="Eliminar reproducción" style="padding:2px 6px;flex:none">×</button>
            </div>`;
          }).join('') : '<div style="color:var(--muted);text-align:center;padding:30px 0">Sin registros en este rango</div>'}
        </div>
      </div>
    </div>
  `;

  const bAdd = document.getElementById('tr-add');
  if (bAdd) bAdd.onclick = openManualPlayModal;
  document.getElementById('tr-rep').onclick = () => { state.playTimeMode = false; renderTracking(root); };
  document.getElementById('tr-tim').onclick = () => { state.playTimeMode = true; renderTracking(root); };
  document.getElementById('tr-cum').onclick = () => { state.trackTab = 'cum'; renderTracking(root); };
  document.getElementById('tr-mon').onclick = () => { state.trackTab = 'mon'; renderTracking(root); };
  document.getElementById('tr-flt').onclick = () => openDateFilterModal(() => renderTracking(root));
  document.getElementById('tr-vid').onchange = (e) => { state.trackVinylId = Number(e.target.value); renderTracking(root); };
  const bClr = document.getElementById('tr-clear-v');
  if (bClr) bClr.onclick = () => { state.trackVinylId = 0; renderTracking(root); };

  root.querySelectorAll('[data-del-play]').forEach(b => b.onclick = async (e) => {
    e.stopPropagation();
    if (!confirm('¿Eliminar esta reproducción?')) return;
    const pid = Number(b.dataset.delPlay);
    const { error } = await sb.from('plays').delete().eq('id', pid);
    if (error) { showToast('Error al eliminar: ' + error.message); return; }
    state.allPlays = (state.allPlays || []).filter(p => p.id !== pid);
    state.playDevices = (state.playDevices || []).filter(pd => pd.play_id !== pid);
    applyHiddenVisibility();
    applySyncedSettingsAndDerived();
    checkNowPlayingFromHistory();
    bumpSyncRev();
    renderAll();
    showToast('Reproducción eliminada');
  });
  root.querySelectorAll('[data-pick-vid]').forEach(el => el.onclick = () => {
    const vid = Number(el.dataset.pickVid);
    state.trackVinylId = (state.trackVinylId === vid) ? 0 : vid;
    renderTracking(root);
  });

  // Asegurar que las portadas de las audiciones visibles estén hidratadas (evita cuadros vacíos)
  const missingTrackCovs = [];
  sortedChron.forEach(p => {
    const v = state.vinyls.find(x => x.id === p.vinyl_id);
    if (v?.cover_image && !v.cover_image.startsWith('http') && !v.cover_image.startsWith('blob:') && !state.signedUrls[v.cover_image]) {
      missingTrackCovs.push(v.cover_image);
    }
  });
  if (missingTrackCovs.length > 0 && !root.dataset.trackCovLoading) {
    root.dataset.trackCovLoading = '1';
    hydrateCoverUrls(missingTrackCovs).then((changed) => {
      delete root.dataset.trackCovLoading;
      if (changed && state.page === 'tracking') renderTracking(root);
    }).catch(() => { delete root.dataset.trackCovLoading; });
  }

  const ctx = document.getElementById('chart-track');
  if (ctx && fPlays.length) {
    if (state.trackTab === 'cum') {
      buildPlayEvolutionChart(ctx, fPlays, state.playTimeMode, '#22d3ee');
    } else {
      const monthMap = new Map();
      [...fPlays]
        .sort((a, b) => (a.played_at || '').localeCompare(b.played_at || ''))
        .forEach(p => {
          const ym = (p.played_at || '').slice(0, 7);
          if (!ym) return;
          const val = state.playTimeMode ? (state.vinyls.find(v => v.id === p.vinyl_id)?.duration_minutes || 40) : 1;
          monthMap.set(ym, (monthMap.get(ym) || 0) + val);
        });
      const labels = Array.from(monthMap.keys()).map(ym => {
        const [yy, mm] = ym.split('-');
        return `${MONTHS_SH[Number(mm) - 1] || mm} ${yy}`;
      });
      const vals = Array.from(monthMap.values());
      const valueLabelsPlugin = {
        id: 'barTopLabels',
        afterDatasetsDraw(chart) {
          const { ctx: c } = chart;
          c.save();
          c.fillStyle = '#cbd5e1';
          c.font = 'bold 12px system-ui, sans-serif';
          c.textAlign = 'center';
          chart.getDatasetMeta(0).data.forEach((bar, i) => {
            c.fillText(String(vals[i]), bar.x, bar.y - 8);
          });
          c.restore();
        }
      };
      state.charts.push(new Chart(ctx, {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            label: state.playTimeMode ? 'Minutos' : 'Reproducciones',
            data: vals,
            backgroundColor: '#06b6d4',
            borderRadius: 6,
            maxBarThickness: 56
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 24 } },
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { display: false } },
            y: { beginAtZero: true, grid: { color: 'rgba(148,163,184,0.12)' } }
          }
        },
        plugins: [valueLabelsPlugin]
      }));
    }
  }
}

function openManualPlayModal() {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop" id="md-bg">
    <div class="modal-box narrow">
      <button class="modal-close" id="md-x">×</button>
      <h3 style="margin-bottom:14px">Registrar Escucha</h3>
      <form id="f-play">
        <div class="field"><label>Vinilo *</label>
          <select name="vid" required>
            ${state.vinyls.filter(v => v.status !== 4).map(v => `<option value="${v.id}">${esc(v.title)} — ${esc(v.artist)}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Fecha y hora</label><input name="dt" type="datetime-local" value="${new Date().toISOString().slice(0, 16)}" /></div>
        <div class="field"><label>Tocadiscos</label>
          <select name="tt">
            <option value="0">Principal / Ninguno</option>
            ${state.turntables.filter(t => t.device_type === 0).map(t => `<option value="${t.id}" ${t.is_primary ? 'selected' : ''}>${esc(t.brand)} ${esc(t.model)}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Notas</label><input name="notes" placeholder="Opcional" /></div>
        <button class="btn btn-green btn-full" type="submit">Guardar Escucha</button>
      </form>
    </div>
  </div>`;
  document.getElementById('md-x').onclick = closeModal;
  document.getElementById('f-play').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const dt = (fd.get('dt') || '').replace('T', ' ') + ':00';
    closeModal();
    await registerPlay(Number(fd.get('vid')), dt, Number(fd.get('tt') || 0), fd.get('notes').trim());
  };
}

/* ==================== 5. ESTADÍSTICAS ==================== */
function renderStats(root) {
  destroyCharts();
  if (!state.statsArtistMode) state.statsArtistMode = 'discos';

  const coll = state.vinyls.filter(v => (state.statsStatusMask & (1 << v.status)) !== 0);
  const activeVinyls = coll.filter(v => v.status === 0);
  const valuedVinyls = coll.filter(v => v.status === 0 || v.status === 1);
  const wishFiltered = coll.filter(v => v.status === 4);
  const invVinyls = coll.reduce((s, v) => s + Number(v.purchase_price || 0), 0);
  const valVinyls = valuedVinyls.reduce((s, v) => s + Number(v.current_price || v.purchase_price || 0), 0);
  const wishBudget = wishFiltered.reduce((s, v) => s + Number(v.current_price || v.desired_price || v.purchase_price || 0), 0);

  const activeGear = state.turntables.filter(t => t.status === 0);
  const soldGear = state.turntables.filter(t => t.status !== 0);
  const invActiveGear = activeGear.reduce((s, t) => s + Number(t.purchase_price || 0), 0);
  const invAllGear = state.turntables.reduce((s, t) => s + Number(t.purchase_price || 0), 0);
  const invTT = state.turntables.filter(t => t.device_type === 0).reduce((s, t) => s + Number(t.purchase_price || 0), 0);
  const invOther = invAllGear - invTT;
  const salesGear = soldGear.reduce((s, t) => s + Number(t.sale_price || 0), 0);

  const invCurSty = state.turntables.filter(t => t.device_type === 0).reduce((s, t) => s + Number(t.stylus_cost || 0), 0);
  const invHistSty = state.stylusHistory.reduce((s, r) => s + Number(r.cost || 0), 0);
  const invSty = invCurSty + invHistSty;

  const incGear = state.statsScope === 'all';
  const kpiVal = incGear ? (valVinyls + invActiveGear) : valVinyls;
  const kpiInv = incGear ? (invVinyls + invAllGear + invSty) : invVinyls;
  const netProfit = kpiVal - kpiInv;
  const roiPct = kpiInv > 0 ? (netProfit / kpiInv) * 100 : 0;

  const totalMins = state.plays.reduce((s, p) => s + (state.vinyls.find(v => v.id === p.vinyl_id)?.duration_minutes || 40), 0);
  const totalHrs = totalMins / 60;
  const artistsActiveSet = new Set(activeVinyls.map(v => (v.artist || '').trim().toLowerCase()).filter(Boolean));

  const stCounts = [0, 1, 2, 3, 4].map(st => state.vinyls.filter(v => v.status === st).length);
  const allStatsMask = 0b11111;
  const isAllStats = (state.statsStatusMask & allStatsMask) === allStatsMask;

  // Header
  const headerHtml = `
    <div class="page-hdr" style="margin-bottom:10px">
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:14px">
        <h2>Analíticas y Balance Financiero</h2>
        <div style="display:flex;gap:6px">
          <button id="st-t1" class="btn btn-sm ${state.statsTab === 'summary' ? 'btn-primary' : ''}">Resumen</button>
          <button id="st-t2" class="btn btn-sm ${state.statsTab === 'equip' ? 'btn-primary' : ''}">Equipo y Agujas</button>
        </div>
      </div>
      <div style="display:flex;gap:6px">
        <button id="st-s1" class="btn btn-sm ${!incGear ? 'btn-primary' : ''}">Solo Vinilos</button>
        <button id="st-s2" class="btn btn-sm ${incGear ? 'btn-primary' : ''}">Vinilos + Equipo</button>
      </div>
    </div>
  `;

  let bodyHtml = '';

  if (state.statsTab === 'summary') {
    // Status pills (matching desktop order & colors)
    const statusPillsHtml = `
      <div class="pills" style="margin-bottom:12px">
        <button class="pill ${isAllStats ? 'active' : ''}" id="st-all">Todos (${state.vinyls.length})</button>
        ${[
          [0, 'En colección', 'pill-green'],
          [1, 'Pendientes', 'pill-amber'],
          [2, 'Vendidos', 'pill-blue'],
          [4, 'Wishlist', ''],
          [3, 'Cancelados', 'pill-red']
        ].map(([st, lbl, cls]) => `
          <button class="pill ${cls} ${(state.statsStatusMask & (1 << st)) ? 'active' : ''}" data-sbit="${st}">${lbl} (${stCounts[st]})</button>
        `).join('')}
      </div>
    `;

    // 5 KPI cards
    const kpiHtml = `
      <div class="stat-kpi-grid">
        <div class="stat-kpi" style="--kpi-accent:#06b6d4">
          <div class="stat-kpi-lbl">${incGear ? 'VALOR TOTAL ACTIVO' : 'VALOR EN COLECCIÓN'}</div>
          <div class="stat-kpi-val" style="color:#22d3ee">${fmtMoney(kpiVal)}</div>
          <div class="stat-kpi-sub">${incGear
            ? `${activeVinyls.length} vinilos + equipo activo (${Math.round(invActiveGear)}€)`
            : `${activeVinyls.length} vinilos activos · ${artistsActiveSet.size} artistas`}</div>
        </div>
        <div class="stat-kpi" style="--kpi-accent:#e2e8f0">
          <div class="stat-kpi-lbl">INVERSIÓN HISTÓRICA</div>
          <div class="stat-kpi-val">${fmtMoney(kpiInv)}</div>
          <div class="stat-kpi-sub">${incGear
            ? `Vinilos: ${Math.round(invVinyls)}€ · Equipo: ${Math.round(invAllGear)}€ · Agujas: ${Math.round(invSty)}€`
            : `${coll.length} discos filtrados (${state.vinyls.length} total)`}</div>
        </div>
        <div class="stat-kpi" style="--kpi-accent:${netProfit >= 0 ? '#22c55e' : '#ef4444'}">
          <div class="stat-kpi-lbl">RENTABILIDAD NETA</div>
          <div class="stat-kpi-val" style="color:${netProfit >= 0 ? '#22c55e' : '#ef4444'}">${netProfit >= 0 ? '+' : ''}${fmtMoney(netProfit)} (${netProfit >= 0 ? '+' : ''}${roiPct.toFixed(1)}%)</div>
          <div class="stat-kpi-sub">Plusvalía latente sobre coste</div>
        </div>
        <div class="stat-kpi" style="--kpi-accent:#a855f7">
          <div class="stat-kpi-lbl">PRESUPUESTO WISHLIST</div>
          <div class="stat-kpi-val" style="color:#c084fc">${fmtMoney(wishBudget)}</div>
          <div class="stat-kpi-sub">${wishFiltered.length} deseados (${wishFiltered.length ? (wishBudget / wishFiltered.length).toFixed(1) : '0.0'} € promedio)</div>
        </div>
        <div class="stat-kpi" style="--kpi-accent:#f59e0b">
          <div class="stat-kpi-lbl">TIEMPO DE AUDICIÓN</div>
          <div class="stat-kpi-val" style="color:#f59e0b">${fmtDur(totalMins)}</div>
          <div class="stat-kpi-sub">${state.plays.length} reproducciones acumuladas</div>
        </div>
      </div>
    `;

    // Col 1: Top Artistas + Etiquetas Predominantes
    const artStatsMap = new Map();
    coll.forEach(v => {
      const a = (v.artist || '').trim();
      if (!a) return;
      const k = a.toLowerCase();
      if (!artStatsMap.has(k)) artStatsMap.set(k, { name: a, discs: 0, plays: 0, mins: 0 });
      const o = artStatsMap.get(k);
      o.discs += 1;
      o.plays += (v.play_count || 0);
      o.mins += (v.play_count || 0) * (v.duration_minutes || 40);
    });
    const artList = Array.from(artStatsMap.values()).sort((a, b) => {
      if (state.statsArtistMode === 'plays') return b.plays - a.plays || b.discs - a.discs;
      if (state.statsArtistMode === 'tiempo') return b.mins - a.mins || b.plays - a.plays;
      return b.discs - a.discs || b.plays - a.plays;
    });
    const topArt = artList.slice(0, 6);
    const maxArtVal = Math.max(1, ...topArt.map(a => state.statsArtistMode === 'plays' ? a.plays : state.statsArtistMode === 'tiempo' ? a.mins : a.discs));

    // Tags predominance (categorical + custom)
    const collIds = new Set(coll.map(v => v.id));
    const tagCounts = new Map();
    const addTagCnt = (name) => { if (name) tagCounts.set(name, (tagCounts.get(name) || 0) + 1); };
    state.vinylTagLinks.forEach(l => {
      if (!collIds.has(l.vinyl_id)) return;
      const tv = state.tagValues.find(x => x.id === l.value_id);
      if (tv) addTagCnt(tv.value);
    });
    state.vinylCustomTags.forEach(l => {
      if (!collIds.has(l.vinyl_id) || !l.tag_value) return;
      const ct = state.customTags.find(x => x.id === l.tag_id);
      if (ct) addTagCnt(ct.name);
    });
    const topTags = Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const maxTagCnt = Math.max(1, ...topTags.map(t => t[1]));

    const col1Html = `
      <div class="panel-card" style="margin:0;display:flex;flex-direction:column;gap:14px">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:12px">
            <div>
              <h3 style="font-size:15px">Top Artistas</h3>
              <div style="font-size:11px;color:var(--muted)">${state.statsArtistMode === 'plays' ? 'Por reproducciones acumuladas' : state.statsArtistMode === 'tiempo' ? 'Por tiempo de escucha' : 'Por número de vinilos en catálogo'}</div>
            </div>
            <div style="display:flex;gap:4px">
              <button class="btn btn-xs ${state.statsArtistMode === 'discos' ? 'btn-primary' : ''}" data-st-am="discos">Discos</button>
              <button class="btn btn-xs ${state.statsArtistMode === 'plays' ? 'btn-primary' : ''}" data-st-am="plays">Plays</button>
              <button class="btn btn-xs ${state.statsArtistMode === 'tiempo' ? 'btn-primary' : ''}" data-st-am="tiempo">Tiempo</button>
            </div>
          </div>
          ${topArt.length ? topArt.map(a => {
            const val = state.statsArtistMode === 'plays' ? a.plays : state.statsArtistMode === 'tiempo' ? a.mins : a.discs;
            const pct = Math.round((val / maxArtVal) * 100);
            const rightTxt = state.statsArtistMode === 'tiempo'
              ? `${fmtDur(a.mins)} · ${a.plays} plays`
              : `${a.discs} ${a.discs === 1 ? 'disco' : 'discos'} · ${a.plays} plays`;
            return `<div class="stat-bar-item" data-jump-art="${esc(a.name)}" style="cursor:pointer">
              <div class="stat-bar-top">
                <strong style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(a.name)}</strong>
                <span style="font-size:11.5px;color:var(--muted);white-space:nowrap">${rightTxt}</span>
              </div>
              <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${pct}%;background:#06b6d4"></div></div>
            </div>`;
          }).join('') : '<div style="color:var(--muted);font-size:12.5px">Sin artistas en el filtro actual.</div>'}
          <button id="st-all-art" class="btn btn-sm btn-full" style="justify-content:center;color:var(--accent);margin-top:8px">Ver todos los artistas (${artList.length})</button>
        </div>

        <div style="border-top:1px solid var(--border);padding-top:14px">
          <h3 style="font-size:14.5px;margin-bottom:10px">Etiquetas Predominantes</h3>
          ${topTags.length ? topTags.map(([nm, cnt]) => `
            <div class="stat-bar-item">
              <div class="stat-bar-top">
                <span>${esc(nm)}</span>
                <span style="font-size:11.5px;color:var(--muted)">${cnt} ${cnt === 1 ? 'disco' : 'discos'}</span>
              </div>
              <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${Math.round((cnt / maxTagCnt) * 100)}%;background:#a855f7"></div></div>
            </div>
          `).join('') : '<div style="color:var(--muted);font-size:12px">Sin etiquetas asignadas.</div>'}
        </div>
      </div>
    `;

    // Col 2: Cronología y Formatos
    const decLabels = ['<60s', '60s', '70s', '80s', '90s', '00s', '10s', '20s'];
    const decCounts = Array(8).fill(0);
    coll.forEach(v => {
      const y = Number(v.year || 0);
      if (y <= 0) return;
      if (y < 1960) decCounts[0]++;
      else if (y < 1970) decCounts[1]++;
      else if (y < 1980) decCounts[2]++;
      else if (y < 1990) decCounts[3]++;
      else if (y < 2000) decCounts[4]++;
      else if (y < 2010) decCounts[5]++;
      else if (y < 2020) decCounts[6]++;
      else decCounts[7]++;
    });
    const maxDec = Math.max(1, ...decCounts);

    // Investment by purchase year
    const yearInvMap = new Map();
    coll.forEach(v => {
      const y = (v.purchase_date || '').slice(0, 4) || String(new Date().getFullYear());
      if (!yearInvMap.has(y)) yearInvMap.set(y, { count: 0, total: 0 });
      const o = yearInvMap.get(y);
      o.count += 1;
      o.total += Number(v.purchase_price || 0);
    });
    const yearInvArr = Array.from(yearInvMap.entries()).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 5);
    const maxYearInv = Math.max(1, ...yearInvArr.map(x => x[1].total));

    // Physical formats (4 fixed rows matching desktop)
    const fmtBuckets = [
      { label: '12" LP', count: 0 },
      { label: '7" Single', count: 0 },
      { label: '10" EP', count: 0 },
      { label: 'Box Set / Otro', count: 0 }
    ];
    coll.forEach(v => {
      const f = (v.format || '12" LP').toLowerCase();
      if (f.includes('12')) fmtBuckets[0].count++;
      else if (f.includes('7')) fmtBuckets[1].count++;
      else if (f.includes('10')) fmtBuckets[2].count++;
      else fmtBuckets[3].count++;
    });
    const totalFmt = Math.max(1, coll.length);

    const col2Html = `
      <div class="panel-card" style="margin:0;display:flex;flex-direction:column;gap:16px">
        <div>
          <h3 style="font-size:15px">Cronología y Formatos</h3>
          <div style="font-size:11px;color:var(--muted)">Distribución por década de edición, compras y formatos</div>
          <div class="stat-dec-grid">
            ${decLabels.map((lbl, i) => {
              const cnt = decCounts[i];
              const hPct = cnt > 0 ? Math.max(8, Math.round((cnt / maxDec) * 100)) : 0;
              return `<div class="stat-dec-col">
                <div class="stat-dec-num">${cnt > 0 ? cnt : ''}</div>
                <div class="stat-dec-track">${cnt > 0 ? `<div class="stat-dec-fill" style="height:${hPct}%"></div>` : ''}</div>
                <div class="stat-dec-lbl">${lbl}</div>
              </div>`;
            }).join('')}
          </div>
        </div>

        <div>
          <h4 style="font-size:13.5px;margin-bottom:10px">Inversión por Año de Compra</h4>
          ${yearInvArr.length ? yearInvArr.map(([yr, info]) => `
            <div class="stat-bar-item">
              <div class="stat-bar-top">
                <span>Año ${esc(yr)} <span style="color:var(--muted)">(${info.count} adquisiciones)</span></span>
                <strong style="color:#22c55e">${fmtMoney(info.total)}</strong>
              </div>
              <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${Math.round((info.total / maxYearInv) * 100)}%;background:#22c55e"></div></div>
            </div>
          `).join('') : '<div style="color:var(--muted);font-size:12px">Sin datos de compra.</div>'}
        </div>

        <div>
          <h4 style="font-size:13.5px;margin-bottom:10px">Formatos Físicos</h4>
          ${fmtBuckets.map(b => {
            const pct = Math.round((b.count / totalFmt) * 100);
            return `<div class="stat-bar-item">
              <div class="stat-bar-top">
                <span>${b.label}</span>
                <span style="font-size:11.5px;color:var(--muted)">${b.count} (${pct}%)</span>
              </div>
              <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${pct}%;background:#06b6d4"></div></div>
            </div>`;
          }).join('')}
        </div>
      </div>
    `;

    // Col 3: Por Escuchar
    const unplayed = state.vinyls.filter(v => v.status === 0 && (v.play_count || 0) === 0);
    const col3Html = `
      <div class="panel-card" style="margin:0;display:flex;flex-direction:column">
        <div style="margin-bottom:12px">
          <h3 style="font-size:15px;color:#f59e0b">Por Escuchar (${unplayed.length})</h3>
          <div style="font-size:11px;color:var(--muted)">Vinilos en colección esperando su estreno en el plato</div>
        </div>
        <div class="stat-unplayed-list">
          ${unplayed.length ? unplayed.map(v => {
            const cu = coverUrl(v.cover_image);
            return `<div class="stat-unplayed-row" data-st-vid="${v.id}">
              ${cu ? `<img src="${cu}" style="width:40px;height:40px;border-radius:6px;object-fit:cover;flex:none;background:var(--panel)" />` : `<div style="width:40px;height:40px;border-radius:6px;background:var(--panel);flex:none"></div>`}
              <div style="flex:1;min-width:0">
                <div style="font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(v.title)}</div>
                <div style="font-size:11px;color:var(--muted)">${esc(v.artist)}${v.year ? ` · ${v.year}` : ''}</div>
              </div>
              <button class="btn btn-xs btn-primary edit-only" data-st-play="${v.id}" style="min-width:52px;justify-content:center">Play</button>
            </div>`;
          }).join('') : '<div style="color:var(--muted);text-align:center;padding:30px 0">¡Has escuchado todos los vinilos de tu colección!</div>'}
        </div>
      </div>
    `;

    bodyHtml = `${statusPillsHtml}${kpiHtml}<div class="stat-3col">${col1Html}${col2Html}${col3Html}</div>`;
  } else {
    // ==================== TAB 2: EQUIPO Y AGUJAS ====================
    const ttList = state.turntables.filter(t => t.device_type === 0);
    const gearHoursTotal = state.turntables.reduce((s, t) => s + getDeviceHours(t), 0) || totalHrs;
    const costPerHrGear = gearHoursTotal > 0 ? ((invAllGear + invSty) / gearHoursTotal) : 0;

    const kpiEqHtml = `
      <div class="stat-kpi-grid">
        <div class="stat-kpi" style="--kpi-accent:#06b6d4">
          <div class="stat-kpi-lbl">INVERSIÓN EN EQUIPOS</div>
          <div class="stat-kpi-val" style="color:#22d3ee">${fmtMoney(invAllGear)}</div>
          <div class="stat-kpi-sub">Platos: ${Math.round(invTT)}€ · Otros: ${Math.round(invOther)}€</div>
        </div>
        <div class="stat-kpi" style="--kpi-accent:#f59e0b">
          <div class="stat-kpi-lbl">GASTO EN AGUJAS</div>
          <div class="stat-kpi-val" style="color:#f59e0b">${fmtMoney(invSty)}</div>
          <div class="stat-kpi-sub">${ttList.length} actuales + ${state.stylusHistory.length} recambios</div>
        </div>
        <div class="stat-kpi" style="--kpi-accent:#22c55e">
          <div class="stat-kpi-lbl">COSTE POR HORA EQUIPO</div>
          <div class="stat-kpi-val" style="color:#22c55e">${costPerHrGear.toFixed(2)} €/h</div>
          <div class="stat-kpi-sub">Sobre ${gearHoursTotal.toFixed(1)} h de uso total</div>
        </div>
        <div class="stat-kpi" style="--kpi-accent:#a855f7">
          <div class="stat-kpi-lbl">VENTAS DE EQUIPO</div>
          <div class="stat-kpi-val" style="color:#c084fc">${fmtMoney(salesGear)}</div>
          <div class="stat-kpi-sub">${soldGear.length} equipos vendidos/archivados</div>
        </div>
        <div class="stat-kpi" style="--kpi-accent:#e2e8f0">
          <div class="stat-kpi-lbl">INVERSIÓN GLOBAL TOTAL</div>
          <div class="stat-kpi-val">${fmtMoney(invVinyls + invAllGear + invSty)}</div>
          <div class="stat-kpi-sub">Vinilos: ${Math.round(invVinyls)}€ · Equipo+Agujas: ${Math.round(invAllGear + invSty)}€</div>
        </div>
      </div>
    `;

    // Col 1: Desglose por Categoría
    const sumCat = (kw) => state.turntables
      .filter(t => t.device_type !== 0 && ((t.device_category || t.device_custom_type || '').toLowerCase().includes(kw)))
      .reduce((s, t) => s + Number(t.purchase_price || 0), 0);
    const invAmp = sumCat('amplif');
    const invSpk = sumCat('altav');
    const invHead = sumCat('auric');
    const invMisc = Math.max(0, invOther - invAmp - invSpk - invHead);

    const cats = [
      { label: 'Vinilos (según filtro)', val: invVinyls, color: '#06b6d4' },
      { label: 'Tocadiscos', val: invTT, color: '#22c55e' },
      { label: 'Agujas y Recambios', val: invSty, color: '#f59e0b' },
      { label: 'Amplificadores', val: invAmp, color: '#a855f7' },
      { label: 'Altavoces', val: invSpk, color: '#3b82f6' },
      { label: 'Auriculares', val: invHead, color: '#ec4899' },
      { label: 'Otros Equipos', val: invMisc, color: '#94a3b8' }
    ];
    const maxCat = Math.max(1, ...cats.map(c => c.val));

    const eqCol1 = `
      <div class="panel-card" style="margin:0;min-height:460px">
        <h3 style="font-size:15px">Desglose por Categoría</h3>
        <div style="font-size:11px;color:var(--muted);margin-bottom:14px">Distribución del gasto entre vinilos, platos, agujas y audio</div>
        ${cats.map(c => `
          <div class="stat-bar-item">
            <div class="stat-bar-top">
              <span>${c.label}</span>
              <strong style="color:${c.val > 0 ? c.color : 'var(--muted)'}">${fmtMoney(c.val)}</strong>
            </div>
            <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${c.val > 0 ? Math.max(3, Math.round((c.val / maxCat) * 100)) : 0}%;background:${c.color}"></div></div>
          </div>
        `).join('')}
      </div>
    `;

    // Col 2: Rentabilidad de Uso por Equipo
    const maxDevHrs = Math.max(1, ...state.turntables.map(t => getDeviceHours(t)));
    const eqCol2 = `
      <div class="panel-card" style="margin:0;min-height:460px">
        <h3 style="font-size:15px">Rentabilidad de Uso por Equipo</h3>
        <div style="font-size:11px;color:var(--muted);margin-bottom:14px">Inversión, horas de escucha y coste por hora (€/h)</div>
        ${state.turntables.length ? state.turntables.map(t => {
          const hrs = getDeviceHours(t);
          const pr = Number(t.purchase_price || 0);
          const cph = hrs > 0 ? (pr / hrs) : 0;
          const pct = Math.max(hrs > 0 ? 6 : 0, Math.round((hrs / maxDevHrs) * 100));
          return `<div class="stat-bar-item" data-jump-dev="${t.id}" style="cursor:pointer">
            <div class="stat-bar-top">
              <strong>${esc(t.brand)} ${esc(t.model)}</strong>
              <span style="font-size:11.5px;color:#22d3ee">${Math.round(pr)}€ · ${hrs.toFixed(1)}h (${cph.toFixed(2)}€/h)</span>
            </div>
            <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${pct}%;background:#22c55e"></div></div>
          </div>`;
        }).join('') : '<div style="color:var(--muted);font-size:12.5px">Sin dispositivos registrados.</div>'}
      </div>
    `;

    // Col 3: Agujas y Cambios de Cápsula
    const styCards = [];
    ttList.forEach(t => {
      const hrs = getDeviceHours(t);
      const cost = Number(t.stylus_cost || 0);
      const cph = hrs > 0 ? (cost / hrs) : 0;
      styCards.push({
        active: true,
        name: t.stylus_name || 'Aguja actual',
        dev: `${t.brand} ${t.model}`,
        hrs,
        cost,
        cph,
        devId: t.id
      });
    });
    state.stylusHistory.forEach(h => {
      const t = state.turntables.find(x => x.id === h.turntable_id);
      const hrs = Number(h.hours_used || 0);
      const cost = Number(h.cost || 0);
      const cph = hrs > 0 ? (cost / hrs) : 0;
      styCards.push({
        active: false,
        name: h.stylus_name || 'Aguja retirada',
        dev: t ? `${t.brand} ${t.model}` : 'Tocadiscos',
        hrs,
        cost,
        cph,
        devId: t?.id || 0
      });
    });

    const eqCol3 = `
      <div class="panel-card" style="margin:0;min-height:460px">
        <h3 style="font-size:15px">Agujas y Cambios de Cápsula</h3>
        <div style="font-size:11px;color:var(--muted);margin-bottom:14px">Coste y rendimiento de agujas actuales y retiradas</div>
        <div style="display:flex;flex-direction:column;gap:8px">
          ${styCards.length ? styCards.map(s => `
            <div ${s.devId ? `data-jump-dev="${s.devId}"` : ''} style="padding:10px 12px;border-radius:9px;background:var(--card);border:1px solid ${s.active ? '#06b6d4' : 'var(--border)'};cursor:${s.devId ? 'pointer' : 'default'}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:3px">
                <strong style="font-size:13px">${esc(s.name)}</strong>
                <span style="font-size:12px;font-weight:700;color:#22d3ee">${fmtMoney(s.cost)}</span>
              </div>
              <div style="font-size:11px;color:var(--muted)">${esc(s.dev)} · ${s.hrs.toFixed(1)}h (${s.cph.toFixed(2)}€/h) · ${s.active ? 'En uso' : 'Retirada'}</div>
            </div>
          `).join('') : '<div style="color:var(--muted);font-size:12.5px">Sin agujas registradas.</div>'}
        </div>
      </div>
    `;

    bodyHtml = `${kpiEqHtml}<div class="stat-3col">${eqCol1}${eqCol2}${eqCol3}</div>`;
  }

  root.innerHTML = `${headerHtml}${bodyHtml}`;

  document.getElementById('st-t1').onclick = () => { state.statsTab = 'summary'; renderStats(root); };
  document.getElementById('st-t2').onclick = () => { state.statsTab = 'equip'; renderStats(root); };
  document.getElementById('st-s1').onclick = () => { state.statsScope = 'vinyls'; renderStats(root); };
  document.getElementById('st-s2').onclick = () => { state.statsScope = 'all'; renderStats(root); };
  const stAll = document.getElementById('st-all');
  if (stAll) stAll.onclick = () => { state.statsStatusMask = isAllStats ? ((1 << 0) | (1 << 1)) : allStatsMask; renderStats(root); };
  root.querySelectorAll('[data-sbit]').forEach(p => p.onclick = () => {
    state.statsStatusMask ^= (1 << Number(p.dataset.sbit));
    if ((state.statsStatusMask & 0x1F) === 0) state.statsStatusMask = 1;
    renderStats(root);
  });
  root.querySelectorAll('[data-st-am]').forEach(b => b.onclick = () => {
    state.statsArtistMode = b.dataset.stAm;
    renderStats(root);
  });
  const bAllArt = document.getElementById('st-all-art');
  if (bAllArt) bAllArt.onclick = () => { state.page = 'artists'; renderAll(); };
  root.querySelectorAll('[data-jump-art]').forEach(el => el.onclick = () => navigateToArtist(el.dataset.jumpArt));
  root.querySelectorAll('[data-jump-dev]').forEach(el => el.onclick = () => {
    state.selectedDeviceId = Number(el.dataset.jumpDev);
    state.page = 'devices';
    renderAll();
  });
  root.querySelectorAll('[data-st-vid]').forEach(el => el.onclick = () => openVinylDetailModal(Number(el.dataset.stVid)));
  root.querySelectorAll('[data-st-play]').forEach(b => b.onclick = (e) => { e.stopPropagation(); registerPlay(Number(b.dataset.stPlay)); });
}

/* ==================== 6. AJUSTES Y DATOS ==================== */
function renderSettings(root) {
  const isLight = document.body.classList.contains('light');
  if (state.settingsTab === 'tags' || state.settingsTab === 'csv') state.settingsTab = 'general';

  const tabs = [
    ['general', 'General y Datos'],
    ['defaults', 'Filtros por Defecto'],
    ['changelog', 'Changelog']
  ];
  if (state.isAdmin) tabs.push(['admin', `Admin (${state.accessRequests.filter(r => r.status === 'pending').length})`]);

  let content = '';
  if (state.settingsTab === 'general') {
    const curAcc = ACCENT_PRESETS.find(x => x.id === state.accentColor) || ACCENT_PRESETS[0];
    if (!state.selTagCatId && state.tagCategories.length) state.selTagCatId = state.tagCategories[0].id;
    const vals = state.tagValues.filter(v => v.category_id === state.selTagCatId);

    const leftCol = `
      <div class="cfg-col">
        <div class="panel-card" style="margin:0">
          <h3 style="font-size:15px">Apariencia y Tema Visual</h3>
          <div style="font-size:11.5px;color:var(--muted);margin:3px 0 12px">Personaliza la atmósfera lumínica y el color de acento de la interfaz.</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px">
            <button id="cfg-dark" class="btn btn-sm ${!isLight ? 'btn-primary' : ''}" style="justify-content:center">Modo Oscuro${!isLight ? ' (Activo)' : ''}</button>
            <button id="cfg-light" class="btn btn-sm ${isLight ? 'btn-primary' : ''}" style="justify-content:center">Modo Claro${isLight ? ' (Activo)' : ''}</button>
          </div>
          <div style="font-size:11.5px;color:var(--text-sec)">Color de acento: <strong>${esc(curAcc.name)}</strong></div>
          <div class="cfg-swatch-grid">
            ${ACCENT_PRESETS.map(p => `<button type="button" class="cfg-swatch ${p.id === curAcc.id ? 'active' : ''}" data-acc="${p.id}" style="background:${p.hex}" title="${esc(p.name)}"></button>`).join('')}
          </div>
        </div>

        <div class="panel-card" style="margin:0">
          <h3 style="font-size:15px">Taxonomía de Etiquetas</h3>
          <div style="font-size:11.5px;color:var(--muted);margin:3px 0 12px">Organiza categorías (Género, Origen, Sello) y sus valores.</div>
          <div class="cfg-tax-grid">
            <div>
              <div style="font-size:10.5px;font-weight:700;color:var(--muted);margin-bottom:6px">CATEGORÍAS</div>
              <div class="cfg-tax-box">
                ${state.tagCategories.map(c => `
                  <div class="cfg-tax-row ${c.id === state.selTagCatId ? 'active' : ''}" data-tcat="${c.id}">
                    <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.name)}</span>
                    <div class="edit-only" style="display:flex;gap:4px;flex:none">
                      <button class="btn btn-xs" data-ren-tcat="${c.id}" title="Renombrar">Ren</button>
                      <button class="btn btn-xs btn-danger" data-del-tcat="${c.id}" title="Eliminar">×</button>
                    </div>
                  </div>
                `).join('') || '<div style="color:var(--muted);font-size:12px;padding:8px">Sin categorías</div>'}
              </div>
              <button id="tg-add-cat" class="btn btn-sm btn-primary btn-full edit-only" style="margin-top:8px;justify-content:center">Nueva Categoría</button>
            </div>
            <div>
              <div style="font-size:10.5px;font-weight:700;color:var(--muted);margin-bottom:6px">VALORES ASOCIADOS</div>
              <div class="cfg-tax-box">
                ${vals.map(v => `
                  <div class="cfg-tax-row">
                    <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(v.value)}</span>
                    <div class="edit-only" style="display:flex;gap:4px;flex:none">
                      <button class="btn btn-xs" data-ren-tval="${v.id}" title="Renombrar">Ren</button>
                      <button class="btn btn-xs btn-danger" data-del-tval="${v.id}" title="Eliminar">×</button>
                    </div>
                  </div>
                `).join('') || '<div style="color:var(--muted);font-size:12px;padding:8px">Sin valores</div>'}
              </div>
              <button id="tg-add-val" class="btn btn-sm btn-full edit-only" style="margin-top:8px;justify-content:center;color:var(--accent)">Nuevo Valor</button>
            </div>
          </div>
        </div>

        <div class="panel-card" style="margin:0">
          <h3 style="font-size:15px">Etiquetas Personalizadas (Texto / Numéricas)</h3>
          <div style="font-size:11.5px;color:var(--muted);margin:3px 0 12px">Define campos dinámicos activables en cada vinilo (ej. Bonus track, BPM, Color...).</div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px">
            ${state.customTags.map(ct => `
              <div class="cfg-tax-row" style="cursor:default">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1">
                  <span class="cfg-ct-badge ${ct.tag_type === 1 ? 'num' : 'txt'}">${ct.tag_type === 1 ? 'Numérica' : 'Texto'}</span>
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(ct.name)}</span>
                </div>
                <div class="edit-only" style="display:flex;gap:4px;flex:none">
                  <button class="btn btn-xs" data-ren-ct="${ct.id}" title="Renombrar">Ren</button>
                  <button class="btn btn-xs btn-danger" data-del-ct="${ct.id}" title="Eliminar">×</button>
                </div>
              </div>
            `).join('') || '<div style="color:var(--muted);font-size:12px">Sin etiquetas personalizadas.</div>'}
          </div>
          <button id="tg-add-ct" class="btn btn-sm btn-primary btn-full edit-only" style="justify-content:center">Nueva Etiqueta Personalizada</button>
        </div>
      </div>
    `;

    const rightCol = `
      <div class="cfg-col">
        <div class="panel-card" style="margin:0;display:flex;flex-direction:column;gap:14px">
          <div>
            <h3 style="font-size:15px">Importación Oficial desde Discogs</h3>
            <div style="font-size:11.5px;color:var(--muted);margin:3px 0 8px">Importa directamente el archivo CSV exportado desde tu cuenta de Discogs.</div>
            <label class="btn btn-sm btn-primary btn-full edit-only" style="justify-content:center;cursor:pointer">
              Importar CSV de Discogs...
              <input id="csv-discogs-file" type="file" accept=".csv" style="display:none" />
            </label>
          </div>
          <div style="border-top:1px solid var(--border);padding-top:12px">
            <h3 style="font-size:15px">Intercambio de Catálogo CSV (Vinyl Vault)</h3>
            <div style="font-size:11.5px;color:var(--muted);margin:3px 0 8px">Importa, exporta toda tu colección a hoja de cálculo o genera una plantilla vacía.</div>
            <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:8px">
              <label class="btn btn-sm edit-only" style="justify-content:center;cursor:pointer">
                Importar CSV...
                <input id="csv-cat-imp" type="file" accept=".csv" style="display:none" />
              </label>
              <button id="csv-cat-exp" class="btn btn-sm" style="justify-content:center;color:var(--accent)">Exportar CSV...</button>
              <button id="csv-cat-tpl" class="btn btn-sm" style="justify-content:center">Plantilla CSV...</button>
            </div>
          </div>
          <div style="border-top:1px solid var(--border);padding-top:12px">
            <h3 style="font-size:15px">Copias de Seguridad Integrales (JSON)</h3>
            <div style="font-size:11.5px;color:var(--muted);margin:3px 0 8px">Empaqueta toda tu colección, escuchas, equipos, precios y expositores en un respaldo JSON.</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <button id="btn-export-json" class="btn btn-sm btn-primary" style="justify-content:center">Crear Backup JSON...</button>
              <label class="btn btn-sm edit-only" style="justify-content:center;cursor:pointer">
                Restaurar Backup JSON...
                <input id="btn-import-json" type="file" accept=".json" style="display:none" />
              </label>
            </div>
          </div>
        </div>

        <div class="panel-card" style="margin:0">
          <h3 style="font-size:15px">Actualización Rápida de Precios de Mercado</h3>
          <div style="font-size:11.5px;color:var(--muted);margin:3px 0 10px">Modifica cotizaciones mediante un CSV (#, Nombre, Artista, Valor actual, Precinto, Conservación, Prensaje / Matriz).</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
            <button id="csv-scope-all" class="btn btn-sm ${!state.csvPriceOnlyColl ? 'btn-primary' : ''}" style="justify-content:center">Todos los vinilos</button>
            <button id="csv-scope-coll" class="btn btn-sm ${state.csvPriceOnlyColl ? 'btn-primary' : ''}" style="justify-content:center">Solo Colección y Pendientes (sin Wishlist)</button>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <button id="csv-exp-prices" class="btn btn-sm btn-primary" style="justify-content:center">Descargar CSV de Precios</button>
            <label class="btn btn-sm edit-only" style="justify-content:center;cursor:pointer">
              Subir CSV de Precios...
              <input id="csv-imp-file" type="file" accept=".csv" style="display:none" />
            </label>
          </div>
        </div>

        <div class="panel-card" style="margin:0;display:flex;flex-direction:column;gap:14px">
          <div>
            <h3 style="font-size:15px">Trazado de Gráficas</h3>
            <div style="font-size:11.5px;color:var(--muted);margin:3px 0 8px">Elige si unir los puntos mediante curvas suaves o líneas rectas.</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <button id="cfg-sm-1" class="btn btn-sm ${state.smoothCharts ? 'btn-primary' : ''}" style="justify-content:center">Curvas Suaves</button>
              <button id="cfg-sm-0" class="btn btn-sm ${!state.smoothCharts ? 'btn-primary' : ''}" style="justify-content:center">Líneas Rectas</button>
            </div>
          </div>
          <div style="border-top:1px solid var(--border);padding-top:12px">
            <h3 style="font-size:15px">Vista de Reproducciones por Defecto</h3>
            <div style="font-size:11.5px;color:var(--muted);margin:3px 0 8px">Elige si las gráficas y recuentos muestran por defecto número de reproducciones o tiempo.</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <button id="cfg-pt-0" class="btn btn-sm ${!state.defaultPlayTimeMode ? 'btn-primary' : ''}" style="justify-content:center">Reproducciones</button>
              <button id="cfg-pt-1" class="btn btn-sm ${state.defaultPlayTimeMode ? 'btn-primary' : ''}" style="justify-content:center">Tiempo de Reproducción</button>
            </div>
          </div>
          <div style="border-top:1px solid var(--border);padding-top:12px">
            <h3 style="font-size:15px">Vista por Defecto (Colección y Wishlist)</h3>
            <div style="font-size:11.5px;color:var(--muted);margin:3px 0 8px">Elige si Colección y Wishlist se abren por defecto en Mosaico o en Tabla.</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <button id="cfg-lm-0" class="btn btn-sm ${!state.defaultListMode ? 'btn-primary' : ''}" style="justify-content:center">Mosaico</button>
              <button id="cfg-lm-1" class="btn btn-sm ${state.defaultListMode ? 'btn-primary' : ''}" style="justify-content:center">Tabla</button>
            </div>
          </div>
          <div style="border-top:1px solid var(--border);padding-top:12px">
            <h3 style="font-size:15px">Cambiar Contraseña</h3>
            <form id="form-chpass" style="display:flex;gap:8px;margin-top:8px">
              <input id="new-pass" type="password" minlength="6" required placeholder="Nueva contraseña (mín. 6 caracteres)" style="flex:1;background:var(--card);border:1px solid var(--border);border-radius:8px;padding:7px 10px;color:var(--text);font-size:12.5px" />
              <button class="btn btn-sm btn-primary" type="submit">Actualizar</button>
            </form>
            <div id="pass-msg" class="msg-box hidden"></div>
          </div>
        </div>

        <div class="panel-card" style="margin:0">
          <h3 style="font-size:15px;margin-bottom:6px">📱 Widget para iOS (Scriptable)</h3>
          <div style="font-size:12px;color:var(--muted);margin-bottom:10px">
            Descarga el archivo <code>.scriptable</code> en tu iPhone y tócalo para importarlo directamente en la app <strong>Scriptable</strong> con su icono y nombre. Luego pulsa ▶ para iniciar sesión y añade el widget en tu pantalla de inicio (<code>now</code>, <code>stats</code>, <code>gallery</code>, <code>top</code> o <code>daily</code> en <em>Parameter</em>).
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <a href="ios-widget/VinylVaultWidget.scriptable" download="Vinyl Vault.scriptable" class="btn btn-sm btn-primary" style="text-decoration:none">⬇️ Descargar .scriptable (Autoimportar)</a>
            <button id="btn-copy-widget-js" class="btn btn-sm" type="button">📋 Copiar código JS</button>
            <a href="https://apps.apple.com/app/scriptable/id1405459188" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-ghost" style="text-decoration:none">App Store: Scriptable</a>
          </div>
        </div>

        <div class="panel-card" style="margin:0">
          <h3 style="font-size:15px;margin-bottom:10px">Registro de Operaciones Recientes</h3>
          <div style="background:var(--card);border:1px solid var(--border);border-radius:9px;padding:12px;min-height:84px;max-height:150px;overflow-y:auto;font-size:12px;color:var(--muted)">
            ${state.sessionLogs.length
              ? state.sessionLogs.map(l => `<div style="margin-bottom:4px;color:var(--text-sec)">${esc(l)}</div>`).join('')
              : '<div style="text-align:center;padding:22px 0">Sin eventos recientes en esta sesión</div>'}
          </div>
        </div>
      </div>
    `;

    content = `<div class="cfg-2col">${leftCol}${rightCol}</div>`;
  } else if (state.settingsTab === 'defaults') {
    const defCollMask = Number(localStorage.getItem('vv_def_coll_mask') || ((1 << 0) | (1 << 1)));
    const defCollSort = localStorage.getItem('vv_def_coll_sort') || 'title';
    const defCollInv = localStorage.getItem('vv_def_coll_inv') === '1';
    const defBadge = localStorage.getItem('vv_card_badge') || 'none';
    const defWishMask = Number(localStorage.getItem('vv_def_wish_mask') || 0b1111);
    const defWishSort = localStorage.getItem('vv_def_wish_sort') || 'priority';
    const defWishInv = localStorage.getItem('vv_def_wish_inv') === '1';

    const badgeOpts = [
      ['none', 'Dato: Ninguno'], ['plays', 'Dato: Escuchas'], ['last_played', 'Dato: Última escucha'],
      ['duration', 'Dato: Duración'], ['year', 'Dato: Año'], ['format', 'Dato: Formato'],
      ['cond', 'Dato: Conservación'], ['price', 'Dato: Valor actual'], ['purchase_price', 'Dato: Precio compra'],
      ['roi', 'Dato: Plusvalía'], ['purchase_date', 'Dato: Fecha compra'], ['seller', 'Dato: Tienda'],
      ['sealed', 'Dato: Precinto'], ['location', 'Dato: Ubicación'], ['label', 'Dato: Sello']
    ];

    content = `
      <div class="cfg-2col">
        <div class="panel-card" style="margin:0;min-height:420px;display:flex;flex-direction:column;gap:14px">
          <div>
            <h3 style="font-size:15.5px">Colección: Vistas y Filtros por Defecto</h3>
            <div style="font-size:11.5px;color:var(--muted);margin-top:2px">Configuración inicial aplicada automáticamente al iniciar Vinyl Vault.</div>
          </div>
          <div>
            <div style="font-size:10.5px;font-weight:700;color:var(--muted);margin-bottom:4px">ESTADOS MOSTRADOS POR DEFECTO</div>
            <div style="font-size:11.5px;color:var(--muted);margin-bottom:8px">Selecciona qué vinilos se incluyen en el catálogo por defecto:</div>
            <div class="pills" style="margin:0">
              ${[[0,'En colección','pill-blue'],[1,'Pendiente','pill-amber'],[2,'Vendido',''],[3,'Cancelado','']].map(([bit, lbl, cls]) => `
                <button class="pill ${cls} ${(defCollMask & (1 << bit)) ? 'active' : ''}" data-def-cbit="${bit}">${lbl}</button>
              `).join('')}
            </div>
          </div>
          <div>
            <div style="font-size:10.5px;font-weight:700;color:var(--muted);margin-bottom:4px">CRITERIO DE ORDENACIÓN POR DEFECTO</div>
            <div style="font-size:11.5px;color:var(--muted);margin-bottom:6px">Criterio y sentido inicial para ordenar los vinilos de la colección:</div>
            <div style="display:flex;gap:8px">
              <select id="def-csort" style="flex:1;background:var(--card);border:1px solid var(--border);border-radius:8px;padding:8px 10px;color:var(--text);font-size:13px">
                ${[['title','Título'],['artist','Artista'],['year','Año'],['price','Precio actual'],['purchase_date','Fecha compra'],['plays','N.º Escuchas'],['duration','Duración']].map(([k, l]) => `<option value="${k}" ${defCollSort === k ? 'selected' : ''}>${l}</option>`).join('')}
              </select>
              <button id="def-cinv" class="btn btn-sm" style="min-width:38px;justify-content:center">${defCollInv ? '↑' : '↓'}</button>
            </div>
          </div>
          <div>
            <div style="font-size:10.5px;font-weight:700;color:var(--muted);margin-bottom:4px">DATO MOSTRADO EN PORTADA (SUPERIOR IZQUIERDA)</div>
            <div style="font-size:11.5px;color:var(--muted);margin-bottom:6px">Muestra el parámetro elegido en la esquina superior izquierda (por defecto Ninguno):</div>
            <select id="def-badge" style="width:100%;background:var(--card);border:1px solid var(--border);border-radius:8px;padding:8px 10px;color:var(--text);font-size:13px">
              ${badgeOpts.map(([k, l]) => `<option value="${k}" ${defBadge === k ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
          </div>
          <div style="background:var(--card);border:1px solid var(--border);border-radius:9px;padding:12px;margin-top:4px">
            <div style="font-size:12px;font-weight:700;color:var(--accent);margin-bottom:4px">Nota de inicio</div>
            <div style="font-size:11.5px;color:var(--muted);line-height:1.5">Estas preferencias se guardan de forma persistente y se aplicarán automáticamente en cada apertura de la app o al pulsar 'Aplicar a Vistas Ahora'.</div>
          </div>
        </div>

        <div class="panel-card" style="margin:0;min-height:420px;display:flex;flex-direction:column;gap:14px">
          <div>
            <h3 style="font-size:15.5px">Wishlist: Vistas y Filtros por Defecto</h3>
            <div style="font-size:11.5px;color:var(--muted);margin-top:2px">Configuración inicial aplicada automáticamente a la lista de deseos.</div>
          </div>
          <div>
            <div style="font-size:10.5px;font-weight:700;color:var(--muted);margin-bottom:4px">FILTRO MOSTRADO POR DEFECTO</div>
            <div style="font-size:11.5px;color:var(--muted);margin-bottom:8px">Selecciona qué filtros de Wishlist se activan por defecto:</div>
            <div class="pills" style="margin:0">
              ${(() => {
                const dm = defWishMask || 31;
                const dCust = (dm & 128) !== 0, dAll = !dCust;
                return `<button class="pill pill-cyan ${dAll ? 'active' : ''}" data-def-wall="31">Todos</button>
                  <span class="pill-sep"></span>
                  <button class="pill pill-blue ${dCust && (dm & 1) ? 'active' : ''}" data-def-wt="1">Reales</button>
                  <button class="pill pill-purple ${dCust && (dm & 2) ? 'active' : ''}" data-def-wt="2">Ficticios</button>
                  <span class="pill-sep"></span>
                  <button class="pill pill-green ${dCust && (dm & 4) ? 'active' : ''}" data-def-wa="4">Disponibles</button>
                  <button class="pill pill-amber ${dCust && (dm & 8) ? 'active' : ''}" data-def-wa="8">Fuera de España</button>
                  <button class="pill pill-red ${dCust && (dm & 16) ? 'active' : ''}" data-def-wa="16">No disponibles</button>
                  <span class="pill-sep"></span>
                  <button class="pill pill-green ${dCust && (dm & 32) ? 'active' : ''}" data-def-walt="32">Otra versión</button>
                  <button class="pill pill-purple ${dCust && (dm & 64) ? 'active' : ''}" data-def-walt="64">Otra versión + Bootleg</button>`;
              })()}
            </div>
          </div>
          <div>
            <div style="font-size:10.5px;font-weight:700;color:var(--muted);margin-bottom:4px">CRITERIO DE ORDENACIÓN POR DEFECTO</div>
            <div style="font-size:11.5px;color:var(--muted);margin-bottom:6px">Criterio y sentido inicial para la Wishlist (por defecto Prioridad):</div>
            <div style="display:flex;gap:8px">
              <select id="def-wsort" style="flex:1;background:var(--card);border:1px solid var(--border);border-radius:8px;padding:8px 10px;color:var(--text);font-size:13px">
                ${[['priority','Prioridad'],['price','Precio'],['title','Título'],['artist','Artista'],['year','Año']].map(([k, l]) => `<option value="${k}" ${defWishSort === k ? 'selected' : ''}>${l}</option>`).join('')}
              </select>
              <button id="def-winv" class="btn btn-sm" style="min-width:38px;justify-content:center">${defWishInv ? '↑' : '↓'}</button>
            </div>
          </div>
          <div>
            <div style="font-size:10.5px;font-weight:700;color:var(--muted);margin-bottom:8px">ACCIONES RÁPIDAS</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
              <button id="def-apply-now" class="btn btn-sm btn-primary" style="justify-content:center">Aplicar a Vistas Ahora</button>
              <button id="def-reset-fac" class="btn btn-sm" style="justify-content:center">Restablecer de Fábrica</button>
            </div>
          </div>
        </div>
      </div>
    `;
  } else if (state.settingsTab === 'changelog') {
    content = `
      <div class="panel-card" style="margin:0">
        <h3 style="font-size:16px">Historial de Versiones (Vinyl Vault ${APP_VERSION_WEB})</h3>
        <div style="font-size:12px;color:var(--muted);margin:3px 0 14px">Registro completo de novedades integrado en la aplicación.</div>
        ${APP_CHANGELOG_WEB.map((e, idx) => `
          <div class="cfg-cl-card ${idx === 0 ? 'latest' : ''}">
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
              <span class="cfg-cl-ver">${esc(e.v)}</span>
              <strong style="font-size:14px">${esc(e.t)}</strong>
            </div>
            <ul style="padding-left:18px;font-size:12.5px;color:var(--text-sec);line-height:1.65">
              ${e.items.map(it => `<li>${esc(it)}</li>`).join('')}
            </ul>
          </div>
        `).join('')}
      </div>
    `;
  } else if (state.settingsTab === 'admin' && state.isAdmin) {
    const fmtBytes = (b) => {
      const n = Number(b || 0);
      if (n < 1024) return `${n} B`;
      if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
      return `${(n / (1024 * 1024)).toFixed(2)} MB`;
    };
    const totStorage = state.adminUsers.reduce((s, u) => s + Number(u.storage_bytes || 0), 0);
    const totFiles = state.adminUsers.reduce((s, u) => s + Number(u.storage_files || 0), 0);
    const totAll = state.adminUsers.reduce((s, u) => s + Number(u.total_bytes || 0), 0);

    content = `
      <div class="panel-card">
        <div class="panel-card-hdr" style="flex-wrap:wrap;gap:8px">
          <h3>Usuarios y Almacenamiento (${state.adminUsers.length})</h3>
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            <button id="adm-opt-sel" class="btn btn-xs btn-green">Comprimir JPEG (Seleccionados)</button>
            <button id="adm-opt-all" class="btn btn-xs btn-primary">Comprimir JPEG (Todos)</button>
            <button id="adm-reload-u" class="btn btn-xs">${state.adminUsersLoading ? 'Cargando...' : '↻ Actualizar'}</button>
          </div>
        </div>
        <div id="adm-opt-status" class="msg-box hidden" style="margin-bottom:12px"></div>
        <div class="stat-kpi-grid" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr));margin-bottom:14px">
          <div class="stat-kpi" style="--kpi-accent:#06b6d4"><div class="stat-kpi-lbl">USUARIOS</div><div class="stat-kpi-val" style="color:#22d3ee">${state.adminUsers.length}</div></div>
          <div class="stat-kpi" style="--kpi-accent:#a855f7"><div class="stat-kpi-lbl">STORAGE (PORTADAS)</div><div class="stat-kpi-val" style="color:#c084fc">${fmtBytes(totStorage)}</div><div class="stat-kpi-sub">${totFiles} archivos</div></div>
          <div class="stat-kpi" style="--kpi-accent:#22c55e"><div class="stat-kpi-lbl">TOTAL ESTIMADO (DB+STORAGE)</div><div class="stat-kpi-val" style="color:#22c55e">${fmtBytes(totAll)}</div></div>
        </div>
        ${state.adminUsersLoading && !state.adminUsers.length ? '<p style="color:var(--muted);font-size:13px">Cargando usuarios y uso de almacenamiento...</p>' : `
          <div class="v-table-wrap"><table class="v-table">
            <thead><tr><th style="width:28px"><input type="checkbox" id="adm-chk-all" title="Seleccionar todos" /></th><th>Usuario</th><th>Vinilos / Escuchas</th><th>Storage</th><th>Total aprox.</th><th>Último acceso</th><th>Acciones</th></tr></thead>
            <tbody>${state.adminUsers.map(u => {
              const isSelf = state.user && u.id === state.user.id;
              const lastIn = u.last_sign_in_at ? u.last_sign_in_at.slice(0, 16).replace('T', ' ') : 'Nunca';
              return `<tr>
                <td><input type="checkbox" class="adm-u-chk" value="${esc(u.id)}" /></td>
                <td>
                  <strong>${esc(u.email)}</strong>
                  ${u.role === 'admin' ? '<span class="cfg-ct-badge txt" style="margin-left:6px">Admin</span>' : ''}
                  ${u.name ? `<div style="font-size:11px;color:var(--muted)">${esc(u.name)}</div>` : ''}
                </td>
                <td>${u.vinyl_count} vinilos · ${u.play_count} escuchas</td>
                <td>${fmtBytes(u.storage_bytes)} <small style="color:var(--muted)">(${u.storage_files} arch.)</small></td>
                <td><strong>${fmtBytes(u.total_bytes)}</strong></td>
                <td style="font-size:12px;color:var(--muted)">${esc(lastIn)}</td>
                <td style="white-space:nowrap">
                  <button class="btn btn-xs btn-amber" data-wipe-u="${esc(u.id)}" data-wipe-em="${esc(u.email)}">Vaciar datos</button>
                  <button class="btn btn-xs btn-danger" data-del-u="${esc(u.id)}" data-del-em="${esc(u.email)}" ${isSelf ? 'disabled style="opacity:.45" title="No puedes eliminar tu cuenta admin"' : ''}>Eliminar acceso</button>
                </td>
              </tr>`;
            }).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--muted)">Sin usuarios cargados</td></tr>'}</tbody>
          </table></div>
        `}
      </div>

      <div class="panel-card">
        <div class="panel-card-hdr"><h3>Bugs y Sugerencias (${state.feedbackReports.length})</h3></div>
        ${state.feedbackReports.length === 0 ? '<p style="color:var(--muted);font-size:13px">Sin bugs ni sugerencias recibidas.</p>' : `
          <div class="v-table-wrap"><table class="v-table">
            <thead><tr><th>Tipo</th><th>Usuario</th><th>Mensaje</th><th>Plataforma</th><th>Estado</th><th>Acción</th></tr></thead>
            <tbody>${state.feedbackReports.map(f => `
              <tr>
                <td><span class="cfg-ct-badge ${f.kind === 'bug' ? 'num' : 'txt'}" style="${f.kind === 'bug' ? 'color:#ef4444;border-color:rgba(239,68,68,.5);background:rgba(239,68,68,.12)' : ''}">${f.kind === 'bug' ? 'Bug' : 'Sugerencia'}</span></td>
                <td><strong>${esc(f.user_email || '-')}</strong><div style="font-size:11px;color:var(--muted)">${esc((f.created_at || '').slice(0, 16).replace('T', ' '))}</div></td>
                <td style="max-width:340px;white-space:pre-wrap;font-size:12.5px">${esc(f.message)}</td>
                <td style="font-size:12px;color:var(--muted)">${esc(f.app_platform || 'web')} · v${esc(f.app_version || '')}</td>
                <td>${f.status === 'resolved' ? '<span style="color:var(--green);font-weight:700">Resuelto</span>' : '<span style="color:var(--amber);font-weight:700">Abierto</span>'}</td>
                <td style="white-space:nowrap">
                  ${f.status !== 'resolved' ? `<button class="btn btn-xs btn-green" data-fb-res="${f.id}">Resolver</button>` : ''}
                  <button class="btn btn-xs btn-danger" data-fb-del="${f.id}" title="Eliminar">×</button>
                </td>
              </tr>
            `).join('')}</tbody>
          </table></div>
        `}
      </div>

      <div class="panel-card">
        <div class="panel-card-hdr"><h3>Solicitudes de Acceso (${state.accessRequests.length})</h3></div>
        ${state.accessRequests.length === 0 ? '<p style="color:var(--muted);font-size:13px">Sin solicitudes pendientes.</p>' : `
          <div class="v-table-wrap"><table class="v-table">
            <thead><tr><th>Nombre</th><th>Email</th><th>Mensaje</th><th>Estado</th><th>Acción</th></tr></thead>
            <tbody>${state.accessRequests.map(r => `
              <tr>
                <td><strong>${esc(r.name)}</strong></td>
                <td>${esc(r.email)}</td>
                <td>${esc(r.message || '-')}</td>
                <td>${esc(r.status)}</td>
                <td style="white-space:nowrap">
                  ${r.status === 'pending' ? `
                    <button class="btn btn-xs btn-green" data-appr="${r.id}">Aprobar</button>
                    <button class="btn btn-xs btn-danger" data-rej="${r.id}">Rechazar</button>
                  ` : ''}
                  <button class="btn btn-xs" data-del-req="${r.id}" title="Eliminar registro">×</button>
                </td>
              </tr>
            `).join('')}</tbody>
          </table></div>
        `}
      </div>`;
  }

  root.innerHTML = `
    <div style="margin-bottom:14px">
      <h2 style="font-size:21px;font-weight:800;margin-bottom:10px">Ajustes del Estudio y Centro de Datos</h2>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        ${tabs.map(([id, lbl]) => `<button class="btn btn-sm ${state.settingsTab === id ? 'btn-primary' : ''}" data-stab="${id}" style="min-width:130px;justify-content:center">${lbl}</button>`).join('')}
      </div>
    </div>
    ${content}
  `;

  root.querySelectorAll('[data-stab]').forEach(b => b.onclick = () => { state.settingsTab = b.dataset.stab; renderSettings(root); });

  if (state.settingsTab === 'general') {
    document.getElementById('cfg-dark').onclick = () => { document.body.classList.remove('light'); localStorage.setItem('vv_theme', 'dark'); saveSettingToSupabase('theme_mode', 'dark'); applyThemeUI(); addSessionLog('Tema cambiado a Modo Oscuro'); renderSettings(root); };
    document.getElementById('cfg-light').onclick = () => { document.body.classList.add('light'); localStorage.setItem('vv_theme', 'light'); saveSettingToSupabase('theme_mode', 'light'); applyThemeUI(); addSessionLog('Tema cambiado a Modo Claro'); renderSettings(root); };
    root.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => {
      state.accentColor = b.dataset.acc;
      applyAccentColor(state.accentColor);
      const accIdx = ACCENT_PRESETS.findIndex(x => x.id === state.accentColor);
      if (accIdx >= 0) saveSettingToSupabase('theme_accent', String(accIdx));
      addSessionLog(`Color de acento actualizado (${b.title})`);
      renderSettings(root);
    });

    // Taxonomy & Custom tags
    root.querySelectorAll('[data-tcat]').forEach(el => el.onclick = () => { state.selTagCatId = Number(el.dataset.tcat); renderSettings(root); });
    const bCat = document.getElementById('tg-add-cat');
    if (bCat) bCat.onclick = async () => {
      const nm = prompt('Nombre de la nueva categoría:');
      if (!nm) return;
      await sb.from('tag_categories').insert({ name: nm.trim() });
      addSessionLog(`Categoría creada: ${nm.trim()}`);
      await loadAllData();
    };
    const bVal = document.getElementById('tg-add-val');
    if (bVal) bVal.onclick = async () => {
      if (!state.selTagCatId) return;
      const nm = prompt('Nuevo valor de etiqueta:');
      if (!nm) return;
      await sb.from('tag_values').insert({ category_id: state.selTagCatId, value: nm.trim() });
      addSessionLog(`Valor de etiqueta creado: ${nm.trim()}`);
      await loadAllData();
    };
    const bCt = document.getElementById('tg-add-ct');
    if (bCt) bCt.onclick = async () => {
      const nm = prompt('Nombre de la etiqueta personalizada:');
      if (!nm) return;
      const isNum = confirm('¿Es una etiqueta numérica? (Aceptar = Numérica, Cancelar = Texto)');
      await sb.from('custom_tags').insert({ name: nm.trim(), tag_type: isNum ? 1 : 0 });
      addSessionLog(`Etiqueta personalizada creada: ${nm.trim()}`);
      await loadAllData();
    };
    root.querySelectorAll('[data-ren-tcat]').forEach(b => b.onclick = async (e) => { e.stopPropagation(); const c = state.tagCategories.find(x => x.id === Number(b.dataset.renTcat)); const nm = prompt('Renombrar categoría:', c?.name || ''); if (nm) { await sb.from('tag_categories').update({ name: nm.trim() }).eq('id', c.id); await loadAllData(); } });
    root.querySelectorAll('[data-ren-tval]').forEach(b => b.onclick = async () => { const v = state.tagValues.find(x => x.id === Number(b.dataset.renTval)); const nm = prompt('Renombrar valor:', v?.value || ''); if (nm) { await sb.from('tag_values').update({ value: nm.trim() }).eq('id', v.id); await loadAllData(); } });
    root.querySelectorAll('[data-ren-ct]').forEach(b => b.onclick = async () => { const c = state.customTags.find(x => x.id === Number(b.dataset.renCt)); const nm = prompt('Renombrar etiqueta personalizada:', c?.name || ''); if (nm) { await sb.from('custom_tags').update({ name: nm.trim() }).eq('id', c.id); await loadAllData(); } });
    root.querySelectorAll('[data-del-tcat]').forEach(b => b.onclick = async (e) => { e.stopPropagation(); if (!confirm('¿Eliminar esta categoría?')) return; await sb.from('tag_categories').delete().eq('id', Number(b.dataset.delTcat)); state.selTagCatId = 0; await loadAllData(); });
    root.querySelectorAll('[data-del-tval]').forEach(b => b.onclick = async () => { if (!confirm('¿Eliminar este valor?')) return; await sb.from('tag_values').delete().eq('id', Number(b.dataset.delTval)); await loadAllData(); });
    root.querySelectorAll('[data-del-ct]').forEach(b => b.onclick = async () => { if (!confirm('¿Eliminar esta etiqueta personalizada?')) return; await sb.from('custom_tags').delete().eq('id', Number(b.dataset.delCt)); await loadAllData(); });

    // Catalog CSV Export / Template / Import / Discogs
    const qCsv = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const dlCsv = (filename, lines) => {
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click();
    };
    const parseCsvLine = (line) => line.match(/("([^"]|"")*"|[^,]*)/g).filter((_, idx) => idx % 2 === 0).map(s => s.replace(/^"|"$/g, '').replace(/""/g, '"'));

    document.getElementById('csv-cat-exp').onclick = () => {
      const allV = (state.allVinyls && state.allVinyls.length) ? state.allVinyls : state.vinyls;
      const lines = ['title,artist,year,format,speed,cond,status,purchase_price,current_price,purchase_date,seller,label,catalog_number,duration_minutes,is_sealed,custom_details'];
      allV.forEach(v => lines.push([qCsv(v.title), qCsv(v.artist), v.year || '', qCsv(v.format), qCsv(v.speed), qCsv(v.cond), v.status, v.purchase_price || 0, v.current_price || 0, qCsv(v.purchase_date), qCsv(v.seller), qCsv(v.label), qCsv(v.catalog_number), v.duration_minutes || 40, v.is_sealed ? 1 : 0, qCsv(v.custom_details)].join(',')));
      dlCsv(`vinyl_vault_catalogo_${todayYMD()}.csv`, lines);
      addSessionLog(`Catálogo exportado a CSV (${allV.length} vinilos)`);
      showToast('Catálogo CSV exportado');
      renderSettings(root);
    };
    document.getElementById('csv-cat-tpl').onclick = () => {
      dlCsv('vinyl_vault_plantilla.csv', ['title,artist,year,format,speed,cond,status,purchase_price,current_price,purchase_date,seller,label,catalog_number,duration_minutes,is_sealed,custom_details']);
      addSessionLog('Plantilla CSV generada');
      showToast('Plantilla CSV descargada');
      renderSettings(root);
    };
    const impCat = document.getElementById('csv-cat-imp');
    if (impCat) impCat.onchange = async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const lines = (await f.text()).split(/\r?\n/).filter(Boolean);
      let added = 0;
      for (let i = 1; i < lines.length; i++) {
        const c = parseCsvLine(lines[i]);
        if (!c[0]) continue;
        await sb.from('vinyls').insert({
          title: c[0], artist: c[1] || '', year: Number(c[2] || 0), format: c[3] || '12" LP',
          speed: c[4] || '33 RPM', cond: c[5] || 'VG+', status: Number(c[6] || 0),
          purchase_price: Number(c[7] || 0), current_price: Number(c[8] || 0),
          purchase_date: c[9] || todayYMD(), seller: c[10] || '', label: c[11] || '',
          catalog_number: c[12] || '', duration_minutes: Number(c[13] || 40),
          is_sealed: Number(c[14] || 0), custom_details: c[15] || ''
        });
        added++;
      }
      addSessionLog(`Importados ${added} vinilos desde CSV`);
      showToast(`Importados ${added} vinilos`);
      await loadAllData();
    };
    const impDisc = document.getElementById('csv-discogs-file');
    if (impDisc) impDisc.onchange = async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const lines = (await f.text()).split(/\r?\n/).filter(Boolean);
      const hdr = parseCsvLine(lines[0]).map(h => h.toLowerCase());
      const idx = (k) => hdr.findIndex(h => h.includes(k));
      const iArt = idx('artist'), iTit = idx('title'), iLbl = idx('label'), iCat = idx('catalog'), iFmt = idx('format'), iYr = idx('released');
      let added = 0;
      for (let i = 1; i < lines.length; i++) {
        const c = parseCsvLine(lines[i]);
        const title = iTit >= 0 ? c[iTit] : '';
        if (!title) continue;
        await sb.from('vinyls').insert({
          title, artist: iArt >= 0 ? c[iArt] : '', label: iLbl >= 0 ? c[iLbl] : '',
          catalog_number: iCat >= 0 ? c[iCat] : '', format: iFmt >= 0 ? (c[iFmt] || '12" LP') : '12" LP',
          year: iYr >= 0 ? Number(c[iYr] || 0) : 0, status: 0, cond: 'VG+', speed: '33 RPM', duration_minutes: 40
        });
        added++;
      }
      addSessionLog(`Importados ${added} vinilos desde Discogs CSV`);
      showToast(`Importados ${added} vinilos desde Discogs`);
      await loadAllData();
    };

    // JSON Backup & Restore (incluye siempre vinilos ocultos)
    document.getElementById('btn-export-json').onclick = () => {
      const allV = (state.allVinyls && state.allVinyls.length) ? state.allVinyls : state.vinyls;
      const allP = (state.allPlays && state.allPlays.length) ? state.allPlays : state.plays;
      const allS = (state.allStorageItems && state.allStorageItems.length) ? state.allStorageItems : state.storageItems;
      const snap = { exported_at: new Date().toISOString(), vinyls: allV, plays: allP, turntables: state.turntables, stylus_history: state.stylusHistory, price_history: state.priceHistory, storage_units: state.storageUnits, storage_shelves: state.storageShelves, storage_items: allS };
      const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `vinyl_vault_backup_${todayYMD()}.json`; a.click();
      addSessionLog('Backup JSON integral descargado');
      showToast('Backup JSON descargado');
      renderSettings(root);
    };
    const bImpJson = document.getElementById('btn-import-json');
    if (bImpJson) bImpJson.onchange = async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      try {
        const snap = JSON.parse(await f.text());
        showToast(`Backup JSON leído (${(snap.vinyls || []).length} vinilos). Para restaurar masivamente usa la app de escritorio o Supabase.`);
        addSessionLog(`Backup JSON inspeccionado (${(snap.vinyls || []).length} vinilos)`);
        renderSettings(root);
      } catch { showToast('Archivo JSON no válido'); }
    };

    // Quick Market Prices CSV
    document.getElementById('csv-scope-all').onclick = () => { state.csvPriceOnlyColl = false; renderSettings(root); };
    document.getElementById('csv-scope-coll').onclick = () => { state.csvPriceOnlyColl = true; renderSettings(root); };
    document.getElementById('csv-exp-prices').onclick = () => {
      const onlyColl = state.csvPriceOnlyColl;
      const allV = (state.allVinyls && state.allVinyls.length) ? state.allVinyls : state.vinyls;
      const rows = allV.filter(v => onlyColl ? (v.status === 0 || v.status === 1) : true);
      const lines = ['id,title,artist,year,format,cond,sealed,pressing,purchase_price,current_price'];
      rows.forEach(v => lines.push([v.id, qCsv(v.title), qCsv(v.artist), v.year || '', qCsv(v.format), qCsv(v.cond), v.is_sealed ? 'Sellado' : 'Abierto', qCsv(v.custom_details), v.purchase_price || 0, v.current_price || 0].join(',')));
      dlCsv(onlyColl ? 'vinyl_vault_precios_coleccion.csv' : 'vinyl_vault_precios_todos.csv', lines);
      addSessionLog(`CSV de precios descargado (${rows.length} vinilos)`);
      showToast('CSV de precios descargado');
      renderSettings(root);
    };
    const imp = document.getElementById('csv-imp-file');
    if (imp) imp.onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const lines = (await f.text()).split(/\r?\n/).filter(Boolean);
      const td = todayYMD();
      let updated = 0;
      for (let i = 1; i < lines.length; i++) {
        const cols = parseCsvLine(lines[i]);
        const id = Number(cols[0]);
        const price = Number((cols[cols.length - 1] || '').replace(',', '.'));
        if (id > 0 && !isNaN(price) && price > 0) {
          await sb.from('vinyls').update({ current_price: price }).eq('id', id);
          await sb.from('price_history').insert({ vinyl_id: id, recorded_at: td, price });
          updated++;
        }
      }
      addSessionLog(`CSV de precios importado (${updated} cotizaciones)`);
      showToast(`CSV importado: ${updated} cotizaciones actualizadas`);
      await loadAllData();
    };

    // Preferences (synced with app_settings in Supabase)
    document.getElementById('cfg-sm-1').onclick = () => { state.smoothCharts = true; localStorage.setItem('vv_smooth_charts', '1'); saveSettingToSupabase('cfg_smooth_charts', '1'); addSessionLog('Gráficas: Curvas Suaves'); renderSettings(root); };
    document.getElementById('cfg-sm-0').onclick = () => { state.smoothCharts = false; localStorage.setItem('vv_smooth_charts', '0'); saveSettingToSupabase('cfg_smooth_charts', '0'); addSessionLog('Gráficas: Líneas Rectas'); renderSettings(root); };
    document.getElementById('cfg-pt-0').onclick = () => { state.defaultPlayTimeMode = false; state.playTimeMode = false; localStorage.setItem('vv_def_play_time', '0'); saveSettingToSupabase('cfg_default_play_time_mode', '0'); renderSettings(root); };
    document.getElementById('cfg-pt-1').onclick = () => { state.defaultPlayTimeMode = true; state.playTimeMode = true; localStorage.setItem('vv_def_play_time', '1'); saveSettingToSupabase('cfg_default_play_time_mode', '1'); renderSettings(root); };
    document.getElementById('cfg-lm-0').onclick = () => { state.defaultListMode = false; state.listMode = false; localStorage.setItem('vv_def_list_mode', '0'); saveSettingToSupabase('cfg_default_list_mode', '0'); renderSettings(root); };
    document.getElementById('cfg-lm-1').onclick = () => { state.defaultListMode = true; state.listMode = true; localStorage.setItem('vv_def_list_mode', '1'); saveSettingToSupabase('cfg_default_list_mode', '1'); renderSettings(root); };
    document.getElementById('form-chpass').onsubmit = async (e) => {
      e.preventDefault();
      const { error } = await sb.auth.updateUser({ password: document.getElementById('new-pass').value });
      const pm = document.getElementById('pass-msg');
      pm.className = 'msg-box ' + (error ? 'msg-err' : 'msg-ok');
      pm.textContent = error ? error.message : '¡Contraseña actualizada correctamente!';
    };
    const bCopyW = document.getElementById('btn-copy-widget-js');
    if (bCopyW) bCopyW.onclick = async () => {
      try {
        const res = await fetch('ios-widget/VinylVaultWidget.js?v=3.6.2f');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const txt = await res.text();
        await navigator.clipboard.writeText(txt);
        showToast('Código del widget copiado al portapapeles');
      } catch (_) {
        showToast('No se pudo copiar; usa el botón Descargar .scriptable');
      }
    };
  } else if (state.settingsTab === 'defaults') {
    root.querySelectorAll('[data-def-cbit]').forEach(b => b.onclick = () => {
      let m = Number(localStorage.getItem('vv_def_coll_mask') || ((1 << 0) | (1 << 1)));
      m ^= (1 << Number(b.dataset.defCbit));
      if ((m & 0xF) === 0) m = 1;
      localStorage.setItem('vv_def_coll_mask', String(m));
      saveSettingToSupabase('def_coll_status_mask', String(m));
      renderSettings(root);
    });
    document.getElementById('def-csort').onchange = (e) => {
      localStorage.setItem('vv_def_coll_sort', e.target.value);
      saveSettingToSupabase('web_def_coll_sort', e.target.value);
    };
    document.getElementById('def-cinv').onclick = () => {
      const nxt = localStorage.getItem('vv_def_coll_inv') === '1' ? '0' : '1';
      localStorage.setItem('vv_def_coll_inv', nxt);
      saveSettingToSupabase('def_coll_sort_inverted', nxt);
      renderSettings(root);
    };
    document.getElementById('def-badge').onchange = (e) => {
      localStorage.setItem('vv_card_badge', e.target.value);
      state.cardBadge = e.target.value;
      saveSettingToSupabase('web_def_card_badge', e.target.value);
    };
    const saveDefW = (m) => { localStorage.setItem('vv_def_wish_mask', String(m)); saveSettingToSupabase('def_wish_filter_mask', String(m)); renderSettings(root); };
    const getDefW = () => Number(localStorage.getItem('vv_def_wish_mask') || 31);
    root.querySelectorAll('[data-def-wall]').forEach(b => b.onclick = () => saveDefW(31));
    root.querySelectorAll('[data-def-wt]').forEach(b => b.onclick = () => {
      const cur = getDefW(), bit = Number(b.dataset.defWt);
      let base = (cur & 128) ? cur : 128; base ^= bit;
      saveDefW((base & 127) ? base : 31);
    });
    root.querySelectorAll('[data-def-wa]').forEach(b => b.onclick = () => {
      const cur = getDefW(), bit = Number(b.dataset.defWa);
      let base = (cur & 128) ? cur : 128; base ^= bit;
      saveDefW((base & 127) ? base : 31);
    });
    root.querySelectorAll('[data-def-walt]').forEach(b => b.onclick = () => {
      const cur = getDefW(), bit = Number(b.dataset.defWalt);
      let base = (cur & 128) ? cur : 128;
      const on = (base & bit) !== 0;
      base = (base & ~96) | (on ? 0 : bit);
      saveDefW((base & 127) ? base : 31);
    });
    document.getElementById('def-wsort').onchange = (e) => {
      localStorage.setItem('vv_def_wish_sort', e.target.value);
      saveSettingToSupabase('web_def_wish_sort', e.target.value);
    };
    document.getElementById('def-winv').onclick = () => {
      const nxt = localStorage.getItem('vv_def_wish_inv') === '1' ? '0' : '1';
      localStorage.setItem('vv_def_wish_inv', nxt);
      saveSettingToSupabase('def_wish_sort_inverted', nxt);
      renderSettings(root);
    };
    document.getElementById('def-apply-now').onclick = () => {
      state.collStatusMask = Number(localStorage.getItem('vv_def_coll_mask') || ((1 << 0) | (1 << 1)));
      state.sortBy = localStorage.getItem('vv_def_coll_sort') || 'title';
      state.sortInv = localStorage.getItem('vv_def_coll_inv') === '1';
      state.cardBadge = localStorage.getItem('vv_card_badge') || 'none';
      state.wishFilterMask = Number(localStorage.getItem('vv_def_wish_mask') || 31);
      state.wishSortBy = localStorage.getItem('vv_def_wish_sort') || 'priority';
      state.wishSortInv = localStorage.getItem('vv_def_wish_inv') === '1';
      addSessionLog('Filtros por defecto aplicados a Colección y Wishlist');
      showToast('Filtros por defecto aplicados a las vistas');
    };
    document.getElementById('def-reset-fac').onclick = () => {
      const defMask = String((1 << 0) | (1 << 1));
      const defWMask = String(31);
      localStorage.setItem('vv_def_coll_mask', defMask);
      localStorage.setItem('vv_def_coll_sort', 'title');
      localStorage.setItem('vv_def_coll_inv', '0');
      localStorage.setItem('vv_card_badge', 'none');
      localStorage.setItem('vv_def_wish_mask', defWMask);
      localStorage.setItem('vv_def_wish_sort', 'priority');
      localStorage.setItem('vv_def_wish_inv', '0');
      saveSettingToSupabase('def_coll_status_mask', defMask);
      saveSettingToSupabase('web_def_coll_sort', 'title');
      saveSettingToSupabase('def_coll_sort_inverted', '0');
      saveSettingToSupabase('web_def_card_badge', 'none');
      saveSettingToSupabase('def_wish_filter_mask', defWMask);
      saveSettingToSupabase('web_def_wish_sort', 'priority');
      saveSettingToSupabase('def_wish_sort_inverted', '0');
      addSessionLog('Filtros por defecto restablecidos de fábrica');
      showToast('Valores de fábrica restablecidos');
      renderSettings(root);
    };
  } else if (state.settingsTab === 'admin') {
    const loadAdminUsers = async () => {
      state.adminUsersLoading = true;
      renderSettings(root);
      const [uRes, arRes, fbRes] = await Promise.all([
        sb.functions.invoke('admin-users', { body: { action: 'list' } }),
        sb.from('access_requests').select('*').order('created_at', { ascending: false }),
        sb.from('feedback_reports').select('*').order('created_at', { ascending: false })
      ]);
      state.adminUsersLoading = false;
      state.adminUsersLoaded = true;
      if (uRes.error) showToast('Error cargando usuarios: ' + uRes.error.message);
      else state.adminUsers = uRes.data?.users || [];
      if (!arRes.error && Array.isArray(arRes.data)) state.accessRequests = arRes.data;
      if (!fbRes.error && Array.isArray(fbRes.data)) state.feedbackReports = fbRes.data;
      if (typeof updateSidebar === 'function') updateSidebar();
      if (state.page === 'settings' && state.settingsTab === 'admin') renderSettings(root);
    };
    if (!state.adminUsersLoaded && !state.adminUsersLoading) loadAdminUsers();
    const bRel = document.getElementById('adm-reload-u');
    if (bRel) bRel.onclick = loadAdminUsers;

    const chkAll = document.getElementById('adm-chk-all');
    if (chkAll) chkAll.onchange = () => {
      root.querySelectorAll('.adm-u-chk').forEach(c => { c.checked = chkAll.checked; });
    };

    const runAdminCoverOpt = async (targets) => {
      if (!targets.length) return showToast('Selecciona al menos un usuario en la tabla');
      const scopeTxt = targets.length === state.adminUsers.length ? `TODOS los usuarios (${targets.length})` : `${targets.length} usuario(s) seleccionado(s)`;
      if (!confirm(`¿Comprimir a JPEG (600×600) las portadas pesadas/PNG de ${scopeTxt}?\n\nEsto actualiza sus portadas en Storage y en la base de datos.`)) return;
      const bSel = document.getElementById('adm-opt-sel');
      const bAll = document.getElementById('adm-opt-all');
      const st = document.getElementById('adm-opt-status');
      if (bSel) bSel.disabled = true;
      if (bAll) bAll.disabled = true;
      if (st) {
        st.className = 'msg-box msg-ok';
        st.textContent = 'Iniciando optimización de portadas...';
      }
      const res = await optimizeCoversForUsersAdmin(targets, (p) => {
        if (!st) return;
        const mb = (p.savedBytes / (1024 * 1024)).toFixed(2);
        if (p.phase === 'list') {
          st.textContent = `Usuario ${p.userIdx}/${p.totalUsers} (${p.userEmail}): analizando archivos...`;
        } else if (p.phase === 'work') {
          st.textContent = `Usuario ${p.userIdx}/${p.totalUsers} (${p.userEmail}): ${p.done}/${p.total} · ${p.converted} convertidas · ${mb} MB ahorrados`;
        }
      });
      if (bSel) bSel.disabled = false;
      if (bAll) bAll.disabled = false;
      const mb = (res.savedBytes / (1024 * 1024)).toFixed(2);
      showToast(`Optimización completada: ${res.converted} portadas a JPEG (-${mb} MB)`);
      addSessionLog(`Admin JPEG: ${res.converted} portadas comprimidas (-${mb} MB)`);
      if (res.touchedSelf && res.converted > 0) await loadAllData(false);
      await loadAdminUsers();
      const stAfter = document.getElementById('adm-opt-status');
      if (stAfter) {
        stAfter.className = 'msg-box msg-ok';
        stAfter.textContent = `¡Listo! ${res.converted} portadas comprimidas a JPEG (${res.skipped} ya optimizadas). Ahorro total: ${mb} MB.`;
      }
    };

    const bOptSel = document.getElementById('adm-opt-sel');
    if (bOptSel) bOptSel.onclick = () => {
      const selIds = new Set(Array.from(root.querySelectorAll('.adm-u-chk:checked')).map(c => c.value));
      runAdminCoverOpt(state.adminUsers.filter(u => selIds.has(u.id)));
    };
    const bOptAll = document.getElementById('adm-opt-all');
    if (bOptAll) bOptAll.onclick = () => runAdminCoverOpt(state.adminUsers);

    root.querySelectorAll('[data-wipe-u]').forEach(b => b.onclick = async () => {
      const uid = b.dataset.wipeU, em = b.dataset.wipeEm;
      if (!confirm(`¿VACIAR TODOS LOS DATOS (vinilos, escuchas, dispositivos y fotos) de ${em}?\n\nSu cuenta seguirá pudiendo iniciar sesión, pero empezará vacía.`)) return;
      b.disabled = true; b.textContent = 'Vaciando...';
      const { error } = await sb.functions.invoke('admin-users', { body: { action: 'wipe_data', target_user_id: uid } });
      showToast(error ? ('Error: ' + error.message) : `Datos eliminados de ${em}`);
      await loadAdminUsers();
    });
    root.querySelectorAll('[data-del-u]').forEach(b => b.onclick = async () => {
      const uid = b.dataset.delU, em = b.dataset.delEm;
      if (!confirm(`¿ELIMINAR POR COMPLETO el acceso y todos los datos de ${em}?\n\nEsta acción es irreversible.`)) return;
      b.disabled = true; b.textContent = 'Eliminando...';
      const { error } = await sb.functions.invoke('admin-users', { body: { action: 'delete_user', target_user_id: uid, target_email: em } });
      showToast(error ? ('Error: ' + error.message) : `Usuario ${em} eliminado por completo`);
      await loadAllData();
      await loadAdminUsers();
    });
    root.querySelectorAll('[data-fb-res]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      await sb.from('feedback_reports').update({ status: 'resolved' }).eq('id', Number(b.dataset.fbRes));
      showToast('Reporte marcado como resuelto');
      await loadAllData();
    });
    root.querySelectorAll('[data-fb-del]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      await sb.from('feedback_reports').delete().eq('id', Number(b.dataset.fbDel));
      showToast('Reporte eliminado');
      await loadAllData();
    });
    root.querySelectorAll('[data-del-req]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      await sb.functions.invoke('admin-users', { body: { action: 'delete_request', request_id: Number(b.dataset.delReq) } });
      await loadAllData();
    });
    root.querySelectorAll('[data-appr]').forEach(b => b.onclick = async () => {
      b.disabled = true; b.textContent = 'Enviando...';
      const { error } = await sb.functions.invoke('approve-access-request', { body: { request_id: Number(b.dataset.appr), action: 'approve' } });
      showToast(error ? ('Error: ' + error.message) : '¡Usuario aprobado e invitación enviada!');
      await loadAllData();
      await loadAdminUsers();
    });
    root.querySelectorAll('[data-rej]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      await sb.functions.invoke('approve-access-request', { body: { request_id: Number(b.dataset.rej), action: 'reject' } });
      await loadAllData();
    });
  }
}

/* ==================== 7. VINYL WRAPPED (paridad con la versión de escritorio) ==================== */
const WR_THEMES = [
  { top: '#200c44', bot: '#0e061e', acc: [30, 215, 96],   acc2: [255, 46, 147] },
  { top: '#082a34', bot: '#041218', acc: [34, 211, 238],  acc2: [250, 204, 21] },
  { top: '#360c20', bot: '#14050e', acc: [251, 113, 133], acc2: [251, 191, 36] },
  { top: '#0e183e', bot: '#060a1a', acc: [96, 165, 250],  acc2: [30, 215, 96] },
  { top: '#082c1e', bot: '#04120c', acc: [250, 204, 21],  acc2: [52, 211, 153] },
  { top: '#12121c', bot: '#0a0a10', acc: [30, 215, 96],   acc2: [192, 132, 252] }
];
const WR_SLIDES = 6;
const WR_WDAY = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const WR_TOD = ['Madrugada (00-06h)', 'Mañana (06-12h)', 'Tarde (12-19h)', 'Noche (19-24h)'];

function wrFmtDur(mins) {
  const m = Math.max(0, Math.round(mins || 0));
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;
}

function wrComputeData(year) {
  const cutoff = `${year}-12-21`;
  const inYear = (d) => {
    const s = String(d || '');
    if (s.length < 4 || Number(s.slice(0, 4)) !== year) return false;
    if (s.length >= 10 && s.slice(0, 10) > cutoff) return false;
    return true;
  };
  const vById = new Map(state.vinyls.map(v => [v.id, v]));
  const d = {
    year, totalPlays: 0, totalMins: 0, uniqueV: 0, uniqueA: 0,
    monthPlays: Array(12).fill(0), weekdayPlays: Array(7).fill(0), todPlays: Array(4).fill(0),
    bestMonth: 0, bestWd: 0, bestTod: 0, bestDay: '', bestDayPlays: 0,
    boughtCount: 0, spentVinyls: 0, spentDevices: 0, spentStylus: 0, totalSpent: 0, avgPrice: 0, costPerPlay: 0,
    bestVal: null, topV: [], allV: [], topA: [], allA: []
  };
  const vMap = new Map(), aMap = new Map(), dayMap = new Map();

  state.plays.forEach(p => {
    const s = String(p.played_at || '');
    if (!inYear(s)) return;
    const v = vById.get(p.vinyl_id);
    const dur = (v && Number(v.duration_minutes) > 0) ? Number(v.duration_minutes) : 40;
    d.totalPlays++; d.totalMins += dur;

    const mo = Number(s.slice(5, 7)) - 1;
    if (mo >= 0 && mo < 12) {
      d.monthPlays[mo]++;
      const wd = new Date(Number(s.slice(0, 4)), mo, Number(s.slice(8, 10)) || 1).getDay();
      if (wd >= 0 && wd < 7) d.weekdayPlays[wd]++;
      const hr = s.length >= 13 ? Number(s.slice(11, 13)) : 0;
      d.todPlays[hr < 6 ? 0 : hr < 12 ? 1 : hr < 19 ? 2 : 3]++;
    }
    if (s.length >= 10) dayMap.set(s.slice(0, 10), (dayMap.get(s.slice(0, 10)) || 0) + 1);

    const ve = vMap.get(p.vinyl_id) || { id: p.vinyl_id, plays: 0, mins: 0 };
    ve.plays++; ve.mins += dur; vMap.set(p.vinyl_id, ve);
    if (v && v.artist) {
      const k = v.artist.toLowerCase();
      const ae = aMap.get(k) || { name: v.artist, plays: 0, mins: 0 };
      ae.plays++; ae.mins += dur; aMap.set(k, ae);
    }
  });

  const cmp = (a, b) => (b.plays - a.plays) || (b.mins - a.mins);
  d.allV = Array.from(vMap.values()).sort(cmp);
  d.allA = Array.from(aMap.values()).sort(cmp);
  d.topV = d.allV.slice(0, 5);
  d.topA = d.allA.slice(0, 5);
  d.uniqueV = d.allV.length; d.uniqueA = d.allA.length;

  for (let m = 1; m < 12; m++) if (d.monthPlays[m] > d.monthPlays[d.bestMonth]) d.bestMonth = m;
  for (let w = 1; w < 7; w++) if (d.weekdayPlays[w] > d.weekdayPlays[d.bestWd]) d.bestWd = w;
  for (let t = 1; t < 4; t++) if (d.todPlays[t] > d.todPlays[d.bestTod]) d.bestTod = t;
  dayMap.forEach((c, day) => { if (c > d.bestDayPlays) { d.bestDayPlays = c; d.bestDay = day; } });

  state.vinyls.forEach(v => {
    if (v.status === 4 || v.status === 3) return;
    const inYr = inYear(v.purchase_date) || (!v.purchase_date && inYear(v.receive_date));
    if (!inYr) return;
    d.boughtCount++;
    if (Number(v.purchase_price) > 0) d.spentVinyls += Number(v.purchase_price);
    const val = Number(v.current_price) > 0 ? Number(v.current_price) : Number(v.purchase_price || 0);
    if (val > (d.bestVal?.price || 0)) d.bestVal = { id: v.id, title: v.title, artist: v.artist, price: val, cover: v.cover_image };
  });
  if (d.boughtCount > 0) d.avgPrice = d.spentVinyls / d.boughtCount;
  (state.turntables || []).forEach(t => { if (inYear(t.purchase_date) && Number(t.purchase_price) > 0) d.spentDevices += Number(t.purchase_price); });
  (state.stylusHistory || []).forEach(s => { if (inYear(s.installed_at) && Number(s.cost) > 0) d.spentStylus += Number(s.cost); });
  d.totalSpent = d.spentVinyls + d.spentDevices + d.spentStylus;
  d.costPerPlay = d.totalPlays > 0 ? d.totalSpent / d.totalPlays : 0;

  if (d.totalPlays === 0 && d.boughtCount === 0) {
    d.pTitle = 'Nuevo Comienzo'; d.pDesc = `Aún no hay escuchas registradas en ${year}. ¡Pon un disco a girar!`;
  } else if (d.bestTod === 3 || d.bestTod === 0) {
    d.pTitle = 'Melómano Nocturno'; d.pDesc = 'Tu aguja cobra vida cuando cae la noche: el momento perfecto para el vinilo.';
  } else if (d.uniqueA >= 15 && d.totalPlays >= 30) {
    d.pTitle = 'Explorador Sonoro'; d.pDesc = `Recorriste ${d.uniqueA} artistas distintos sin encasillarte en un solo sonido.`;
  } else if (d.boughtCount >= 12) {
    d.pTitle = 'Cazador de Ediciones'; d.pDesc = `Sumaste ${d.boughtCount} discos a tu estantería este año: puro instinto coleccionista.`;
  } else if ((d.topV[0]?.plays || 0) >= 8) {
    d.pTitle = 'Fiel a tus Clásicos'; d.pDesc = 'Cuando un álbum te atrapa, no paras de darle la vuelta una y otra vez.';
  } else {
    d.pTitle = 'Ritual Analógico'; d.pDesc = 'Disfrutas cada escucha con calma, convirtiendo cada cara en un ritual.';
  }
  return d;
}

function wrCov(path, round) {
  const u = coverUrl(path);
  return u ? `<img class="wr-cov${round ? ' round' : ''}" src="${u}" alt="" />` : `<div class="wr-cov ph${round ? ' round' : ''}"></div>`;
}
function wrArtistThumb(name) {
  const u = coverUrl(state.artistImages[String(name || '').toLowerCase()]);
  if (u) return `<img class="wr-cov round" src="${u}" alt="" />`;
  const ini = esc((name || '?').trim().charAt(0).toUpperCase() || '?');
  return `<div class="wr-cov round" style="background:var(--acc);color:#140812;font-weight:800;font-size:15px">${ini}</div>`;
}
const wrCount = (n, fmt) => `<span data-count="${Number(n) || 0}" data-fmt="${fmt}">${fmt === 'dur' ? wrFmtDur(n) : fmt === 'money' ? fmtMoney(n) : Math.round(n || 0)}</span>`;
const wrKpi = (i, label, valHtml, cls) => `<div class="wr-kpi wr-rise" style="--i:${i}"><div class="wr-kpi-l">${label}</div><div class="wr-kpi-v ${cls}">${valHtml}</div></div>`;

function wrSlideHtml(d, idx) {
  const vOf = (id) => state.vinyls.find(v => v.id === id);
  const head = (t, s, subStyle) => `<div class="wr-h1 wr-rise" style="--i:0">${t}</div><div class="wr-sub wr-rise" style="--i:1;${subStyle || ''}">${s}</div>`;

  if (idx === 0) {
    return head('Tu año en vinilos', 'Cada giro, cada disco y cada momento analógico.') + `
      <div class="wr-grid2">
        ${wrKpi(1, 'Escuchas totales', wrCount(d.totalPlays, 'int'), 'a')}
        ${wrKpi(2, 'Tiempo girando', wrCount(d.totalMins, 'dur'), 'b')}
        ${wrKpi(3, 'Discos distintos', wrCount(d.uniqueV, 'int'), 'a')}
        ${wrKpi(4, 'Artistas distintos', wrCount(d.uniqueA, 'int'), 'b')}
      </div>
      <div class="wr-person wr-rise" style="--i:5">
        <small>TU PERSONALIDAD SONORA</small><strong>${esc(d.pTitle)}</strong><span>${esc(d.pDesc)}</span>
      </div>`;
  }

  if (idx === 1) {
    let body;
    if (!d.topV.length) {
      body = '<div class="wr-sub" style="text-align:center;margin-top:60px">Sin reproducciones registradas en este año</div>';
    } else {
      const h = d.topV[0], hv = vOf(h.id);
      body = `<div class="wr-hero wr-rise" style="--i:0">
          ${wrCov(hv?.cover_image, false)}
          <div class="wr-hero-t"><small>#1  EL REY DEL PLATO</small><b>${esc(hv?.title || 'Vinilo')}</b><em>${esc(hv?.artist || '-')}</em>
          <i>${wrCount(h.plays, 'int')} escuchas  ·  ${wrFmtDur(h.mins)}</i></div></div>`;
      body += d.topV.slice(1).map((r, k) => {
        const v = vOf(r.id);
        return `<div class="wr-row wr-slide-r" style="--i:${k + 1}"><span class="rk">#${k + 2}</span>${wrCov(v?.cover_image, false)}
          <div class="wr-row-t"><b>${esc(v?.title || 'Vinilo')}</b><small>${esc(v?.artist || '-')}</small></div><span class="pl">${r.plays} plays</span></div>`;
      }).join('');
      if (d.allV.length) body += `<button type="button" id="wr-all-v" class="wr-more wr-rise" style="--i:5">Ver lista completa (${d.allV.length} vinilos)</button>`;
    }
    return head('Tu Top 5 Vinilos', 'Los discos que más hicieron girar tu aguja.') + body;
  }

  if (idx === 2) {
    let body;
    if (!d.topA.length) {
      body = '<div class="wr-sub" style="text-align:center;margin-top:60px">Sin artistas escuchados en este año</div>';
    } else {
      const h = d.topA[0];
      const pct = d.totalPlays > 0 ? Math.round(h.plays * 100 / d.totalPlays) : 0;
      body = `<div class="wr-hero wr-rise" style="--i:0">
          ${wrArtistThumb(h.name)}
          <div class="wr-hero-t"><small>#1  ARTISTA DEL AÑO</small><b>${esc(h.name)}</b>
          <i>${wrCount(h.plays, 'int')} escuchas (${pct}% del año)  ·  ${wrFmtDur(h.mins)}</i></div></div>`;
      const maxP = h.plays || 1;
      body += d.topA.slice(1).map((r, k) => `<div class="wr-row wr-slide-r" style="--i:${k + 1}"><span class="rk">#${k + 2}</span>${wrArtistThumb(r.name)}
          <div class="wr-row-t"><b>${esc(r.name)}</b><div class="wr-bar" style="--w:${(r.plays / maxP * 100).toFixed(1)}%;--i:${k + 1}"><i></i></div></div><span class="pl">${r.plays} plays</span></div>`).join('');
      if (d.allA.length) body += `<button type="button" id="wr-all-a" class="wr-more wr-rise" style="--i:5">Ver lista completa (${d.allA.length} artistas)</button>`;
    }
    return head('Tus Top 5 Artistas', 'Las voces y bandas que definieron tu año.') + body;
  }

  if (idx === 3) {
    const MON = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
    const maxM = Math.max(1, ...d.monthPlays);
    const chart = d.monthPlays.map((c, m) => `<div class="col"><div class="bar${c === 0 ? ' zero' : ''}${m === d.bestMonth && c > 0 ? ' best' : ''}" style="--h:${Math.max(c ? 4 : 3, c / maxM * 100).toFixed(1)}%;--m:${m}" title="${MONTHS_ES[m]}: ${c}"></div><small>${MON[m]}</small></div>`).join('');
    const habits = [
      ['DÍA DE LA SEMANA FAVORITO', `${WR_WDAY[d.bestWd]} (${d.weekdayPlays[d.bestWd]} plays)`],
      ['FRANJA HORARIA FAVORITA', WR_TOD[d.bestTod]],
      ['DÍA RÉCORD DE ESCUCHAS', d.bestDayPlays > 0 ? `${d.bestDay} (${d.bestDayPlays} plays)` : 'Sin registros']
    ].map(([k, v], i) => `<div class="wr-habit wr-slide-r" style="--i:${i + 2}"><small>${k}</small><b>${esc(v)}</b></div>`).join('');
    return head('Ritmo Mensual y Hábitos', `Tu mes más intenso: ${MONTHS_ES[d.bestMonth]} (${d.monthPlays[d.bestMonth]} escuchas)`, 'color:var(--acc2)')
      + `<div class="wr-chart wr-rise" style="--i:1">${chart}</div>${habits}`;
  }

  if (idx === 4) {
    const bv = d.bestVal;
    return head('Inversión y Tesoros', 'Lo que creció tu colección este año.') + `
      <div class="wr-grid2">
        ${wrKpi(1, 'Inversión total', wrCount(d.totalSpent, 'money'), 'a')}
        ${wrKpi(2, 'Vinilos añadidos', `${wrCount(d.boughtCount, 'int')} (${fmtMoney(d.spentVinyls)})`, 'b')}
        ${wrKpi(3, 'Precio medio / LP', wrCount(d.avgPrice, 'money'), 'a')}
        ${wrKpi(4, 'Coste por escucha', wrCount(d.costPerPlay, 'money'), 'b')}
      </div>
      <div class="wr-sub wr-rise" style="--i:4;margin-bottom:12px">En equipo y agujas: ${fmtMoney(d.spentDevices + d.spentStylus)}</div>
      ${bv ? `<div class="wr-hero wr-rise" style="--i:5">${wrCov(bv.cover, false)}
        <div class="wr-hero-t"><small>JOYA MÁS VALIOSA DEL AÑO</small><b>${esc(bv.title)}</b><em>${esc(bv.artist || '-')}</em><i>${fmtMoney(bv.price)}</i></div></div>` : ''}`;
  }

  const v1 = d.topV[0] ? vOf(d.topV[0].id) : null;
  return `<div class="wr-h1 wr-rise" style="--i:0;font-size:22px">Tu Resumen Compartible</div>
    <div style="height:12px"></div>
    <div class="wr-rise" style="--i:1;display:flex;justify-content:center">${v1 ? wrCov(v1.cover_image, false).replace('class="wr-cov', 'class="wr-share-cov wr-cov') : '<div class="wr-share-cov wr-cov ph"></div>'}</div>
    <div class="wr-two wr-rise" style="--i:2"><div><small>VINILO #1</small><b>${esc(v1?.title || '-')}</b></div><div><small>ARTISTA #1</small><b>${esc(d.topA[0]?.name || '-')}</b></div></div>
    <div class="wr-sep"></div>
    <div class="wr-two wr-rise" style="--i:3"><div><small>ESCUCHAS</small><b style="font-size:18px;color:var(--acc)">${wrCount(d.totalPlays, 'int')}</b></div><div><small>TIEMPO TOTAL</small><b style="font-size:18px;color:var(--acc2)">${wrCount(d.totalMins, 'dur')}</b></div></div>
    <div class="wr-two wr-rise" style="--i:4"><div><small>MES TOP</small><b style="font-size:18px;color:var(--acc)">${MONTHS_ES[d.bestMonth]}</b></div><div><small>INVERTIDO</small><b style="font-size:18px;color:var(--acc2)">${wrCount(d.totalSpent, 'money')}</b></div></div>
    <div class="wr-badge wr-rise" style="--i:5">Perfil: ${esc(d.pTitle)}</div>`;
}

function wrListHtml(d, mode) {
  const isV = mode === 1;
  const items = isV ? d.allV : d.allA;
  const rows = items.map((r, i) => {
    if (isV) {
      const v = state.vinyls.find(x => x.id === r.id);
      return `<div class="wr-row"><span class="rk">#${i + 1}</span>${wrCov(v?.cover_image, false)}<div class="wr-row-t"><b>${esc(v?.title || 'Vinilo')}</b><small>${esc(v?.artist || '-')}</small></div><span class="pl">${r.plays} plays · ${wrFmtDur(r.mins)}</span></div>`;
    }
    return `<div class="wr-row"><span class="rk">#${i + 1}</span>${wrArtistThumb(r.name)}<div class="wr-row-t"><b>${esc(r.name)}</b></div><span class="pl">${r.plays} plays · ${wrFmtDur(r.mins)}</span></div>`;
  }).join('');
  return `<div class="wr-list-top"><button type="button" id="wr-back">&lt; Volver</button><b>${isV ? `Todos los vinilos de ${d.year} (${items.length})` : `Todos los artistas de ${d.year} (${items.length})`}</b></div>
    <div class="wr-list-scroll">${rows}</div>`;
}

function wrAnimateCounts(rootEl) {
  const els = rootEl.querySelectorAll('[data-count]');
  if (!els.length) return;
  const t0 = performance.now(), D = 1300;
  const fmt = { int: v => String(Math.round(v)), dur: v => wrFmtDur(v), money: v => fmtMoney(v) };
  const tick = (now) => {
    const k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3);
    els.forEach(el => { el.textContent = (fmt[el.dataset.fmt] || fmt.int)(Number(el.dataset.count) * e); });
    if (k < 1 && rootEl.isConnected) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---- Exportación PNG (720x960) con el mismo diseño que la versión de escritorio ---- */
function wrRawCover(path) {
  return coverUrl(path).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}
function wrLoadImg(src) {
  return new Promise(res => {
    if (!src) return res(null);
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
}

async function wrBuildCanvas(d, idx, useImages) {
  const W = 720, H = 960, sc = 1.5;
  const th = WR_THEMES[idx];
  const acc = th.acc.join(','), acc2 = th.acc2.join(',');
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const vOf = (id) => state.vinyls.find(v => v.id === id);

  const imgs = {};
  if (useImages) {
    const jobs = [];
    const want = (key, path) => { if (path) jobs.push(wrLoadImg(wrRawCover(path)).then(im => { imgs[key] = im; })); };
    d.topV.forEach(r => want('v' + r.id, vOf(r.id)?.cover_image));
    d.topA.forEach(r => want('a' + r.name, state.artistImages[r.name.toLowerCase()]));
    if (d.bestVal) want('v' + d.bestVal.id, d.bestVal.cover);
    await Promise.all(jobs);
  }

  const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, th.top); grad.addColorStop(1, th.bot);
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  const orb = (x, y, r, col) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, `rgba(${col},0.22)`); rg.addColorStop(1, `rgba(${col},0)`); g.fillStyle = rg; g.fillRect(0, 0, W, H); };
  orb(W * 0.92, H * 0.08, W * 0.45, acc); orb(W * 0.06, H * 0.88, W * 0.55, acc2);
  g.strokeStyle = `rgba(${acc},0.16)`; g.lineWidth = 2; g.beginPath(); g.arc(W * 0.85, H * 0.8, W * 0.22, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = `rgba(${acc},0.35)`; g.lineWidth = 3; g.strokeRect(1.5, 1.5, W - 3, H - 3);

  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const box = (x, y, w, h, r, fill, stroke) => { rr(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); } };
  const T = (s, x, y, size, color, o = {}) => {
    g.font = `${o.bold ? '700' : '400'} ${size}px Inter, -apple-system, "Segoe UI", sans-serif`;
    g.fillStyle = color; g.textBaseline = 'top'; g.textAlign = o.right ? 'right' : (o.center ? 'center' : 'left');
    let str = String(s ?? '');
    if (o.maxW && g.measureText(str).width > o.maxW) {
      while (str.length > 1 && g.measureText(str + '…').width > o.maxW) str = str.slice(0, -1);
      str += '…';
    }
    g.fillText(str, x, y);
  };
  const pic = (im, x, y, w, h, round) => {
    g.save();
    if (round) { g.beginPath(); g.arc(x + w / 2, y + h / 2, w / 2, 0, Math.PI * 2); g.closePath(); } else rr(x, y, w, h, 9);
    g.clip();
    if (im) {
      const side = Math.min(im.width, im.height);
      g.drawImage(im, (im.width - side) / 2, (im.height - side) / 2, side, side, x, y, w, h);
    } else {
      g.fillStyle = '#20202c'; g.fillRect(x, y, w, h);
      g.fillStyle = `rgb(${acc})`; g.beginPath(); g.arc(x + w / 2, y + h / 2, w * 0.3, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#10101a'; g.beginPath(); g.arc(x + w / 2, y + h / 2, w * 0.09, 0, Math.PI * 2); g.fill();
    }
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1.5;
    if (round) { g.beginPath(); g.arc(x + w / 2, y + h / 2, w / 2, 0, Math.PI * 2); g.stroke(); } else { rr(x, y, w, h, 9); g.stroke(); }
  };
  const initial = (name, x, y, w) => {
    g.fillStyle = `rgb(${acc})`; g.beginPath(); g.arc(x + w / 2, y + w / 2, w / 2, 0, Math.PI * 2); g.fill();
    T((name || '?').charAt(0).toUpperCase(), x + w / 2, y + w * 0.26, w * 0.48, '#140812', { bold: true, center: true });
  };

  const px = 28, pw = W - 56;
  let py = 24;
  T(`VINYL WRAPPED ${d.year}`, px, py, 13 * sc, `rgb(${acc})`, { bold: true });
  T('VINYL VAULT', px + pw, py, 11.5 * sc, 'rgba(255,255,255,0.5)', { right: true });
  py += 26 * sc;
  const WHITE = '#ffffff';

  if (idx === 0) {
    T('Tu año en vinilos', px, py, 24 * sc, WHITE, { bold: true }); py += 34 * sc;
    T('Cada giro, cada disco y cada momento analógico.', px, py, 12 * sc, 'rgba(210,210,230,0.86)'); py += 30 * sc;
    const bw = (pw - 14 * sc) / 2, bh = 86 * sc;
    const kl = ['ESCUCHAS TOTALES', 'TIEMPO GIRANDO', 'DISCOS DISTINTOS', 'ARTISTAS DISTINTOS'];
    const kv = [d.totalPlays, wrFmtDur(d.totalMins), d.uniqueV, d.uniqueA];
    kl.forEach((l, i) => {
      const bx = px + (i % 2) * (bw + 14 * sc), by = py + Math.floor(i / 2) * (bh + 12 * sc);
      box(bx, by, bw, bh, 18, 'rgba(255,255,255,0.075)', `rgba(${acc},0.32)`);
      T(l, bx + 14 * sc, by + 14 * sc, 10 * sc, 'rgba(200,205,225,0.85)', { bold: true });
      T(kv[i], bx + 14 * sc, by + 36 * sc, 24 * sc, i % 2 === 0 ? `rgb(${acc})` : `rgb(${acc2})`, { bold: true, maxW: bw - 24 * sc });
    });
    py += 2 * bh + 28 * sc;
    const ph = H - py - 46 * sc;
    box(px, py, pw, ph, 18, `rgba(${acc2},0.11)`, `rgba(${acc2},0.5)`);
    T('TU PERSONALIDAD SONORA', px + 16 * sc, py + 14 * sc, 10.5 * sc, `rgb(${acc2})`, { bold: true });
    T(d.pTitle, px + 16 * sc, py + 34 * sc, 20 * sc, WHITE, { bold: true });
    T(d.pDesc, px + 16 * sc, py + 64 * sc, 11.5 * sc, 'rgba(225,225,240,0.9)', { maxW: pw - 32 * sc });
  } else if (idx === 1) {
    T('Tu Top 5 Vinilos', px, py, 24 * sc, WHITE, { bold: true }); py += 32 * sc;
    T('Los discos que más hicieron girar tu aguja.', px, py, 12 * sc, 'rgba(200,225,235,0.84)'); py += 26 * sc;
    if (!d.topV.length) T('Sin reproducciones registradas en este año', W / 2, H / 2, 14 * sc, 'rgba(160,170,190,0.9)', { center: true });
    else {
      const h = d.topV[0], hv = vOf(h.id), hh = 104 * sc;
      box(px, py, pw, hh, 20, 'rgba(255,255,255,0.09)', `rgb(${acc})`);
      pic(imgs['v' + h.id], px + 12 * sc, py + 12 * sc, 80 * sc, 80 * sc, false);
      const tx = px + 24 * sc + 80 * sc, tw = pw - (36 * sc + 80 * sc);
      T('#1  EL REY DEL PLATO', tx, py + 12 * sc, 10.5 * sc, `rgb(${acc})`, { bold: true });
      T(hv?.title || 'Vinilo', tx, py + 30 * sc, 16 * sc, WHITE, { bold: true, maxW: tw });
      T(hv?.artist || '-', tx, py + 52 * sc, 12.5 * sc, 'rgba(200,220,230,0.88)', { maxW: tw });
      T(`${h.plays} escuchas  ·  ${wrFmtDur(h.mins)}`, tx, py + 74 * sc, 12 * sc, `rgb(${acc2})`, { bold: true, maxW: tw });
      py += hh + 12 * sc;
      d.topV.slice(1).forEach((r, k) => {
        const v = vOf(r.id), rh = 54 * sc;
        box(px, py, pw, rh, 14, 'rgba(255,255,255,0.055)');
        T(`#${k + 2}`, px + 12 * sc, py + 18 * sc, 14 * sc, `rgb(${acc})`, { bold: true });
        pic(imgs['v' + r.id], px + 42 * sc, py + 9 * sc, 36 * sc, 36 * sc, false);
        const rx = px + 52 * sc + 36 * sc, rw = pw - 130 * sc - 36 * sc;
        T(v?.title || 'Vinilo', rx, py + 9 * sc, 13 * sc, WHITE, { bold: true, maxW: rw });
        T(v?.artist || '-', rx, py + 29 * sc, 11 * sc, 'rgba(190,205,215,0.8)', { maxW: rw });
        T(`${r.plays} plays`, px + pw - 12 * sc, py + 19 * sc, 12.5 * sc, `rgb(${acc2})`, { bold: true, right: true });
        py += rh + 8 * sc;
      });
    }
  } else if (idx === 2) {
    T('Tus Top 5 Artistas', px, py, 24 * sc, WHITE, { bold: true }); py += 32 * sc;
    T('Las voces y bandas que definieron tu año.', px, py, 12 * sc, 'rgba(235,205,215,0.84)'); py += 26 * sc;
    if (!d.topA.length) T('Sin artistas escuchados en este año', W / 2, H / 2, 14 * sc, 'rgba(160,170,190,0.9)', { center: true });
    else {
      const h = d.topA[0], hh = 98 * sc, asz = 74 * sc;
      box(px, py, pw, hh, 20, 'rgba(255,255,255,0.09)', `rgb(${acc})`);
      if (imgs['a' + h.name]) pic(imgs['a' + h.name], px + 14 * sc, py + 12 * sc, asz, asz, true); else initial(h.name, px + 14 * sc, py + 12 * sc, asz);
      const tx = px + 26 * sc + asz, tw = pw - (26 * sc + asz) - 14 * sc;
      const pct = d.totalPlays > 0 ? Math.round(h.plays * 100 / d.totalPlays) : 0;
      T('#1  ARTISTA DEL AÑO', tx, py + 12 * sc, 10.5 * sc, `rgb(${acc})`, { bold: true });
      T(h.name, tx, py + 32 * sc, 18 * sc, WHITE, { bold: true, maxW: tw });
      T(`${h.plays} escuchas (${pct}% del año)  ·  ${wrFmtDur(h.mins)}`, tx, py + 62 * sc, 12 * sc, `rgb(${acc2})`, { bold: true, maxW: tw });
      py += hh + 12 * sc;
      const maxP = h.plays || 1;
      d.topA.slice(1).forEach((r, k) => {
        const rh = 54 * sc, msz = 34 * sc;
        box(px, py, pw, rh, 14, 'rgba(255,255,255,0.055)');
        T(`#${k + 2}`, px + 12 * sc, py + 17 * sc, 14 * sc, `rgb(${acc})`, { bold: true });
        if (imgs['a' + r.name]) pic(imgs['a' + r.name], px + 42 * sc, py + 10 * sc, msz, msz, true); else initial(r.name, px + 42 * sc, py + 10 * sc, msz);
        const rx = px + 52 * sc + msz;
        T(r.name, rx, py + 9 * sc, 13.5 * sc, WHITE, { bold: true, maxW: pw - 135 * sc - msz });
        T(`${r.plays} plays`, px + pw - 12 * sc, py + 10 * sc, 12.5 * sc, `rgb(${acc2})`, { bold: true, right: true });
        const fw = pw - 66 * sc - msz;
        box(rx, py + 34 * sc, fw, 6 * sc, 3, 'rgba(255,255,255,0.09)');
        box(rx, py + 34 * sc, Math.max(6, fw * r.plays / maxP), 6 * sc, 3, `rgb(${acc})`);
        py += rh + 8 * sc;
      });
    }
  } else if (idx === 3) {
    T('Ritmo Mensual y Hábitos', px, py, 24 * sc, WHITE, { bold: true }); py += 32 * sc;
    T(`Tu mes más intenso: ${MONTHS_ES[d.bestMonth]} (${d.monthPlays[d.bestMonth]} escuchas)`, px, py, 12 * sc, `rgb(${acc2})`); py += 28 * sc;
    const ch = 154 * sc;
    box(px, py, pw, ch, 16, 'rgba(255,255,255,0.055)');
    const maxM = Math.max(1, ...d.monthPlays), slot = (pw - 28 * sc) / 12, maxBh = ch - 46 * sc, baseY = py + ch - 24 * sc;
    const MON = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
    d.monthPlays.forEach((cnt, m) => {
      const bx = px + 14 * sc + m * slot + slot * 0.18, bw = slot * 0.64;
      let bh = (cnt / maxM) * maxBh; if (cnt > 0 && bh < 5 * sc) bh = 5 * sc;
      box(bx, baseY - bh, bw, Math.max(bh, 2), 5, m === d.bestMonth && cnt > 0 ? `rgb(${acc2})` : `rgb(${acc})`);
      T(MON[m], bx + bw / 2, baseY + 4 * sc, 10 * sc, 'rgba(200,210,230,0.85)', { center: true });
    });
    py += ch + 16 * sc;
    [['DÍA DE LA SEMANA FAVORITO', `${WR_WDAY[d.bestWd]} (${d.weekdayPlays[d.bestWd]} plays)`],
     ['FRANJA HORARIA FAVORITA', WR_TOD[d.bestTod]],
     ['DÍA RÉCORD DE ESCUCHAS', d.bestDayPlays > 0 ? `${d.bestDay} (${d.bestDayPlays} plays)` : 'Sin registros']].forEach(([k, v]) => {
      const hh = 56 * sc;
      box(px, py, pw, hh, 14, 'rgba(255,255,255,0.055)');
      T(k, px + 14 * sc, py + 10 * sc, 10 * sc, `rgb(${acc})`, { bold: true });
      T(v, px + 14 * sc, py + 28 * sc, 15 * sc, WHITE, { bold: true, maxW: pw - 28 * sc });
      py += hh + 10 * sc;
    });
  } else if (idx === 4) {
    T('Inversión y Tesoros', px, py, 24 * sc, WHITE, { bold: true }); py += 32 * sc;
    T('Lo que creció tu colección este año.', px, py, 12 * sc, 'rgba(200,235,215,0.84)'); py += 28 * sc;
    const bw = (pw - 14 * sc) / 2, bh = 82 * sc;
    const kl = ['INVERSIÓN TOTAL', 'VINILOS AÑADIDOS', 'PRECIO MEDIO / LP', 'COSTE POR ESCUCHA'];
    const kv = [fmtMoney(d.totalSpent), `${d.boughtCount} (${fmtMoney(d.spentVinyls)})`, fmtMoney(d.avgPrice), fmtMoney(d.costPerPlay)];
    kl.forEach((l, i) => {
      const bx = px + (i % 2) * (bw + 14 * sc), by = py + Math.floor(i / 2) * (bh + 12 * sc);
      box(bx, by, bw, bh, 18, 'rgba(255,255,255,0.075)', `rgba(${acc},0.32)`);
      T(l, bx + 14 * sc, by + 12 * sc, 10 * sc, 'rgba(205,225,215,0.85)', { bold: true });
      T(kv[i], bx + 14 * sc, by + 34 * sc, 20 * sc, i % 2 === 0 ? `rgb(${acc})` : `rgb(${acc2})`, { bold: true, maxW: bw - 24 * sc });
    });
    py += 2 * bh + 22 * sc;
    T(`En equipo y agujas: ${fmtMoney(d.spentDevices + d.spentStylus)}`, px, py, 12 * sc, 'rgba(200,230,215,0.8)'); py += 24 * sc;
    if (d.bestVal) {
      const jh = 96 * sc, csz = 70 * sc;
      box(px, py, pw, jh, 20, 'rgba(255,255,255,0.08)', `rgb(${acc})`);
      pic(imgs['v' + d.bestVal.id], px + 12 * sc, py + 13 * sc, csz, csz, false);
      const tx = px + 24 * sc + csz, tw = pw - (36 * sc + csz);
      T('JOYA MÁS VALIOSA DEL AÑO', tx, py + 12 * sc, 10.5 * sc, `rgb(${acc})`, { bold: true });
      T(d.bestVal.title, tx, py + 30 * sc, 15 * sc, WHITE, { bold: true, maxW: tw });
      T(d.bestVal.artist || '-', tx, py + 50 * sc, 12 * sc, 'rgba(200,220,210,0.86)', { maxW: tw });
      T(fmtMoney(d.bestVal.price), tx, py + 68 * sc, 13.5 * sc, `rgb(${acc2})`, { bold: true });
    }
  } else {
    T('Tu Resumen Compartible', px, py, 22 * sc, WHITE, { bold: true }); py += 34 * sc;
    const csz = 132 * sc, v1 = d.topV[0] ? vOf(d.topV[0].id) : null;
    pic(d.topV[0] ? imgs['v' + d.topV[0].id] : null, (W - csz) / 2, py, csz, csz, false);
    py += csz + 18 * sc;
    const hw = (pw - 16 * sc) / 2;
    T('VINILO #1', px, py, 10 * sc, `rgb(${acc})`, { bold: true });
    T('ARTISTA #1', px + hw + 16 * sc, py, 10 * sc, `rgb(${acc2})`, { bold: true });
    py += 16 * sc;
    T(v1?.title || '-', px, py, 14.5 * sc, WHITE, { bold: true, maxW: hw });
    T(d.topA[0]?.name || '-', px + hw + 16 * sc, py, 14.5 * sc, WHITE, { bold: true, maxW: hw });
    py += 34 * sc;
    g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(px, py, pw, 1.5);
    py += 16 * sc;
    const sl = ['ESCUCHAS', 'TIEMPO TOTAL', 'MES TOP', 'INVERTIDO'];
    const sv = [String(d.totalPlays), wrFmtDur(d.totalMins), MONTHS_ES[d.bestMonth], fmtMoney(d.totalSpent)];
    sl.forEach((l, i) => {
      const sx = px + (i % 2) * (hw + 16 * sc), sy = py + Math.floor(i / 2) * (54 * sc);
      T(l, sx, sy, 10 * sc, 'rgba(180,185,205,0.85)', { bold: true });
      T(sv[i], sx, sy + 16 * sc, 18 * sc, i % 2 === 0 ? `rgb(${acc})` : `rgb(${acc2})`, { bold: true, maxW: hw });
    });
    py += 116 * sc;
    box(px, py, pw, 36 * sc, 14, `rgba(${acc},0.16)`);
    T(`Perfil: ${d.pTitle}`, W / 2, py + 9 * sc, 13.5 * sc, WHITE, { bold: true, center: true });
  }

  T(`vinyl-vault · ${d.year}`, px, H - 26 * sc, 10.5 * sc, 'rgba(255,255,255,0.45)');
  return c;
}

async function wrExportPng(d, idx) {
  let canvas = await wrBuildCanvas(d, idx, true);
  let url;
  try { url = canvas.toDataURL('image/png'); }
  catch (_) { canvas = await wrBuildCanvas(d, idx, false); url = canvas.toDataURL('image/png'); }
  const a = document.createElement('a');
  a.download = `vinyl_wrapped_${d.year}_${idx + 1}.png`;
  a.href = url; a.click();
}

function openWrappedModal(year) {
  const d = wrComputeData(year);
  let listMode = 0; // 0 = slide, 1 = todos los vinilos, 2 = todos los artistas

  const render = () => {
    const idx = Math.min(Math.max(state.wrappedSlide, 0), WR_SLIDES - 1);
    const root = document.getElementById('modal-root');
    const themeIdx = listMode === 1 ? 1 : listMode === 2 ? 2 : idx;
    const tt = WR_THEMES[themeIdx];
    root.innerHTML = `<div class="modal-backdrop" id="md-bg">
      <div class="wr-modal">
        <button class="modal-close" id="wr-x" style="top:10px;right:10px">×</button>
        <div class="wr-bars">${Array.from({ length: WR_SLIDES }, (_, i) => `<div class="${i < idx ? 'done' : (i === idx ? 'done cur' : '')}" data-ws="${i}"></div>`).join('')}</div>
        <div class="wr-stage" id="wr-stage" style="background:linear-gradient(155deg,${tt.top},${tt.bot});--acc:rgb(${tt.acc});--acc2:rgb(${tt.acc2});--acc-rgb:${tt.acc};--acc2-rgb:${tt.acc2}">
          <div class="wr-orb o1"></div><div class="wr-orb o2"></div><div class="wr-ring"></div>
          <div class="wr-inner">
            <div class="wr-hdr"><span>VINYL WRAPPED ${year}</span><span>VINYL VAULT</span></div>
            ${listMode ? wrListHtml(d, listMode) : wrSlideHtml(d, idx)}
            <div class="wr-foot">vinyl-vault · ${year} · Datos congelados al 21 dic</div>
          </div>
        </div>
        <div class="wr-nav">
          <button id="wr-prev" class="btn btn-sm" style="${idx === 0 ? 'opacity:.45' : ''}">&lt; Anterior</button>
          <button id="wr-png" class="btn btn-sm btn-green">Descargar PNG</button>
          <button id="wr-next" class="btn btn-sm ${idx === WR_SLIDES - 1 ? 'btn-danger' : 'btn-primary'}">${idx === WR_SLIDES - 1 ? 'Cerrar' : 'Siguiente &gt;'}</button>
        </div>
      </div>
    </div>`;

    const go = (n) => { state.wrappedSlide = n; listMode = 0; render(); };
    document.getElementById('wr-x').onclick = closeModal;
    root.querySelectorAll('[data-ws]').forEach(el => el.onclick = () => go(Number(el.dataset.ws)));
    document.getElementById('wr-prev').onclick = () => { if (idx > 0) go(idx - 1); };
    document.getElementById('wr-next').onclick = () => { if (idx < WR_SLIDES - 1) go(idx + 1); else closeModal(); };
    const bAllV = document.getElementById('wr-all-v');
    if (bAllV) bAllV.onclick = () => { listMode = 1; render(); };
    const bAllA = document.getElementById('wr-all-a');
    if (bAllA) bAllA.onclick = () => { listMode = 2; render(); };
    const bBack = document.getElementById('wr-back');
    if (bBack) bBack.onclick = () => { listMode = 0; render(); };
    document.getElementById('wr-png').onclick = async () => {
      try { await wrExportPng(d, idx); showToast('Wrapped exportado como PNG'); }
      catch (e) { showToast('No se pudo exportar la imagen'); }
    };

    wrAnimateCounts(document.getElementById('wr-stage'));
    if (window.VVFx) VVFx.attach(document.getElementById('wr-stage'), 'panel-full');

    window.__wrKeyFn = (e) => {
      if (!document.getElementById('wr-stage')) { window.__wrKeyFn = null; return; }
      if (e.key === 'ArrowRight' && idx < WR_SLIDES - 1) go(idx + 1);
      else if (e.key === 'ArrowLeft' && idx > 0) go(idx - 1);
      else if (e.key === 'Escape') { if (listMode) { listMode = 0; render(); } else closeModal(); }
    };
  };

  if (!window.__wrKeyBound) {
    window.__wrKeyBound = true;
    document.addEventListener('keydown', (e) => { if (window.__wrKeyFn) window.__wrKeyFn(e); });
  }
  state.wrappedSlide = 0;
  render();
}

// Start the application once both app.js and pages.js are loaded
initAuth();
