# Hoja de Ruta — Sunkenship (Filosofía Anti-Abandono)

> **Regla de oro:** Cada versión (`v0.1` → `v0.5`) es un **juego completo, jugable y compartible** con principio y fin. Nunca se empieza una función nueva hasta que la anterior se vea y se sienta divertida en el navegador.

¿Por qué funciona así? En proyectos grandes, es muy fácil perder la motivación si pasas semanas haciendo sistemas internos sin ver "el juego". Aquí, desde **v0.1**, ya ves el barco navegando, el sol, la tormenta, las manos reparando, el agua subiendo y el faro al final.

---

## v0.1 — "La Visión Jugable" *(Estado: Actual)*
**Meta:** Un *vertical slice* completo en solitario que demuestre el tono, la estética estilo *PEAK* y el núcleo divertido de caos marítimo.

- [x] **Entorno moderno:** TypeScript + Vite + Three.js listo para GitHub Pages (`base: './'`).
- [x] **Estética estilo PEAK:** Barco low-poly colorido, mar estilizado con crestas de espuma, cielo dinámico (sol → mar picada → tormenta con rayos y lluvia) y manos caricaturescas en primera persona.
- [x] **1 Barco completo de 2 cubiertas:** *La Goleta "Sin Remedio"* (Cubierta Principal + Puente + Bodega dividida en Proa y Popa con puerta estanca, escalera caminable y trampilla de carga).
- [x] **Mecánicas físicas en cadena:**
  - Grietas finas → calafatear con **brea caliente** (recargable en el caldero).
  - Maderas podridas → arrancar con **palanca** (con chorro de agua que te empuja) → poner **tabla** → **3 martillazos**.
  - **Agua por compartimentos** + puerta estanca que controla el flujo entre Proa y Popa.
  - **Cubo** para achicar manualmente + **bomba de achique** en cubierta (se atasca con algas).
  - **Timón** con arrecifes esquivables + **cuerda de piloto automático (`F`)** para cuando juegas solo.
  - **Vela** rasgable en cubierta que afecta a la velocidad del barco.
  - **4 cajas de carga física** que pierden valor si se mojan en la bodega (se pueden subir a cubierta seca y lanzar).
  - **Escora real** simulada con el truco del "barco estático, mundo en movimiento".
- [x] **Travesía completa de ~3 minutos** hasta la Isla del Faro (Victoria con rango `S/A/B/C` o Hundimiento).
- [x] **Audio 100% procedural** (Web Audio API) con filtro sumergido en la bodega.
- [x] **Arquitectura multiplayer-ready:** `SimEngine.ts` separado del renderizador para conectar red en v0.2 sin reescribir.

---

## v0.2 — "Mándales el Link" *(Estado: Actual)*
**Meta:** Pasar el enlace de GitHub Pages por Discord y jugar con 2–4 amigos sin instalar nada ni pagar servidores.

- [x] **Multijugador P2P gratuito (WebRTC)** con `@trystero-p2p/mqtt` (salas por código/URL `?sala=XXXX`).
- [x] **Host autoritativo:** Quien crea la sala corre `SimEngine.ts` con escalado cooperativo; el modo solo sigue siendo idéntico.
- [x] **Avatares 3D estilo PEAK** con chubasquero personalizable (5 colores), boca animada al hablar, herramientas/tablas/cajas visibles y etiquetas con icono de voz.
- [x] **Lanzamiento cooperativo:** Pasar tablas y carga por el aire o por la trampilla entre amigos sin duplicaciones.
- [x] **Chat de voz de proximidad 3D** (WebRTC + Web Audio HRTF) con **efecto burbujeo bajo el agua** y **amortiguación tras puerta estanca cerrada o entre cubiertas**, más tecla `[M]` para mutear.

---

## v0.3 — "Más Barcos, Más Caos" *(Estado: Actual)*
**Meta:** Dar variedad rejugable a cada sesión.

- [x] **3 barcos seleccionables:**
  1. *La Chalupa Podrida* (1 piso, muy ágil, perfecta para solo o dúos).
  2. *El Mercante* (2 cubiertas + **polea de carga** entre pisos).
  3. *El Vapor Herrumbroso* (3 pisos + **caldera de carbón**, tuberías de vapor y múltiples puertas estancas).
- [x] **Eventos aleatorios:** Olas gigantes que barren la cubierta, ratas que roen la pila de tablas, tentáculos de Kraken en cubierta e incendios en cubierta/caldera.
- [x] **Salvavidas con cuerda (`G`)** para rescatar a amigos que caigan al mar.

---

## v0.4 — "El Loop Adictivo" *(Estado: Actual)*
**Meta:** Que las sesiones se encadenen con riesgo/recompensa.

- [x] **Travesías multi-tramo:** 4 zonas encadenadas (Costa Tranquila → Arrecifes Rojos → Tormenta del Diablo → Aguas Abisales con bioluminiscencia).
- [x] **Puerto intermedio con tienda:** Comprar tablas reforzadas, brea extra (`6/6`), cubo XL, pistola de clavos neumática, linterna frontal (`[L]`) y café/sopa caliente.
- [x] **Bote salvavidas de emergencia:** Evacuar intentando meter la carga más valiosa antes de que el barco se hunda.
- [x] **Compañero IA opcional para Solo:** Coco, el grumete mono torpe al que das órdenes rápidas con *ping* (`[T]`: traer tabla, achicar, vigilar timón).

---

## v0.5 — "Juice y Pulido Final" *(Estado: Actual — ¡Roadmap Completo!)*
**Meta:** Dejar el juego redondo, memorable y listo para compartir con cualquiera.

- [x] **Físicas cómicas:** Derramar charcos de brea (`Click Der.` con brea) con patinazos, empujones amistosos (`[V]`), bocina pirata (`[H]`), confeti de puerto/victoria y mini-*ragdoll* de cámara y avatar al tropezar o recibir una ola gigante.
- [x] **Cosméticos absurdos y emotes:** 5 sombreros (gorro, capitán, cubo en la cabeza, pez, corona), 4 estilos de bigote/barba y emotes sincronizados (`[X]`: baile, saludo, pánico, victoria).
- [x] **Accesibilidad y rendimiento:** Calidad gráfica ajustable (`Alta`/`Media`/`Baja`), modo daltonismo de alto contraste, indicadores visuales de sonido (subtítulos fugaces) y diseño adaptable a pantallas pequeñas.

---

## Reglas para no abandonar el proyecto
1. **Sesiones cortas con meta visible:** Cada cambio debe poder probarse jugando en menos de 1 minuto.
2. **Nada de sobre-ingeniería:** Si un plano de agua con shader funciona y se ve genial, no hagas simulación de fluidos real.
3. **Primero divertido, luego grande:** No añadimos el tercer barco hasta que el primero dé risa con amigos en v0.2.
4. **Publicar pronto:** En cuanto v0.1 esté subida a GitHub Pages, mándasela a un amigo aunque sea en modo solo para que te dé feedback real.
