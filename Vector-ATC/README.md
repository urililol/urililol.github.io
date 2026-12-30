# VECTOR ATC — Radar Control & Airport Builder

**VECTOR ATC** es un simulador de control de tráfico aéreo (ATC) y construcción aeroportuaria en el navegador construido con **TypeScript + Vite + HTML5 Canvas 2D** (sin motores pesados ni dependencias de runtime).

Combina el control radar de precisión inspirado en *Endless ATC* con diseño de procedimientos TMA, meteorología dinámica, un constructor físico de aeropuertos y un sistema de progresión por tiers inspirado en *Rail Route*.

---

## 3 Modos Completos e Independientes

| Modo | Identidad | Qué incluye |
| :--- | :--- | :--- |
| **🎯 Control Clásico** | *Endless ATC puro* | Radar CRT verde clásico, **todas las pistas reales o importadas**, ILS CAT III, STARs, SIDs y Holds desde el segundo 1. Sin dinero ni menús de gestión: compite por **Score, Skill y Récord Personal** por aeropuerto. |
| **📐 Modo Simple** | *Arquitecto TMA* | Enfocado al diseño del espacio aéreo: Radar 38 NM, SSR, STCA, **waypoints propios ilimitados**, editor **STAR/SID**, Holds e **ILS CAT I** listos desde el inicio. Amplía con compra directa en **EXPANSIÓN (€)** (ILS CAT II/III, 2º aeropuerto, Heavy, automatización) y añade hasta **4 pistas independientes sin cruces** en el ángulo que elijas. |
| **✈ Modo Avanzado** | *Airport Tycoon* | Empieza desde cero (1 pista visual sin ILS + 1 stand `S1`, sin waypoints) y desbloquea **28 mejoras en 4 Tiers** (Puntos Verdes 🟢 y Rojos 🔴 con hitos de nivel). Pulsa **`G`** para abrir la **Vista de Aeropuerto** y construir terminales con fingers telescópicos, stands (`L/M/H`), taxiways con anchura y sentido único (`→`), rutas de rodaje personalizadas y pistas cruzadas con rodaje automático. |

---

## Características Destacadas

- **3 Mapas Reales + Importador de Endless ATC (`.txt`)**:
  - **LEBL** — Barcelona-El Prat (río Llobregat, Collserola, zona protegida La Ricarda y costa mediterránea).
  - **LEMD** — Adolfo Suárez Madrid-Barajas (elevación 2.000 ft, Sierra de Guadarrama y río Jarama).
  - **LEPA** — Palma de Mallorca (espacio insular y Serra de Tramuntana).
  - **Importador `.txt` de Endless ATC**: sube o pega cualquier aeropuerto personalizado (`[airspace]`, `[airport1]`, `beacons`, `runways`, `[approach*]`, `[departure*]`, `[area*]`) o prueba el mapa real de **Niza (`LFMN`)** incluido.
- **Dinámicas de Turno Interconectadas**:
  - **🌪 Estela Turbulenta ICAO**: matriz real líder→seguidor (`HEAVY → LIGHT 6 NM`, `HEAVY → MEDIUM 5 NM`, `HEAVY → HEAVY 4 NM`) con vórtices visibles detrás de cada Heavy y alerta temprana antes del conflicto STCA.
  - **💨 Viento Dinámico y Bono de Pista Óptima**: brújula de viento viva en pantalla, **+15% bono** aterrizando viento en cara y aviso interactivo de **Viento en Cola** con inversión rápida (`FLIP`).
  - **🔥 Combo de Secuenciación (`×1.0 → ×2.5`)**: encadena llegadas limpias en el *sweet spot* de separación para multiplicar tus ingresos y puntuación (y ganar puntos 🔴 extra).
  - **📡 Secuenciador AMAN & Monitor PiP "Torre en Vivo"**: barra de llegadas ordenadas por ETA con alertas de estela + monitor de plataforma en vivo desde la vista radar en Modo Avanzado.
  - **⚡ Hora Punta, Emergencias y Micro-Eventos**: oleadas de tráfico (+30% € / ×1.5 Score), vuelos `🚑 MEDEVAC` / `⛽ LOW FUEL` / `👑 VIP`, inspecciones **FOD** en pista y ráfagas cruzadas.
  - **🏆 Objetivos de Turno y Coach Contextual**: contratos progresivos y consejos inteligentes no intrusivos.
- **Meteorología Dinámica y Desvíos**: viento variable, inversión rápida de cabeceras, presets de roles de pista (`MIX` / `ARR` / `DEP` / `OFF`), bancos de niebla con mínimos RVR por categoría ILS (Visual / CAT I / CAT II / CAT III), tormentas convectivas CB con relámpagos y aeropuertos secundarios para desvíos.
- **Audio VHF, Ambiente de Sala Radar & Voz de Pilotos**: efectos sintetizados por Web Audio API (squelch VHF, chillido de neumáticos al tocar pista, acorde de combo, zumbido ambiental 58 Hz opcional `🎧`) y colaciones habladas en español (Web Speech API).
- **Guardado Automático**: persistencia en `localStorage` cada 30 s + guardado manual (`Ctrl+S`) y récords personales por mapa.

---

## Controles y Consola ATC

### Interacción directa en radar
- **Clic** en un avión para seleccionarlo y ajustar Altitud / Velocidad / Rumbo en el panel MCP izquierdo (rueda del ratón o botones).
- **Arrastrar** desde un avión: vectoriza rumbo en tiempo real; suelta sobre un **waypoint** para `DCT` o sobre una **pista / localizador** para autorizar `ILS` al instante.
- **Doble clic** en una llegada para autorizar aproximación `ILS`/`VIS`.
- **Clic derecho** para desplazar el mapa o cancelar la herramienta activa.

### Consola de comandos rápida (`ATC >`)
```text
IBE3412 H 245 A 3000 S 180 ILS 24R
VLG881 DCT MATAR A 5000
RYR420 HOLD LESBA
DLH112 STAR MATAR1A
NOILS
DIV
FLIP
T
```

### Atajos de teclado
- `Tab` / `Shift+Tab`: ciclar aviones (prioriza alertas STCA y emergencias)
- `↑` / `↓`: altitud ±1000 ft (`Shift` ±500 ft) · `←` / `→`: rumbo ±5° (`Shift` ±1°) · `[` / `]`: velocidad ±10 kt
- `I`: ILS/VIS · `Enter`: confirmar orden · `T`: autorizar despegue · `C`: centrar avión · `F`: encuadrar TMA
- `G`: alternar Vista Aeropuerto / Radar (Modo Avanzado) · `M`: Mejoras / Expansión · `R`: Rutas / WP / Pistas
- `Q` / `E`: girar pista/terminal/aeropuerto · `Espacio`: pausa · `1` / `2` / `4`: velocidad · `Ctrl+S`: guardar

---

## Instalación y Desarrollo Local

Requiere **Node.js 18+**.

```bash
# Instalar dependencias
npm install

# Ejecutar servidor de desarrollo
npm run dev

# Comprobar tipos TypeScript
npm run typecheck

# Compilar build de producción (dist/)
npm run build

# Previsualizar build de producción
npm run preview
```

---

## Estructura del Proyecto

```text
src/
├── audio/           # Síntesis de audio ATC (Web Audio) y voz de pilotos (Web Speech)
├── ground/          # Grafo de taxiways, stands, terminales, pathfinding A* y pistas físicas
├── maps/            # Mapas reales (LEBL, LEMD, LEPA) + parser/storage de Endless ATC (.txt)
├── render/          # Motor HTML5 Canvas 2D (radar multi-tema, LOD superficie, clima, popups)
├── sim/             # Motor de física de vuelo, IA tierra, clima, economía, 4-Tier tech tree y saves
├── ui/              # Modal Rail Route / Expansión Simple, editor SID/STAR y constructor tierra
├── main.ts          # Controlador de HUD, MCP, atajos y bucle de animación
├── style.css        # Diseño visual responsive
└── types.ts         # Tipos TypeScript compartidos
```

---

## Licencia

Distribuido bajo licencia [MIT](LICENSE).
