# cad.ricardosanjur.com — CAD Pro de Topografía (Civil Web)

Editor CAD Web avanzado de topografía estilo **AutoCAD Civil 3D**, construido sobre **MLightCAD** (`@mlightcad/cad-viewer` + LibreDWG WASM) con Vue 3 + Vite + TypeScript, integrado bidireccionalmente con **[calculos.ricardosanjur.com](https://calculos.ricardosanjur.com/)**.

## Funcionalidades (Fase 1 — MVP)

- **Motor CAD Nativo en el Navegador (WebGL + WASM)**:
  - Abre archivos **`.DWG`** (vía LibreDWG WebAssembly) y **`.DXF`** directamente en el navegador sin subir archivos a ningún servidor.
  - Barra de herramientas, menú Ribbon de dibujo/modificación, línea de comandos tipo AutoCAD, capas, mediciones, búsqueda de texto y temas oscuros.
- **Interfaz Civil 3D para Topografía**:
  - **Ribbon Superior de Topografía**: abrir DWG/DXF, importar puntos CSV/TXT, Demo UTM 17N de Chiriquí, gestión de Grupos de Puntos, control de etiquetas (`#`, `Z`, `Desc`), zoom y exportación.
  - **Toolspace Lateral (Prospector)**:
    - **Grupos de Puntos filtrables**: crea grupos por **código/descripción** (soporta comodines como `MOJ*`), **rango numérico** (`1-15, 20`) o **selección manual**; orden de prioridad estilo Civil 3D; botón 👁️ para encender/apagar grupos completos al instante y 🎯 para aislar un grupo.
    - **Puntos COGO**: tabla buscable, filtro por grupo, clic para enfocar en el CAD, alta manual y selección múltiple para crear grupos.
    - **Capas CAD**: vista y encendido/apagado en vivo de todas las capas del DWG/DXF y capas `TOPO_PTS_*`.
- **Comandos de Topografía en la Línea de Comandos CAD**:
  - `IMPORTPTS` (alias `IP`, `IMP`) — Abrir importador CSV/TXT (`PENZD`, `PNEZD`, `ENZ`, `NEZ`, `EN`, `NE`).
  - `PTGROUP` (alias `PG`, `GRUPOS`) — Crear nuevo Grupo de Puntos.
  - `ZOOMPTS` (alias `ZP`) — Acercar a los puntos COGO visibles.
  - `EXPORTDXF` (alias `EXD`) — Exportar puntos visibles y lindero a AutoCAD DXF `AC1015`.
  - `TOPODEMO` (alias `TD`) — Cargar levantamiento de muestra UTM 17N Chiriquí (36 puntos).
- **Puente Bidireccional con `calculos.ricardosanjur.com`**:
  - Recibe polígonos y coordenadas vía enlace comprimido `#p=...` al pulsar **⚡ CAD Pro** en `calculos.ricardosanjur.com`.
  - Envía puntos visibles / mojones de regreso con el botón **⚡ Planos ANATI** para generar la hoja catastral ANATI con fondo IGN 1:25,000.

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

- **Fase 1 (Actual)**: Visor/Editor DWG/DXF + UI Civil 3D + Puntos COGO y Grupos de Puntos + Exportación DXF AC1015 + Puente `calculos.ricardosanjur.com`.
- **Fase 2**: Herramientas Catastrales ANATI en el CAD (`RUMBOS`, `CUADRO`, `LOTE`).
- **Fase 3**: Superficies TIN (Delaunay) y Curvas de Nivel.
- **Fase 4**: Alineamientos, Perfiles, Volúmenes y Cuentas/Nube en VPS Contabo.
