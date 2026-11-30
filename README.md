# cad.ricardosanjur.com — CAD Pro de Topografía (Civil Web)

Editor CAD Web avanzado de topografía estilo **AutoCAD Civil 3D**, construido sobre **MLightCAD** (`@mlightcad/cad-viewer` + LibreDWG WASM) con Vue 3 + Vite + TypeScript, integrado bidireccionalmente con **[calculos.ricardosanjur.com](https://calculos.ricardosanjur.com/)**.

## Funcionalidades (Fase 1 + Fase 2 Catastro ANATI)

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
    - **Capas CAD**: vista y encendido/apagado en vivo de todas las capas del DWG/DXF y capas `TOPO_*`.
- **Comandos de Topografía en la Línea de Comandos CAD**:
  - `IMPORTPTS` (alias `IP`, `IMP`) — Abrir importador CSV/TXT (`PENZD`, `PNEZD`, `ENZ`, `NEZ`, `EN`, `NE`).
  - `PTGROUP` (alias `PG`, `GRUPOS`) — Crear nuevo Grupo de Puntos.
  - `RUMBOS` (alias `RB`, `ACOTAR`, `ANOTAR`) — Acotar rumbos, distancias y área ANATI sobre el polígono.
  - `CUADRO` (alias `CD`, `TABLA`, `DATOS`) — Insertar Cuadro de Datos de Campo ANATI en el plano CAD.
  - `LOTE` (alias `LOTES`, `DIVIDIR`, `SEGREGAR`) — Subdividir en lotes iguales o segregar área exacta.
  - `POLIGONO` (alias `POL`, `LINDERO`) — Adoptar la polilínea seleccionada del plano CAD como polígono catastral.
  - `ZOOMPTS` (alias `ZP`) — Acercar a los puntos COGO visibles.
  - `EXPORTDXF` (alias `EXD`) — Exportar puntos visibles, lindero, rumbos, cuadro ANATI y lotes a AutoCAD DXF `AC1015`.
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

## Despliegue en Cloudflare Pages (`cad.ricardosanjur.com`)

1. Conecta el repositorio `rsanjur03/cad-ricardosanjur` en **Cloudflare Pages**.
2. Configura:
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
   - **Node version** (variable de entorno): `NODE_VERSION = 22`
3. Asigna el dominio personalizado **`cad.ricardosanjur.com`** en *Custom domains* (Cloudflare crea el CNAME automáticamente).

## Hoja de Ruta

- **Fase 1 (Completada)**: Visor/Editor DWG/DXF + UI Civil 3D + Puntos COGO y Grupos de Puntos + Exportación DXF AC1015 + Puente `calculos.ricardosanjur.com`.
- **Fase 2 (Actual — Completada)**: Herramientas Catastrales ANATI en el CAD (`RUMBOS`, `CUADRO`, `LOTE`, `POLIGONO`) + Tab Catastro en Toolspace + Exportación DXF AC1015 de rumbos, cuadro vectorial y lotes.
- **Fase 3**: Superficies TIN (Delaunay) y Curvas de Nivel.
- **Fase 4**: Alineamientos, Perfiles, Volúmenes y Cuentas/Nube en VPS Contabo.
