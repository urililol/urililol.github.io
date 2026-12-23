(function () {
  if (document.getElementById("urililol-navbar-host")) return;

  // ================= ANALÍTICA DE TRÁFICO (UMAMI) =================
  const UMAMI_WEBSITE_ID = "99bfdc87-b96b-42ef-92e3-55b70a1d579a";
  if (
    UMAMI_WEBSITE_ID &&
    !UMAMI_WEBSITE_ID.includes("PEGA-AQUI") &&
    !document.querySelector('script[data-website-id]')
  ) {
    const analytics = document.createElement("script");
    analytics.defer = true;
    analytics.src = "https://cloud.umami.is/script.js";
    analytics.setAttribute("data-website-id", UMAMI_WEBSITE_ID);
    document.head.appendChild(analytics);

    // Cuenta automáticamente cuántas veces descargan tus .exe
    document.addEventListener("click", (e) => {
      const link = e.target.closest("a[download], a[href$='.exe']");
      if (link && window.umami) {
        window.umami.track("descarga-exe", { archivo: link.getAttribute("href") });
      }
    });
  }

  const currentScript = document.currentScript;
  const customTitle = currentScript?.getAttribute("data-title");
  const isOverlay = currentScript?.getAttribute("data-overlay") === "true";
  const startFixed = currentScript?.getAttribute("data-fixed") === "true";
  const openAttr = currentScript?.getAttribute("data-open");

  // Cargar fuente Space Grotesk + Plus Jakarta Sans si la app no la tiene
  if (!document.querySelector('link[href*="Space+Grotesk"]')) {
    const fontLink = document.createElement("link");
    fontLink.rel = "stylesheet";
    fontLink.href =
      "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700&family=Space+Grotesk:wght@700&display=swap";
    document.head.appendChild(fontLink);
  }

  function mountNavbar() {
    const path = window.location.pathname;
    const isHome = path === "/" || path === "/index.html";
    const appTitle = customTitle || document.title || "App";
    // Grande en la pantalla principal; plegada (uri ▾) por defecto dentro de las apps
    const startOpen = openAttr !== null && openAttr !== undefined ? openAttr === "true" : isHome;

    const savedTheme =
      localStorage.getItem("theme") ||
      (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

    let isFixed = startFixed;

    const host = document.createElement("div");
    host.id = "urililol-navbar-host";
    host.style.cssText =
      `position:${isFixed ? "fixed" : "absolute"};top:0;left:0;right:0;z-index:2147483647;pointer-events:none;`;

    const shadow = host.attachShadow({ mode: "open" });

    shadow.innerHTML = `
      <style>
        :host {
          --nav-bg: rgba(255, 255, 255, 0.88);
          --nav-border: rgba(229, 231, 235, 0.92);
          --nav-text: #111827;
          --nav-muted: #6b7280;
          --nav-btn-bg: #f3f4f6;
          --nav-btn-hover: #e5e7eb;
          --nav-accent-bg: #eef2ff;
          --nav-accent-text: #4338ca;
          --nav-shadow: 0 4px 20px rgba(17, 24, 39, 0.08);
        }

        .wrap.dark {
          --nav-bg: rgba(13, 16, 23, 0.88);
          --nav-border: rgba(37, 43, 59, 0.95);
          --nav-text: #f3f4f6;
          --nav-muted: #9ca3af;
          --nav-btn-bg: #1c2231;
          --nav-btn-hover: #283044;
          --nav-accent-bg: #1e2438;
          --nav-accent-text: #a5b4fc;
          --nav-shadow: 0 4px 20px rgba(0, 0, 0, 0.45);
        }

        * {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
        }

        .wrap {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
          pointer-events: none;
        }

        .bar {
          height: 54px;
          padding: 0 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          pointer-events: auto;
          background: var(--nav-bg);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
          border-bottom: 1px solid var(--nav-border);
          box-shadow: var(--nav-shadow);
          transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease;
        }

        .wrap.collapsed .bar {
          transform: translateY(-100%);
          opacity: 0;
          pointer-events: none;
        }

        .left {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }

        .brand {
          font-family: 'Space Grotesk', system-ui, sans-serif;
          font-size: 1.45rem;
          font-weight: 700;
          letter-spacing: -0.04em;
          text-decoration: none;
          background: linear-gradient(135deg, #6366f1 0%, #ec4899 50%, #f59e0b 100%);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          display: inline-flex;
          align-items: center;
          flex-shrink: 0;
          transition: transform 0.18s ease;
        }

        .brand:hover {
          transform: scale(1.04);
        }

        .sep {
          color: var(--nav-muted);
          opacity: 0.45;
          font-weight: 600;
          user-select: none;
        }

        .app-name {
          font-size: 0.9rem;
          font-weight: 600;
          color: var(--nav-muted);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          max-width: 260px;
        }

        .pill-tag {
          font-size: 0.76rem;
          font-weight: 700;
          padding: 4px 10px;
          border-radius: 999px;
          background: var(--nav-accent-bg);
          color: var(--nav-accent-text);
          white-space: nowrap;
        }

        .right {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-shrink: 0;
        }

        .btn {
          appearance: none;
          border: 1px solid var(--nav-border);
          background: var(--nav-btn-bg);
          color: var(--nav-text);
          font-family: inherit;
          font-size: 0.84rem;
          font-weight: 600;
          padding: 7px 12px;
          border-radius: 10px;
          cursor: pointer;
          text-decoration: none;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          transition: background 0.15s ease, transform 0.15s ease, border-color 0.15s ease;
          white-space: nowrap;
        }

        .btn:hover {
          background: var(--nav-btn-hover);
          transform: translateY(-1px);
        }

        .btn.active {
          background: var(--nav-accent-bg);
          color: var(--nav-accent-text);
          border-color: #6366f1;
        }

        .btn-home {
          background: var(--nav-accent-bg);
          color: var(--nav-accent-text);
          border-color: transparent;
        }

        .btn-home:hover {
          background: #6366f1;
          color: #ffffff;
        }

        .btn-icon {
          padding: 7px 10px;
        }

        /* Mini pastilla plegada por defecto */
        .restore-pill {
          position: absolute;
          top: 12px;
          left: 14px;
          pointer-events: auto;
          background: var(--nav-bg);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          border: 1px solid var(--nav-border);
          border-radius: 999px;
          padding: 4px 6px 4px 13px;
          display: none;
          align-items: center;
          gap: 6px;
          box-shadow: var(--nav-shadow);
          transition: border-color 0.18s ease, transform 0.18s ease;
        }

        .restore-pill:hover {
          border-color: #6366f1;
        }

        .restore-brand {
          font-family: 'Space Grotesk', system-ui, sans-serif;
          font-weight: 700;
          font-size: 1rem;
          letter-spacing: -0.04em;
          text-decoration: none;
          background: linear-gradient(135deg, #6366f1 0%, #ec4899 50%, #f59e0b 100%);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
        }

        .restore-arrow {
          appearance: none;
          border: none;
          background: var(--nav-btn-bg);
          color: var(--nav-text);
          width: 26px;
          height: 26px;
          border-radius: 999px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          font-size: 0.8rem;
          transition: background 0.15s ease, transform 0.15s ease;
        }

        .restore-arrow:hover {
          background: var(--nav-btn-hover);
          transform: translateY(1px);
        }

        .wrap.collapsed .restore-pill {
          display: inline-flex;
        }

        @media (max-width: 600px) {
          .bar { padding: 0 12px; }
          .sep, .app-name, .pill-tag, .label-hide-sm { display: none; }
        }
      </style>

      <div class="wrap ${savedTheme === "dark" ? "dark" : ""} ${startOpen ? "" : "collapsed"}" id="wrap">
        <nav class="bar">
          <div class="left">
            <a class="brand" href="/" title="Volver al menú principal">uri</a>
            ${
              isHome
                ? `<span class="pill-tag">✨ Biblioteca apps</span>`
                : `<span class="sep">/</span><span class="app-name" id="appName"></span>`
            }
          </div>

          <div class="right">
            ${
              isHome
                ? ""
                : `<a class="btn btn-home" href="/">← <span class="label-hide-sm">Todas las apps</span></a>`
            }
            <button class="btn" id="shareBtn" title="Copiar enlace">
              <span>🔗</span><span class="label-hide-sm" id="shareLabel">Compartir</span>
            </button>
            <button class="btn btn-icon" id="pinBtn" title="Fijar barra al hacer scroll">📌</button>
            <button class="btn btn-icon" id="fsBtn" title="Pantalla completa">⛶</button>
            <button class="btn btn-icon" id="collapseBtn" title="Plegar barra">▲</button>
          </div>
        </nav>

        <div class="restore-pill" id="restorePill">
          <a class="restore-brand" href="/" title="Volver al menú principal">uri</a>
          <button class="restore-arrow" id="restoreBtn" type="button" title="Desplegar barra">▾</button>
        </div>
      </div>
    `;

    const wrap = shadow.getElementById("wrap");
    const appNameEl = shadow.getElementById("appName");
    if (appNameEl) appNameEl.textContent = appTitle;

    const prevPaddingTop = document.body.style.paddingTop;
    function setSpacing(active) {
      if (isOverlay) return;
      document.body.style.paddingTop = active ? "54px" : prevPaddingTop;
    }
    setSpacing(startOpen);

    const pinBtn = shadow.getElementById("pinBtn");
    function updatePin() {
      host.style.position = isFixed ? "fixed" : "absolute";
      pinBtn.classList.toggle("active", isFixed);
      pinBtn.title = isFixed
        ? "Desfijar barra (se queda solo arriba)"
        : "Fijar barra al hacer scroll";
    }
    updatePin();

    pinBtn.addEventListener("click", () => {
      isFixed = !isFixed;
      updatePin();
    });

    shadow.getElementById("collapseBtn").addEventListener("click", () => {
      wrap.classList.add("collapsed");
      setSpacing(false);
    });
    shadow.getElementById("restoreBtn").addEventListener("click", () => {
      wrap.classList.remove("collapsed");
      setSpacing(true);
    });

    const shareBtn = shadow.getElementById("shareBtn");
    const shareLabel = shadow.getElementById("shareLabel");
    shareBtn.addEventListener("click", async () => {
      const url = window.location.href;
      try {
        if (navigator.share) {
          await navigator.share({ title: appTitle, url });
          return;
        }
        await navigator.clipboard.writeText(url);
        shareLabel.textContent = "¡Copiado!";
        setTimeout(() => (shareLabel.textContent = "Compartir"), 1800);
      } catch {
        prompt("Copia este enlace:", url);
      }
    });

    const fsBtn = shadow.getElementById("fsBtn");
    if (!document.fullscreenEnabled) {
      fsBtn.style.display = "none";
    } else {
      fsBtn.addEventListener("click", () => {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        } else {
          document.exitFullscreen().catch(() => {});
        }
      });
    }

    const observer = new MutationObserver(() => {
      const theme = document.documentElement.getAttribute("data-theme");
      if (theme === "dark") wrap.classList.add("dark");
      if (theme === "light") wrap.classList.remove("dark");
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    document.body.appendChild(host);
  }

  if (document.body) {
    mountNavbar();
  } else {
    document.addEventListener("DOMContentLoaded", mountNavbar);
  }
})();
