# ⛵ Sunkenship — ¡A Flote Como Sea!

Un juego 3D cooperativo/solitario de supervivencia marítima estilo *friendslop* (con estética vibrante low-poly inspirada en *PEAK*) pensado para **jugarse directo en el navegador** desde GitHub Pages sin instalar nada.

> **Versión actual:** `v0.5 — Juice y Pulido Final` (**¡Roadmap completo!** 3 Barcos + 4 Zonas + Puerto/Tienda + Co-op P2P con Voz 3D + Cosméticos + Físicas cómicas + Accesibilidad).  
> Consulta la hoja de ruta completa en [`ROADMAP.md`](./ROADMAP.md).

## 🚀 Ejecutar en local

Necesitas [Node.js LTS](https://nodejs.org/) instalado.

```bash
npm install
npm run dev
```

Abre `http://localhost:5173` en tu navegador.

## 🏗️ Compilar para producción

```bash
npm run build
```

Los archivos listos para subir se generan en `dist/`.

## 🌐 Publicar gratis en GitHub Pages

El repositorio ya incluye el workflow `.github/workflows/deploy.yml` y `vite.config.ts` con `base: './'`.

1. Sube este proyecto a un repositorio de GitHub (rama `main`).
2. Ve a **Settings → Pages → Build and deployment → Source** y selecciona **GitHub Actions**.
3. En unos segundos tendrás tu enlace público listo para compartir con amigos.

## 🎮 Controles (v0.1)

| Tecla | Acción |
| :--- | :--- |
| `WASD` | Moverse / (En el timón: `A`/`D` para virar) |
| `Shift` | Correr |
| `Espacio` | Saltar (o subir si estás nadando en bodega) |
| `1` – `4` o Rueda | Elegir herramienta (`1` Martillo, `2` Palanca, `3` Brea, `4` Cubo) |
| `E` / `Click Izq.` | Usar herramienta / Interactuar / Coger tabla o carga |
| `Click Der.` | Lanzar objeto / Vaciar cubo / **Derramar charco de brea** (con Brea `[3]` equipada) |
| `Q` | Soltar suavemente el objeto cargado |
| `F` | (En el timón) Atar la cuerda del piloto automático (12s) |
| `G` | Lanzar salvavidas con cuerda para rescatar a un compañero en el mar |
| `V` | Dar empujón amistoso a un compañero (o hacer rodar a Coco en Solo) |
| `X` | Emote rápido sincronizado (baile, saludo, pánico, victoria) |
| `H` | Bocina pirata (*¡HOOOONK!*, asusta gaviotas y ratas) |
| `B` | Prismáticos antiniebla (no usable al timón: guía al timonel en bancos de niebla) |
| `L` | Encender / apagar la linterna frontal (si la compraste en el puerto) |
| `T` | Dar orden rápida (*ping*) a Coco, el grumete mono IA (Solo) |
| `M` | Mutear / activar el micrófono de voz de proximidad 3D |
| `Esc` / `P` | Pausar y abrir ajustes (calidad, daltonismo, subtítulos de sonido) |

## 🧰 Cómo mantener el barco a flote

1. **Grietas finas:** Equipa la **Brea (`3`)** y séllalas. Recarga en el **caldero caliente** de cubierta.
2. **Maderas podridas:** Arráncalas con la **Palanca (`2`)** (¡cuidado con el chorro a presión!), coge una **tabla** de las pilas o tírala por la trampilla de proa, colócala en el agujero y dale **3 golpes con el Martillo (`1`)**.
3. **Inundación:** Usa el **Cubo (`4`)** para sacar agua y tírala por la borda, o bombea con la **bomba de achique** en cubierta (golpéala si se atasca). Cierra la **puerta estanca** del mamparo central para aislar una bodega.
4. **Navegación:** Vigila los arrecifes por proa, gira el **timón** y ata la cuerda (`F`) si tienes que bajar corriendo a la bodega. Si la **vela** se rasga, repárala en la base del mástil.
5. **Carga:** Si el agua sube demasiado en la bodega, las 4 cajas de valor empezarán a flotar y estropearse. ¡Súbelas a cubierta seca!
