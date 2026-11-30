# cad.ricardosanjur.com — CAD Pro de Topografía (Civil Web)

Editor CAD Web avanzado de topografía estilo **AutoCAD Civil 3D**, construido sobre **MLightCAD** (`@mlightcad/cad-viewer` + LibreDWG WASM) con Vue 3 + Vite + TypeScript, integrado bidireccionalmente con **[calculos.ricardosanjur.com](https://calculos.ricardosanjur.com/)**.

## Funcionalidades (Fases 1 a 4 — Suite Civil 3D Web Completa)

- **Motor CAD Nativo en el Navegador (WebGL + WASM)**:
  - Abre archivos **`.DWG`** (vía LibreDWG WebAssembly) y **`.DXF`** directamente en el navegador sin subir archivos a ningún servidor.
  - Barra de herramientas, menú Ribbon de dibujo/modificación, línea de comandos tipo AutoCAD, capas, mediciones, búsqueda de texto y temas oscuros.
- **Interfaz Civil 3D para Topografía**:
  - **Ribbon Superior de Topografía y Catastro ANATI**: abrir DWG/DXF, importar puntos CSV/TXT, Demo UTM 17N de Chiriquí, gestión de Grupos de Puntos, controles **Rumbos**, **Cuadro** y **Loteo**, control de etiquetas (`#`, `Z`, `Desc`), zoom y exportación.
  - **Toolspace Lateral (Prospector)**:
    - **Grupos de Puntos filtrables**: crea grupos por **código/descripción** (soporta comodines como `MOJ*`), **rango numérico** (`1-15, 20`) o **selección manual**; orden de prioridad estilo Civil 3D; botón 👁️ para encender/apagar grupos completos al instante y 🎯 para aislar un grupo.
    - **Puntos COGO**: tabla buscable, filtro por grupo, clic para enfocar en el CAD, alta manual y selección múltiple para crear grupos o polígonos de lindero.
    - **Catastro ANATI (Fase 2)**:
      - Adopta el polígono activo desde los mojones, cualquier **Grupo de Puntos**, o **cualquier polilínea seleccionada/dibujada en el plano CAD** (`POLIGONO`).
      - Muestra área oficial ANATI (`X HAS + XXXX.XX m²`), `m²`, hectáreas, perímetro y sentido (CW/CCW) en vivo.
      - **Rumbos y Distancias (`RUMBOS`)**: acota automáticamente cada lado del polígono con rumbo DMS (`0"` ANATI o `0.1"`) y distancia en metros siempre legibles (orientación upright) + bloque de área y perímetro en el centroide (`TOPO_RUMBOS_DIST`, `TOPO_AREA_CENTRO`).
      - **Cuadro de Datos de Campo ANATI (`CUADRO`)**: inserta el cuadro vectorial completo (`EST.`, `P.V.`, `RUMBO`, `DIST (m)`, `NORTE (Y)`, `ESTE (X)`, columna opcional `AZIMUT` y resumen de área/perímetro) en `TOPO_CUADRO_DATOS` / `TOPO_CUADRO_TEXTO`, con ubicación automática o **clic interactivo en el CAD**, más copia directa en CSV/Excel.
      - **Loteo y Segregación (`LOTE`)**: divide un polígono en **N lotes de área igual (2–20)** o **segrega un área exacta en `m²` + Resto Libre** a lo largo de cualquier azimut (o paralelo/perpendicular al frente), genera las capas `TOPO_LOTES` / `TOPO_LOTES_LBL`, permite emitir el Cuadro ANATI por lote individual y promocionar los **mojones de corte** a Puntos COGO en 1 clic.
    - **Superficies TIN y Curvas de Nivel (Fase 3)**:
      - Triangulación **Delaunay** (Bowyer-Watson con traslado al origen para precisión submilimétrica en UTM) construida desde **Puntos visibles**, **Todos los puntos** o cualquier **Grupo de Puntos** (ej. `Terreno Natural (TN)`).
      - Filtros estilo Civil 3D: **lado máximo de triángulo** y **recorte al polígono de lindero**.
      - **Curvas de Nivel Maestras y Secundarias** encadenadas en polilíneas continuas con suavizado opcional Chaikin y etiquetas rotadas de cota (`TOPO_TIN`, `TOPO_CURVAS_MENOR`, `TOPO_CURVAS_MAYOR`, `TOPO_CURVAS_LBL`).
      - **Análisis 3D y Consulta de Cota (`COTA`)**: área 2D/3D, pendientes media/máxima (`%`), y herramienta interactiva para hacer clic en el CAD e interpolar cota baricéntrica `Z` y pendiente en cualquier punto del terreno (`TOPO_COTAS_INTERP`).
      - Exportación DXF AC1015 **3D real**: malla TIN como entidades **`3DFACE`** y curvas de nivel como **`LWPOLYLINE` con cota `Z` real (código 38)**.
    - **Alineamientos, Perfiles Longitudinales y Volúmenes (Fase 4)**:
      - **Alineamiento Horizontal (`EJE`)**: desde puntos código `EJE*`, cualquier Grupo de Puntos o polilínea CAD seleccionada, con abscisado estándar MOP (`0+000`, `0+020`...) en capas `TOPO_EJE` / `TOPO_EJE_EST`.
      - **Perfil Longitudinal (`PERFIL`)**: muestrea Terreno Natural (TN) sobre la superficie TIN, diseña rasante editable (inicio/fin/% pendiente), muestra gráfico SVG interactivo con zonas de corte/relleno, exporta a CSV (Excel) y dibuja el perfil vectorial completo en el plano CAD y DXF (`TOPO_PERFIL`, `TOPO_PERFIL_TN`, `TOPO_PERFIL_RAS`).
      - **Volúmenes Corte / Relleno (`VOLUMEN`)**: cubicación analítica exacta sobre la superficie TIN para **Plataformas horizontales o inclinadas** con cálculo automático de **Cota de Balance (Corte = Relleno)** y mapa de corte/relleno (`TOPO_VOL_CORTE`, `TOPO_VOL_RELLENO`), además de **Corredor Vial por Secciones Transversales** (Método de Áreas Medias con ancho de calzada y taludes).
      - **Proyectos Locales y Nube Cloudflare (`PROYECTOS`)**: guardado múltiple en navegador, exportación/importación `.cadpro.json` y sincronización nativa en la nube mediante **Cloudflare Pages Functions** (`functions/api/`), **Cloudflare Zero Trust Access** (usuarios sin contraseñas) y **Cloudflare R2** (`PROJECTS_BUCKET`, 10 GB gratis). *(También incluye `vps-api/` opcional por si el proyecto escala a un VPS Contabo en el futuro).*
    - **Capas CAD**: vista y encendido/apagado en vivo de todas las capas del DWG/DXF y capas `TOPO_*`.
- **Comandos de Topografía en la Línea de Comandos CAD**:
  - `IMPORTPTS` (alias `IP`, `IMP`) — Abrir importador CSV/TXT (`PENZD`, `PNEZD`, `ENZ`, `NEZ`, `EN`, `NE`).
  - `PTGROUP` (alias `PG`, `GRUPOS`) — Crear nuevo Grupo de Puntos.
  - `RUMBOS` (alias `RB`, `ACOTAR`, `ANOTAR`) — Acotar rumbos, distancias y área ANATI sobre el polígono.
  - `CUADRO` (alias `CD`, `TABLA`, `DATOS`) — Insertar Cuadro de Datos de Campo ANATI en el plano CAD.
  - `LOTE` (alias `LOTES`, `DIVIDIR`, `SEGREGAR`) — Subdividir en lotes iguales o segregar área exacta.
  - `POLIGONO` (alias `POL`, `LINDERO`) — Adoptar la polilínea seleccionada del plano CAD como polígono catastral.
  - `TIN` (alias `SUPERFICIE`, `SURF`, `DELAUNAY`) — Generar/alternar Superficie TIN Delaunay 3D.
  - `CURVAS` (alias `CN`, `CONTOURS`, `NIVEL`) — Generar/alternar Curvas de Nivel Maestras y Secundarias.
  - `COTA` (alias `SPOT`, `ELEV`) — Interpolar cota Z y pendiente `%` haciendo clic sobre la superficie TIN.
  - `EJE` (alias `ALINEAMIENTO`, `ALIGN`, `ABSCISAS`) — Generar/alternar Alineamiento Horizontal con abscisado `0+000`.
  - `PERFIL` (alias `PROFILE`, `RASANTE`) — Abrir visor de Perfil Longitudinal TN vs Rasante.
  - `VOLUMEN` (alias `VOL`, `TERRACERIA`, `CUBICACION`) — Calcular Volúmenes Corte/Relleno y mapa sobre TIN.
  - `PROYECTOS` (alias `GUARDAR`, `NUBE`, `CLOUD`) — Abrir Gestor de Proyectos Locales y Nube VPS Contabo.
  - `ZOOMPTS` (alias `ZP`) — Acercar a los puntos COGO visibles.
  - `EXPORTDXF` (alias `EXD`) — Exportar todo el proyecto (puntos, ANATI, TIN `3DFACE`, curvas 3D, eje, perfil y volúmenes) a AutoCAD DXF `AC1015`.
  - `TOPODEMO` (alias `TD`) — Cargar levantamiento de muestra UTM 17N Chiriquí (36 puntos).
- **Puente Bidireccional con `calculos.ricardosanjur.com`**:
  - Recibe polígonos y coordenadas vía enlace comprimido `#p=...` al pulsar **⚡ CAD Pro** en `calculos.ricardosanjur.com`.
  - Envía polígonos/mojones de regreso con el botón **⚡ ANATI** para generar la hoja catastral ANATI con fondo IGN 1:25,000.

## Desarrollo Local

```bash
npm install
npm run dev
```

Abre `http://localhost:5175/` en tu navegador. Los workers de MLightCAD (`mtext-renderer-worker.js`, `libredwg-parser-worker.js`, `libredwg-web.wasm`) se copian automáticamente a `public/assets/` mediante `scripts/sync-workers.mjs` en `postinstall`, `predev` y `prebuild`.

## Despliegue en Cloudflare Pages + Zero Trust + R2 (`cad.ricardosanjur.com`)

1. Conecta el repositorio `rsanjur03/cad-ricardosanjur` en **Cloudflare Pages**:
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
   - **Environment variable**: `NODE_VERSION = 22`
2. Asigna el dominio personalizado **`cad.ricardosanjur.com`** en *Custom domains*.
3. **Almacenamiento en la nube con Cloudflare R2** (10 GB/mes gratis):
   - En Cloudflare Dashboard → **R2 Object Storage** → crea el bucket `cad-ricardosanjur-projects`.
   - En tu proyecto Pages → **Settings → Bindings → Add → R2 bucket**:
     - **Variable name**: `PROJECTS_BUCKET`
     - **R2 bucket**: `cad-ricardosanjur-projects`
   - Haz un redeploy para que las **Pages Functions** (`functions/api/me.ts`, `functions/api/projects/index.ts`, `functions/api/projects/[id].ts`) tomen el binding.
4. **Usuarios con Cloudflare Zero Trust Access** (hasta 50 usuarios gratis):
   - En **Zero Trust → Access → Applications → Add an application → Self-hosted**:
     - **Domain**: `cad.ricardosanjur.com` (puedes proteger todo el sitio o solo el path `/api/*` si quieres dejar el editor público y exigir sesión solo al sincronizar en la nube).
     - **Policy**: `Allow` → *Emails* (agrega los correos autorizados; pueden iniciar sesión con código OTP al correo o Google).
   - *(Opcional recomendado para máxima seguridad)*: copia tu **Team Domain** (ej. `ricardosanjur.cloudflareaccess.com`) y el **Application Audience (AUD) Tag** de la app Access y agrégalos como variables de entorno `CF_ACCESS_TEAM_DOMAIN` y `CF_ACCESS_AUD` en Pages → **Settings → Environment variables** para verificación criptográfica RS256 de cada JWT.

## Hoja de Ruta

- **Fase 1 (Completada)**: Visor/Editor DWG/DXF + UI Civil 3D + Puntos COGO y Grupos de Puntos + Exportación DXF AC1015 + Puente `calculos.ricardosanjur.com`.
- **Fase 2 (Completada)**: Herramientas Catastrales ANATI en el CAD (`RUMBOS`, `CUADRO`, `LOTE`, `POLIGONO`) + Tab Catastro en Toolspace + Exportación DXF AC1015 de rumbos, cuadro vectorial y lotes.
- **Fase 3 (Completada)**: Superficies TIN (Delaunay), Curvas de Nivel suavizadas, análisis de pendientes, consulta interactiva `COTA` y exportación DXF 3D (`3DFACE` + `LWPOLYLINE` elevadas).
- **Fase 4 (Completada)**: Alineamientos (`EJE`), Perfiles Longitudinales (`PERFIL` SVG + CAD + DXF), Volúmenes Corte/Relleno + Cota de Balance (`VOLUMEN`), Gestor de Proyectos Locales / `.cadpro.json` y **Nube Serverless 100% Cloudflare (Pages Functions + Zero Trust Access + R2)**.
