<template>
  <aside class="toolspace" aria-label="Toolspace de Topografía">
    <div class="ts-header">
      <div class="ts-title-row">
        <span class="ts-title">TOOLSPACE</span>
        <span class="ts-subtitle" :title="activeFileName || 'Prospector · Topografía'">{{ activeFileName || 'Prospector · Topografía' }}</span>
      </div>
      <button class="ts-close" @click="$emit('close')" title="Ocultar Toolspace">✕</button>
    </div>

    <div class="ts-tabs ts-tabs-6">
      <button
        class="ts-tab"
        :class="{ active: activeTab === 'groups' }"
        @click="activeTab = 'groups'"
      >
        Grupos
      </button>
      <button
        class="ts-tab"
        :class="{ active: activeTab === 'points' }"
        @click="activeTab = 'points'"
      >
        Puntos
      </button>
      <button
        class="ts-tab"
        :class="{ active: activeTab === 'catastro' }"
        @click="activeTab = 'catastro'"
      >
        ANATI
      </button>
      <button
        class="ts-tab"
        :class="{ active: activeTab === 'surface' }"
        @click="activeTab = 'surface'"
      >
        TIN
      </button>
      <button
        class="ts-tab"
        :class="{ active: activeTab === 'civil' }"
        @click="activeTab = 'civil'"
      >
        Vial
      </button>
      <button
        class="ts-tab"
        :class="{ active: activeTab === 'layers' }"
        @click="activeTab = 'layers'"
      >
        Capas
      </button>
    </div>

    <!-- TAB 1: GRUPOS DE PUNTOS (CIVIL 3D) -->
    <div v-if="activeTab === 'groups'" class="ts-body">
      <div class="ts-toolbar">
        <button class="tbtn tbtn-primary" @click="$emit('new-group')">+ Nuevo Grupo</button>
        <button class="tbtn" @click="$emit('set-all-groups-visible', true)" title="Mostrar todos los grupos">👁️ Todos</button>
        <button class="tbtn" @click="$emit('set-all-groups-visible', false)" title="Ocultar todos los grupos">🚫 Ocultar</button>
      </div>

      <div class="ts-hint">
        Los grupos se evalúan por prioridad (arriba domina). Apaga un grupo para ocultar todos sus puntos al instante.
      </div>

      <div class="group-list">
        <div
          v-for="(grp, idx) in orderedGroups"
          :key="grp.id"
          class="group-card"
          :class="{ off: !grp.visible, defaultAll: grp.isDefaultAll }"
        >
          <div class="group-top">
            <button
              class="eye-btn"
              :class="{ on: grp.visible }"
              @click="$emit('toggle-group', grp.id)"
              :title="grp.visible ? 'Ocultar grupo' : 'Mostrar grupo'"
            >
              {{ grp.visible ? '👁️' : '🙈' }}
            </button>
            <span class="color-dot" :style="{ backgroundColor: grp.color }" />
            <div class="group-info" @click="filterByGroup(grp.id)">
              <div class="group-name">{{ grp.name }}</div>
              <div class="group-filter">{{ describeGroupFilter(grp) }}</div>
            </div>
            <span
              class="group-count"
              :title="`${ownedCounts[grp.id] || 0} activos en este grupo (${matchedCounts[grp.id] || 0} coincidencias totales)`"
            >
              {{ ownedCounts[grp.id] || 0 }}
            </span>
          </div>

          <div class="group-actions">
            <button
              class="gact"
              @click="$emit('isolate-group', grp.id)"
              title="Aislar: mostrar únicamente este grupo"
            >
              🎯 Aislar
            </button>
            <button
              class="gact"
              @click="$emit('zoom-group', grp.id)"
              title="Hacer zoom a los puntos de este grupo"
            >
              🔍 Zoom
            </button>
            <button
              v-if="!grp.isDefaultAll && idx > 0"
              class="gact"
              @click="$emit('move-group', grp.id, -1)"
              title="Subir prioridad"
            >
              ▲
            </button>
            <button
              v-if="!grp.isDefaultAll && idx < orderedGroups.length - 2"
              class="gact"
              @click="$emit('move-group', grp.id, 1)"
              title="Bajar prioridad"
            >
              ▼
            </button>
            <button class="gact" @click="$emit('edit-group', grp)" title="Editar filtro y color">
              ✏️
            </button>
            <button
              v-if="!grp.isDefaultAll"
              class="gact gact-danger"
              @click="$emit('delete-group', grp.id)"
              title="Eliminar grupo"
            >
              🗑️
            </button>
          </div>
        </div>
      </div>

      <!-- Escala de etiquetas y lindero -->
      <div class="ts-footer-box">
        <div class="ts-control-row">
          <label>Escala textos</label>
          <input
            type="range"
            min="0.4"
            max="2.5"
            step="0.1"
            :value="display.globalTextScale"
            @input="$emit('update-text-scale', Number(($event.target as HTMLInputElement).value))"
          />
          <span class="mono">{{ display.globalTextScale.toFixed(1) }}x</span>
        </div>
        <label v-if="hasBoundary" class="ts-check-row">
          <input
            type="checkbox"
            :checked="display.showBoundary"
            @change="$emit('toggle-boundary', ($event.target as HTMLInputElement).checked)"
          />
          <span>Mostrar polilínea de lindero (TOPO_LINDERO)</span>
        </label>
      </div>
    </div>

    <!-- TAB 2: PUNTOS COGO -->
    <div v-else-if="activeTab === 'points'" class="ts-body">
      <div class="ts-search-row">
        <input
          v-model="searchQuery"
          type="search"
          class="ts-input"
          placeholder="Buscar por #, código o descripción..."
        />
        <select v-model="selectedGroupFilter" class="ts-select" title="Filtrar tabla por grupo">
          <option value="">Todos los grupos</option>
          <option v-for="g in orderedGroups" :key="g.id" :value="g.id">
            {{ g.name }} ({{ matchedCounts[g.id] || 0 }})
          </option>
        </select>
      </div>

      <div class="ts-toolbar">
        <button class="tbtn tbtn-primary" @click="$emit('open-import')">+ Importar</button>
        <button class="tbtn" @click="showAddForm = !showAddForm">+ Manual</button>
        <button
          v-if="checkedUids.length > 0"
          class="tbtn tbtn-accent"
          @click="createGroupFromChecked"
        >
          🗂️ Grupo ({{ checkedUids.length }})
        </button>
        <button
          v-if="checkedUids.length >= 3"
          class="tbtn"
          @click="buildBoundaryFromChecked"
          title="Crear polígono de lindero con los puntos marcados"
        >
          📐 Lindero ({{ checkedUids.length }})
        </button>
      </div>

      <!-- Formulario rápido para agregar punto manual -->
      <form v-if="showAddForm" class="quick-add" @submit.prevent="submitManualPoint">
        <div class="qa-grid">
          <input v-model.number="manualPt.e" type="number" step="0.001" placeholder="Este (X)" required />
          <input v-model.number="manualPt.n" type="number" step="0.001" placeholder="Norte (Y)" required />
          <input v-model.number="manualPt.z" type="number" step="0.001" placeholder="Cota Z" />
          <input v-model="manualPt.desc" type="text" placeholder="Código (ej. MOJ)" />
        </div>
        <div class="qa-actions">
          <button type="submit" class="tbtn tbtn-primary">Agregar Punto</button>
          <button type="button" class="tbtn" @click="showAddForm = false">Cancelar</button>
        </div>
      </form>

      <div v-if="filteredAssignments.length === 0" class="ts-empty">
        <p v-if="points.length === 0">No hay puntos COGO cargados.</p>
        <p v-else>Ningún punto coincide con el filtro.</p>
        <button v-if="points.length === 0" class="tbtn tbtn-primary" @click="$emit('load-demo')">
          🗺️ Cargar Demo Chiriquí (36 pts)
        </button>
      </div>

      <div v-else class="points-table-wrap">
        <table class="pts-table">
          <thead>
            <tr>
              <th class="col-chk">
                <input
                  type="checkbox"
                  :checked="allFilteredChecked"
                  @change="toggleCheckAll"
                  title="Seleccionar visibles en lista"
                />
              </th>
              <th>#</th>
              <th>Este / Norte</th>
              <th>Z</th>
              <th>Desc.</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in filteredAssignments"
              :key="item.point.uid"
              :class="{ hiddenPt: !item.isVisible }"
              @click="$emit('zoom-point', item.point)"
              title="Clic para enfocar este punto en el CAD"
            >
              <td class="col-chk" @click.stop>
                <input
                  type="checkbox"
                  :value="item.point.uid"
                  v-model="checkedUids"
                />
              </td>
              <td class="mono col-id">
                <span class="mini-dot" :style="{ backgroundColor: item.ownerGroup.color }" />
                {{ item.point.idLabel }}
              </td>
              <td class="mono col-xy">
                <div>E {{ item.point.e.toFixed(2) }}</div>
                <div class="sub-n">N {{ item.point.n.toFixed(2) }}</div>
              </td>
              <td class="mono">{{ item.point.z.toFixed(2) }}</td>
              <td class="col-desc" :title="item.point.desc">{{ item.point.desc || '—' }}</td>
              <td class="col-del" @click.stop>
                <button
                  class="icon-del"
                  @click="$emit('delete-point', item.point.uid)"
                  title="Eliminar punto"
                >
                  ×
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- TAB 3: CATASTRO ANATI (FASE 2: RUMBOS, CUADRO, LOTE) -->
    <div v-else-if="activeTab === 'catastro'" class="ts-body ts-catastro-body">
      <!-- Fuente del polígono -->
      <div class="cat-box">
        <div class="cat-box-head">
          <span class="cat-box-title">Polígono Catastral Activo</span>
          <span v-if="parcelMetrics" class="cat-pill">
            {{ parcelMetrics.vertices.length }} vért. · {{ parcelMetrics.closed ? 'Cerrado' : 'Abierto' }}
          </span>
        </div>
        <div class="ts-toolbar">
          <button
            class="tbtn tbtn-primary"
            @click="$emit('use-selected-polyline')"
            title="Tomar la polilínea seleccionada en el CAD o la polilínea principal del DWG/DXF (Comando: POLIGONO)"
          >
            📐 De Polilínea CAD
          </button>
          <select
            class="ts-select ts-select-inline"
            aria-label="Crear polígono desde grupo"
            @change="onBuildFromGroupSelect"
          >
            <option value="">Desde Grupo...</option>
            <option v-for="g in orderedGroups" :key="g.id" :value="g.id">
              {{ g.name }} ({{ matchedCounts[g.id] || 0 }})
            </option>
          </select>
        </div>
        <div v-if="parcelMetrics && parcelMetrics.legs.length > 0" class="cat-mini-actions">
          <button class="gact" @click="$emit('toggle-parcel-closed')" title="Alternar polígono cerrado o abierto">
            {{ parcelMetrics.closed ? '🔓 Abrir' : '🔒 Cerrar' }}
          </button>
          <button class="gact" @click="$emit('reverse-parcel-order')" title="Invertir sentido horario / antihorario de los vértices">
            🔄 Invertir Sentido
          </button>
          <button class="gact" @click="$emit('zoom-parcel')" title="Enfocar polígono en el CAD">
            🎯 Enfocar
          </button>
        </div>
      </div>

      <!-- Estado vacío -->
      <div v-if="!parcelMetrics || parcelMetrics.legs.length === 0" class="ts-empty">
        <p>No hay un polígono catastral activo.</p>
        <p class="ts-empty-sub">
          Carga <strong>Demo UTM</strong>, abre un DWG/DXF y pulsa <strong>De Polilínea CAD</strong>, o selecciona un grupo de mojones.
        </p>
        <button class="tbtn tbtn-primary" @click="$emit('load-demo')">
          🗺️ Cargar Demo Chiriquí
        </button>
      </div>

      <template v-else>
        <!-- Métricas oficiales ANATI -->
        <div class="anati-metrics-card">
          <div class="anati-area-main">{{ parcelMetrics.anatiAreaText }}</div>
          <div class="anati-grid">
            <div class="anati-stat">
              <span class="anati-lbl">Área (m²)</span>
              <span class="mono anati-val">{{ formatNumber(parcelMetrics.areaM2, 2) }}</span>
            </div>
            <div class="anati-stat">
              <span class="anati-lbl">Hectáreas</span>
              <span class="mono anati-val">{{ parcelMetrics.areaHa.toFixed(4) }} ha</span>
            </div>
            <div class="anati-stat">
              <span class="anati-lbl">Perímetro</span>
              <span class="mono anati-val">{{ formatNumber(parcelMetrics.perimeter, 2) }} m</span>
            </div>
            <div class="anati-stat">
              <span class="anati-lbl">Sentido</span>
              <span class="mono anati-val">{{ parcelMetrics.orientationSign < 0 ? 'Horario (CW)' : 'Antihor. (CCW)' }}</span>
            </div>
          </div>
        </div>

        <!-- Herramientas RUMBOS y CUADRO -->
        <div class="cat-box">
          <div class="cat-box-head">
            <span class="cat-box-title">Anotaciones y Cuadro ANATI</span>
            <select
              class="ts-select ts-select-xs"
              :value="cadastral.secDecimals"
              title="Decimales de segundos en rumbos"
              @change="$emit('update-cadastral', { secDecimals: Number(($event.target as HTMLSelectElement).value) as 0 | 1 })"
            >
              <option :value="0">0" (ANATI)</option>
              <option :value="1">0.1"</option>
            </select>
          </div>

          <div class="cat-toggles">
            <label class="ts-check-row">
              <input
                type="checkbox"
                :checked="cadastral.showBearings"
                @change="$emit('update-cadastral', { showBearings: ($event.target as HTMLInputElement).checked })"
              />
              <span>🧭 Rumbos y Distancias (<code class="layer-code">RUMBOS</code>)</span>
            </label>
            <label class="ts-check-row">
              <input
                type="checkbox"
                :checked="cadastral.showAreaLabel"
                @change="$emit('update-cadastral', { showAreaLabel: ($event.target as HTMLInputElement).checked })"
              />
              <span>🏷️ Área y Perímetro en Centroide</span>
            </label>
            <label class="ts-check-row">
              <input
                type="checkbox"
                :checked="cadastral.showTable"
                @change="$emit('update-cadastral', { showTable: ($event.target as HTMLInputElement).checked })"
              />
              <span>📋 Cuadro de Datos en CAD (<code class="layer-code">CUADRO</code>)</span>
            </label>
            <label v-if="cadastral.showTable" class="ts-check-row ts-check-indent">
              <input
                type="checkbox"
                :checked="cadastral.showAzimuthInTable"
                @change="$emit('update-cadastral', { showAzimuthInTable: ($event.target as HTMLInputElement).checked })"
              />
              <span>Incluir columna Azimut en cuadro</span>
            </label>
          </div>

          <div class="ts-toolbar">
            <button
              class="tbtn"
              @click="$emit('pick-table-anchor')"
              title="Haz clic en el plano CAD para ubicar la esquina superior izquierda del Cuadro"
            >
              📍 Ubicar Cuadro
            </button>
            <button
              v-if="cadastral.tableAnchor"
              class="tbtn"
              @click="$emit('update-cadastral', { tableAnchor: null })"
              title="Volver a ubicación automática a la derecha del polígono"
            >
              ↺ Auto
            </button>
            <button
              class="tbtn"
              @click="$emit('copy-table-csv')"
              title="Copiar Cuadro de Datos en formato CSV/Excel al portapapeles"
            >
              📄 Copiar CSV
            </button>
          </div>

          <!-- Selector de qué polígono mostrar en el Cuadro si hay lotes -->
          <div v-if="cadastral.lotDivision && cadastral.lotDivision.lots.length > 0 && cadastral.showTable" class="cat-subrow">
            <label>Cuadro de:</label>
            <select
              class="ts-select ts-select-inline"
              :value="cadastral.tableTarget"
              @change="$emit('update-cadastral', { tableTarget: ($event.target as HTMLSelectElement).value })"
            >
              <option value="main">Polígono Principal</option>
              <option v-for="lot in cadastral.lotDivision.lots" :key="lot.id" :value="lot.id">
                {{ lot.name }} ({{ formatNumber(lot.metrics.areaM2, 2) }} m²)
              </option>
            </select>
          </div>
        </div>

        <!-- Herramienta LOTE / Subdivisión -->
        <div class="cat-box">
          <div class="cat-box-head">
            <span class="cat-box-title">Subdivisión / Loteo (LOTE)</span>
            <button class="tbtn tbtn-primary tbtn-xs" @click="$emit('open-loteo')">
              ✂️ {{ cadastral.lotDivision ? 'Editar' : 'Subdividir' }}
            </button>
          </div>

          <template v-if="cadastral.lotDivision && cadastral.lotDivision.lots.length > 0">
            <div class="cat-lot-list">
              <div
                v-for="lot in cadastral.lotDivision.lots"
                :key="lot.id"
                class="cat-lot-row"
                @click="$emit('zoom-lot', lot.id)"
                title="Clic para enfocar este lote en el CAD"
              >
                <span class="color-dot" :style="{ backgroundColor: lot.color }" />
                <div class="cat-lot-info">
                  <div class="cat-lot-name">{{ lot.name }}</div>
                  <div class="cat-lot-sub mono">{{ lot.metrics.anatiAreaText }}</div>
                </div>
                <span class="mono cat-lot-m2">{{ formatNumber(lot.metrics.areaM2, 1) }} m²</span>
              </div>
            </div>
            <div class="ts-toolbar">
              <button
                class="tbtn"
                @click="$emit('add-cut-points-to-cogo')"
                title="Agregar los nuevos vértices de corte como puntos COGO en el grupo Mojones de Corte"
              >
                📍 +{{ cadastral.lotDivision.cutVertices.length }} Mojones Corte
              </button>
              <button
                class="tbtn gact-danger"
                @click="$emit('clear-lots')"
                title="Quitar subdivisión del plano"
              >
                🗑️ Quitar
              </button>
            </div>
          </template>
          <div v-else class="cat-muted">
            Divide el polígono en N lotes de área igual o segrega un área exacta en m².
          </div>
        </div>

        <!-- Tabla compacta de rumbos y distancias en vivo -->
        <div class="cat-legs-wrap">
          <table class="pts-table">
            <thead>
              <tr>
                <th>Tramo</th>
                <th>Rumbo</th>
                <th>Dist (m)</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="leg in activeTableMetrics.legs" :key="leg.index">
                <td class="mono col-id">{{ leg.fromId }}→{{ leg.toId }}</td>
                <td class="mono">{{ leg.bearingText }}</td>
                <td class="mono">{{ leg.dist.toFixed(2) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>

    <!-- TAB 4: SUPERFICIE TIN & CURVAS DE NIVEL (FASE 3) -->
    <div v-else-if="activeTab === 'surface'" class="ts-body ts-catastro-body">
      <div class="cat-box">
        <div class="cat-box-head">
          <span class="cat-box-title">Superficie TIN (Delaunay)</span>
          <span v-if="surface" class="cat-pill cat-pill-tin">{{ surface.stats.triangleCount }} triáng.</span>
        </div>

        <div class="field-group">
          <label for="tin-source-select">Fuente de Puntos (Civil 3D)</label>
          <select
            id="tin-source-select"
            class="ts-select"
            :value="surfaceSettings.sourceMode"
            @change="$emit('update-surface-settings', { sourceMode: ($event.target as HTMLSelectElement).value })"
          >
            <option value="visible">Puntos visibles actuales</option>
            <option value="all">Todos los puntos COGO ({{ points.length }})</option>
            <option v-for="g in orderedGroups" :key="g.id" :value="g.id">
              Grupo: {{ g.name }} ({{ matchedCounts[g.id] || 0 }})
            </option>
          </select>
        </div>

        <div class="ts-toolbar">
          <button
            class="tbtn tbtn-primary"
            @click="$emit('build-surface')"
            title="Calcular triangulación Delaunay y curvas de nivel (Comando: TIN)"
          >
            🔺 {{ surface ? 'Recalcular TIN' : 'Generar TIN y Curvas' }}
          </button>
          <button
            v-if="surface"
            class="tbtn gact-danger"
            @click="$emit('clear-surface')"
            title="Eliminar superficie TIN y curvas del plano"
          >
            🗑️ Quitar
          </button>
        </div>
      </div>

      <div v-if="!surface" class="ts-empty">
        <p>No hay una superficie TIN generada.</p>
        <p class="ts-empty-sub">
          Carga puntos con cota <strong>Z</strong> (o pulsa <strong>Demo UTM</strong>) y haz clic en <strong>Generar TIN y Curvas</strong>.
        </p>
        <button v-if="points.length < 3" class="tbtn tbtn-primary" @click="$emit('load-demo')">
          🗺️ Cargar Demo Chiriquí (36 pts)
        </button>
      </div>

      <template v-else>
        <!-- Resumen 3D de Superficie -->
        <div class="tin-metrics-card">
          <div class="tin-z-range mono">
            Z: {{ surface.stats.minZ.toFixed(2) }} m → {{ surface.stats.maxZ.toFixed(2) }} m
            <span class="tin-dz">(Δ {{ (surface.stats.maxZ - surface.stats.minZ).toFixed(2) }} m)</span>
          </div>
          <div class="anati-grid">
            <div class="anati-stat">
              <span class="anati-lbl">Área 2D / 3D</span>
              <span class="mono anati-val">{{ formatNumber(surface.stats.area2dM2, 1) }} / {{ formatNumber(surface.stats.area3dM2, 1) }} m²</span>
            </div>
            <div class="anati-stat">
              <span class="anati-lbl">Pendiente Media / Máx</span>
              <span class="mono anati-val">{{ surface.stats.meanSlopePct.toFixed(1) }}% / {{ surface.stats.maxSlopePct.toFixed(1) }}%</span>
            </div>
            <div class="anati-stat">
              <span class="anati-lbl">Triángulos / Puntos</span>
              <span class="mono anati-val">{{ surface.stats.triangleCount }} / {{ surface.stats.pointCount }}</span>
            </div>
            <div class="anati-stat">
              <span class="anati-lbl">Curvas Maestras / Sec.</span>
              <span class="mono anati-val">{{ surface.stats.majorContourCount }} / {{ surface.stats.minorContourCount }}</span>
            </div>
          </div>
        </div>

        <!-- Capas de Superficie -->
        <div class="cat-box">
          <div class="cat-box-head">
            <span class="cat-box-title">Visualización en CAD</span>
          </div>
          <div class="cat-toggles">
            <label class="ts-check-row">
              <input
                type="checkbox"
                :checked="surfaceSettings.showTin"
                @change="$emit('update-surface-settings', { showTin: ($event.target as HTMLInputElement).checked })"
              />
              <span>🔺 Malla Triangulación (<code class="layer-code">TOPO_TIN</code>)</span>
            </label>
            <label class="ts-check-row">
              <input
                type="checkbox"
                :checked="surfaceSettings.showContours"
                @change="$emit('update-surface-settings', { showContours: ($event.target as HTMLInputElement).checked })"
              />
              <span>〰️ Curvas de Nivel (<code class="layer-code">CURVAS</code>)</span>
            </label>
            <label class="ts-check-row">
              <input
                type="checkbox"
                :checked="surfaceSettings.showContourLabels"
                @change="$emit('update-surface-settings', { showContourLabels: ($event.target as HTMLInputElement).checked })"
              />
              <span>🏷️ Etiquetas de Cota en Curvas</span>
            </label>
            <label class="ts-check-row">
              <input
                type="checkbox"
                :checked="surfaceSettings.smoothContours"
                @change="$emit('update-surface-settings', { smoothContours: ($event.target as HTMLInputElement).checked })"
              />
              <span>✨ Suavizar Curvas (Chaikin)</span>
            </label>
          </div>
        </div>

        <!-- Equidistancia y Filtros Civil 3D -->
        <div class="cat-box">
          <div class="cat-box-head">
            <span class="cat-box-title">Curvas y Límites TIN</span>
          </div>

          <div class="field-grid-2">
            <div class="field-group">
              <label for="tin-minor-int">Equidistancia (m)</label>
              <input
                id="tin-minor-int"
                type="number"
                min="0.05"
                max="50"
                step="0.05"
                class="ts-input"
                :value="surfaceSettings.minorInterval"
                @change="$emit('update-surface-settings', { minorInterval: Math.max(0.05, Number(($event.target as HTMLInputElement).value) || 0.25) })"
              />
            </div>
            <div class="field-group">
              <label for="tin-major-every">Maestra cada</label>
              <select
                id="tin-major-every"
                class="ts-select"
                :value="surfaceSettings.majorEvery"
                @change="$emit('update-surface-settings', { majorEvery: Number(($event.target as HTMLSelectElement).value) })"
              >
                <option :value="4">4 curvas</option>
                <option :value="5">5 curvas</option>
                <option :value="2">2 curvas</option>
                <option :value="10">10 curvas</option>
              </select>
            </div>
          </div>

          <div class="preset-chips">
            <button
              v-for="iv in [0.1, 0.25, 0.5, 1.0, 2.0, 5.0]"
              :key="iv"
              type="button"
              class="chip"
              :class="{ active: Math.abs(surfaceSettings.minorInterval - iv) < 1e-4 }"
              @click="$emit('update-surface-settings', { minorInterval: iv })"
            >
              {{ iv }}m
            </button>
          </div>

          <div class="field-group">
            <label for="tin-max-edge">Lado máx. triángulo (m, 0 = sin límite)</label>
            <input
              id="tin-max-edge"
              type="number"
              min="0"
              max="5000"
              step="5"
              class="ts-input"
              :value="surfaceSettings.maxEdgeLength"
              @change="$emit('update-surface-settings', { maxEdgeLength: Math.max(0, Number(($event.target as HTMLInputElement).value) || 0) })"
            />
          </div>

          <label v-if="hasBoundary" class="ts-check-row">
            <input
              type="checkbox"
              :checked="surfaceSettings.clipToBoundary"
              @change="$emit('update-surface-settings', { clipToBoundary: ($event.target as HTMLInputElement).checked })"
            />
            <span>✂️ Recortar TIN al polígono de lindero</span>
          </label>
        </div>

        <!-- Consulta de Cota Interpolada (COTA) -->
        <div class="cat-box">
          <div class="cat-box-head">
            <span class="cat-box-title">Consulta de Cota (COTA)</span>
            <button
              v-if="spotElevations.length > 0"
              class="gact gact-danger"
              @click="$emit('clear-spot-elevations')"
              title="Borrar etiquetas de cota consultadas"
            >
              Limpiar
            </button>
          </div>
          <button
            class="tbtn tbtn-accent"
            @click="$emit('pick-spot-elevation')"
            title="Haz clic sobre cualquier punto de la superficie TIN en el CAD para interpolar Z y pendiente %"
          >
            🎯 Consultar Cota con Clic en CAD
          </button>
          <div v-if="spotElevations.length > 0" class="spot-list">
            <div v-for="sp in spotElevations" :key="sp.id" class="spot-row mono">
              <span class="spot-z">Z={{ sp.z.toFixed(2) }}m</span>
              <span class="spot-slope">{{ sp.slopePct.toFixed(1) }}%</span>
              <span class="spot-en">E {{ sp.e.toFixed(1) }} · N {{ sp.n.toFixed(1) }}</span>
            </div>
          </div>
          <div v-else class="cat-muted">
            Interpola cota baricéntrica Z y pendiente (%) en cualquier punto del terreno.
          </div>
        </div>
      </template>
    </div>

    <!-- TAB 5: VIALIDAD, PERFILES Y VOLÚMENES (FASE 4) -->
    <div v-else-if="activeTab === 'civil'" class="ts-body ts-catastro-body">
      <!-- 1. Alineamiento Horizontal (EJE) -->
      <div class="cat-box">
        <div class="cat-box-head">
          <span class="cat-box-title">Alineamiento (EJE)</span>
          <span v-if="alignment" class="cat-pill cat-pill-eje">
            L = {{ alignment.totalLength.toFixed(1) }} m
          </span>
        </div>

        <div class="field-group">
          <label for="eje-source">Fuente del Eje</label>
          <select
            id="eje-source"
            class="ts-select"
            :value="civil.alignmentSource"
            @change="$emit('update-civil', { alignmentSource: ($event.target as HTMLSelectElement).value })"
          >
            <option value="auto-eje">Automático (Puntos código EJE*)</option>
            <option value="cad-polyline">Polilínea seleccionada en CAD</option>
            <option v-for="g in orderedGroups" :key="g.id" :value="g.id">
              Grupo: {{ g.name }} ({{ matchedCounts[g.id] || 0 }})
            </option>
          </select>
        </div>

        <div class="field-grid-2">
          <div class="field-group">
            <label for="eje-interval">Abscisado cada (m)</label>
            <select
              id="eje-interval"
              class="ts-select"
              :value="civil.stationInterval"
              @change="$emit('update-civil', { stationInterval: Number(($event.target as HTMLSelectElement).value) })"
            >
              <option :value="5">5 m</option>
              <option :value="10">10 m</option>
              <option :value="20">20 m (MOP)</option>
              <option :value="25">25 m</option>
              <option :value="50">50 m</option>
            </select>
          </div>
          <div class="field-group">
            <label for="eje-start">Abscisa Inicial (m)</label>
            <input
              id="eje-start"
              type="number"
              step="10"
              class="ts-input"
              :value="civil.startStation"
              @change="$emit('update-civil', { startStation: Number(($event.target as HTMLInputElement).value) || 0 })"
            />
          </div>
        </div>

        <div class="ts-toolbar">
          <button class="tbtn tbtn-primary" @click="$emit('build-alignment')">
            🛣️ {{ alignment ? 'Recalcular Eje' : 'Generar Eje' }}
          </button>
          <button v-if="alignment" class="tbtn gact-danger" @click="$emit('clear-alignment')">
            🗑️
          </button>
        </div>

        <template v-if="alignment">
          <div class="cat-toggles">
            <label class="ts-check-row">
              <input
                type="checkbox"
                :checked="civil.showAlignment"
                @change="$emit('update-civil', { showAlignment: ($event.target as HTMLInputElement).checked })"
              />
              <span>Mostrar Eje (<code class="layer-code">TOPO_EJE</code>)</span>
            </label>
            <label class="ts-check-row">
              <input
                type="checkbox"
                :checked="civil.showStations"
                @change="$emit('update-civil', { showStations: ($event.target as HTMLInputElement).checked })"
              />
              <span>Abscisas 0+000 (<code class="layer-code">TOPO_EJE_EST</code>)</span>
            </label>
          </div>
        </template>
      </div>

      <!-- 2. Perfil Longitudinal (PERFIL) -->
      <div class="cat-box">
        <div class="cat-box-head">
          <span class="cat-box-title">Perfil Longitudinal</span>
          <span v-if="profile" class="mono cat-pill">
            Ras: {{ profile.designGradePct.toFixed(2) }}%
          </span>
        </div>

        <div class="ts-toolbar">
          <button
            class="tbtn tbtn-primary"
            :disabled="!alignment"
            @click="$emit('open-profile')"
          >
            📈 Ver Gráfico Perfil
          </button>
        </div>

        <label v-if="alignment" class="ts-check-row">
          <input
            type="checkbox"
            :checked="civil.showProfileInCad"
            @change="$emit('update-civil', { showProfileInCad: ($event.target as HTMLInputElement).checked })"
          />
          <span>Dibujar Perfil en CAD (<code class="layer-code">TOPO_PERFIL</code>)</span>
        </label>
        <div v-else class="cat-muted">
          Genera un Alineamiento arriba para extraer el perfil de Terreno Natural (TN) y diseñar la rasante.
        </div>
      </div>

      <!-- 3. Volúmenes Corte / Relleno (VOLUMEN) -->
      <div class="cat-box">
        <div class="cat-box-head">
          <span class="cat-box-title">Volúmenes Corte / Relleno</span>
        </div>

        <div class="filter-pills">
          <button
            type="button"
            class="fpill"
            :class="{ active: civil.volumeMode === 'pad' }"
            @click="$emit('update-civil', { volumeMode: 'pad' })"
          >
            Plataforma (Z)
          </button>
          <button
            type="button"
            class="fpill"
            :class="{ active: civil.volumeMode === 'corridor' }"
            @click="$emit('update-civil', { volumeMode: 'corridor' })"
          >
            Corredor Vial
          </button>
        </div>

        <div v-if="!surface" class="cat-muted">
          Genera primero una <strong>Superficie TIN</strong> (botón 🔺 TIN) para calcular volúmenes exactos en m³.
          <button class="tbtn tbtn-primary tbtn-xs mt-xs" @click="$emit('build-surface')">
            🔺 Generar TIN Ahora
          </button>
        </div>

        <template v-else>
          <!-- Modo Plataforma -->
          <template v-if="civil.volumeMode === 'pad'">
            <div class="field-grid-2">
              <div class="field-group">
                <label for="vol-pad-z">Cota Diseño Z (m)</label>
                <input
                  id="vol-pad-z"
                  type="number"
                  step="0.05"
                  class="ts-input"
                  :value="civil.padDesignZ.toFixed(2)"
                  @change="$emit('update-civil', { padDesignZ: Number(($event.target as HTMLInputElement).value) })"
                />
              </div>
              <div class="field-group">
                <label for="vol-pad-slope">Pendiente Plano (%)</label>
                <input
                  id="vol-pad-slope"
                  type="number"
                  step="0.5"
                  min="-20"
                  max="20"
                  class="ts-input"
                  :value="civil.padSlopePct"
                  @change="$emit('update-civil', { padSlopePct: Number(($event.target as HTMLInputElement).value) || 0 })"
                />
              </div>
            </div>

            <div class="ts-toolbar">
              <button
                v-if="volumeResult && volumeResult.balanceZ !== null"
                class="tbtn tbtn-accent"
                @click="$emit('apply-balance-z')"
                title="Ajustar Cota Diseño a la cota exacta donde Corte = Relleno"
              >
                ⚖️ Cota Balance ({{ volumeResult.balanceZ.toFixed(2) }}m)
              </button>
            </div>

            <label class="ts-check-row">
              <input
                type="checkbox"
                :checked="civil.showVolumeMap"
                @change="$emit('update-civil', { showVolumeMap: ($event.target as HTMLInputElement).checked })"
              />
              <span>Mapa Corte/Relleno en CAD (<code class="layer-code">VOL</code>)</span>
            </label>
          </template>

          <!-- Modo Corredor Vial -->
          <template v-else>
            <div v-if="!alignment" class="cat-muted">
              Genera un Alineamiento (<code>EJE</code>) arriba para cubicar el corredor vial por secciones transversales.
            </div>
            <div v-else class="field-grid-3">
              <div class="field-group">
                <label for="vol-w">Ancho (m)</label>
                <input
                  id="vol-w"
                  type="number"
                  min="2"
                  max="40"
                  step="0.5"
                  class="ts-input"
                  :value="civil.corridorWidth"
                  @change="$emit('update-civil', { corridorWidth: Math.max(2, Number(($event.target as HTMLInputElement).value) || 6) })"
                />
              </div>
              <div class="field-group">
                <label for="vol-cs">Talud C</label>
                <input
                  id="vol-cs"
                  type="number"
                  min="0.1"
                  max="5"
                  step="0.25"
                  class="ts-input"
                  :value="civil.cutSlopeH"
                  @change="$emit('update-civil', { cutSlopeH: Math.max(0.1, Number(($event.target as HTMLInputElement).value) || 1) })"
                />
              </div>
              <div class="field-group">
                <label for="vol-fs">Talud R</label>
                <input
                  id="vol-fs"
                  type="number"
                  min="0.1"
                  max="5"
                  step="0.25"
                  class="ts-input"
                  :value="civil.fillSlopeH"
                  @change="$emit('update-civil', { fillSlopeH: Math.max(0.1, Number(($event.target as HTMLInputElement).value) || 1.5) })"
                />
              </div>
            </div>
          </template>

          <!-- Tarjeta de Resultados de Volúmenes -->
          <div v-if="volumeResult" class="vol-card">
            <div class="anati-grid">
              <div class="anati-stat">
                <span class="anati-lbl">Corte (Excav.)</span>
                <span class="mono prof-kpi-cut">{{ formatNumber(volumeResult.cutM3, 1) }} m³</span>
              </div>
              <div class="anati-stat">
                <span class="anati-lbl">Relleno (Terrapl.)</span>
                <span class="mono prof-kpi-fill">{{ formatNumber(volumeResult.fillM3, 1) }} m³</span>
              </div>
              <div class="anati-stat">
                <span class="anati-lbl">Volumen Neto</span>
                <span class="mono anati-val">
                  {{ volumeResult.netM3 >= 0 ? '+' : '' }}{{ formatNumber(volumeResult.netM3, 1) }} m³
                </span>
              </div>
              <div class="anati-stat">
                <span class="anati-lbl">Área Total</span>
                <span class="mono anati-val">{{ formatNumber(volumeResult.totalAreaM2, 0) }} m²</span>
              </div>
            </div>
          </div>
        </template>
      </div>
    </div>

    <!-- TAB 6: CAPAS CAD (DWG/DXF) -->
    <div v-else class="ts-body">
      <div class="ts-toolbar">
        <button class="tbtn" @click="$emit('refresh-layers')">🔄 Actualizar Capas</button>
        <input
          v-model="layerSearch"
          type="search"
          class="ts-input ts-input-sm"
          placeholder="Filtrar capas..."
        />
      </div>

      <div v-if="filteredLayers.length === 0" class="ts-empty">
        <p>No hay capas CAD cargadas aún.</p>
      </div>

      <div v-else class="layer-list">
        <div
          v-for="layer in filteredLayers"
          :key="layer.name"
          class="layer-row"
          :class="{ off: !layer.isOn }"
        >
          <button
            class="eye-btn"
            :class="{ on: layer.isOn }"
            @click="$emit('toggle-cad-layer', layer.name, !layer.isOn)"
            :title="layer.isOn ? 'Apagar capa' : 'Encender capa'"
          >
            {{ layer.isOn ? '👁️' : '🙈' }}
          </button>
          <span class="color-dot" :style="{ backgroundColor: layer.cssColor }" />
          <span class="layer-name" :title="layer.name">{{ layer.name }}</span>
          <span v-if="layer.isSurveyLayer" class="tag-topo">TOPO</span>
        </div>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type {
  AlignmentModel,
  CadLayerRow,
  CadastralState,
  CivilState,
  CogoPoint,
  LongitudinalProfile,
  PointGroup,
  PolygonMetrics,
  SpotElevationMarker,
  SurfaceModel,
  SurfaceSettings,
  SurveyDisplayOptions,
  VolumeResult
} from '@/types/survey';
import {
  describeGroupFilter,
  type PointAssignment
} from '@/services/pointGroupEngine';
import { formatNumber } from '@/services/cadastralEngine';

export type ToolspaceTab = 'groups' | 'points' | 'catastro' | 'surface' | 'civil' | 'layers';

const props = defineProps<{
  points: CogoPoint[];
  groups: PointGroup[];
  assignments: PointAssignment[];
  matchedCounts: Record<string, number>;
  ownedCounts: Record<string, number>;
  cadLayers: CadLayerRow[];
  display: SurveyDisplayOptions;
  cadastral: CadastralState;
  parcelMetrics: PolygonMetrics | null;
  surface: SurfaceModel | null;
  surfaceSettings: SurfaceSettings;
  spotElevations: SpotElevationMarker[];
  alignment: AlignmentModel | null;
  profile: LongitudinalProfile | null;
  volumeResult: VolumeResult | null;
  civil: CivilState;
  hasBoundary: boolean;
  activeFileName?: string;
  requestedTab?: ToolspaceTab | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'new-group'): void;
  (e: 'edit-group', group: PointGroup): void;
  (e: 'delete-group', groupId: string): void;
  (e: 'toggle-group', groupId: string): void;
  (e: 'isolate-group', groupId: string): void;
  (e: 'zoom-group', groupId: string): void;
  (e: 'move-group', groupId: string, delta: -1 | 1): void;
  (e: 'set-all-groups-visible', visible: boolean): void;
  (e: 'open-import'): void;
  (e: 'load-demo'): void;
  (e: 'zoom-point', pt: CogoPoint): void;
  (e: 'delete-point', uid: string): void;
  (e: 'add-manual-point', pt: { e: number; n: number; z: number; desc: string }): void;
  (e: 'create-group-from-selection', uids: string[]): void;
  (e: 'build-boundary-from-uids', uids: string[]): void;
  (e: 'build-boundary-from-group', groupId: string): void;
  (e: 'use-selected-polyline'): void;
  (e: 'toggle-parcel-closed'): void;
  (e: 'reverse-parcel-order'): void;
  (e: 'zoom-parcel'): void;
  (e: 'update-cadastral', patch: Partial<CadastralState>): void;
  (e: 'pick-table-anchor'): void;
  (e: 'copy-table-csv'): void;
  (e: 'open-loteo'): void;
  (e: 'zoom-lot', lotId: string): void;
  (e: 'add-cut-points-to-cogo'): void;
  (e: 'clear-lots'): void;
  (e: 'build-surface'): void;
  (e: 'clear-surface'): void;
  (e: 'update-surface-settings', patch: Partial<SurfaceSettings>): void;
  (e: 'pick-spot-elevation'): void;
  (e: 'clear-spot-elevations'): void;
  (e: 'build-alignment'): void;
  (e: 'clear-alignment'): void;
  (e: 'update-civil', patch: Partial<CivilState>): void;
  (e: 'open-profile'): void;
  (e: 'apply-balance-z'): void;
  (e: 'update-text-scale', scale: number): void;
  (e: 'toggle-boundary', show: boolean): void;
  (e: 'refresh-layers'): void;
  (e: 'toggle-cad-layer', name: string, isOn: boolean): void;
}>();

const activeTab = ref<ToolspaceTab>('groups');
const searchQuery = ref('');
const selectedGroupFilter = ref('');
const layerSearch = ref('');
const checkedUids = ref<string[]>([]);
const showAddForm = ref(false);

watch(
  () => props.requestedTab,
  (tab) => {
    if (tab) activeTab.value = tab;
  }
);

const manualPt = reactive({
  e: 342530,
  n: 932590,
  z: 45.5,
  desc: 'MOJ'
});

const orderedGroups = computed(() =>
  [...props.groups].sort((a, b) => a.priority - b.priority)
);

const activeTableMetrics = computed<PolygonMetrics>(() => {
  if (
    props.cadastral.tableTarget !== 'main' &&
    props.cadastral.lotDivision
  ) {
    const found = props.cadastral.lotDivision.lots.find(
      (l) => l.id === props.cadastral.tableTarget
    );
    if (found) return found.metrics;
  }
  return props.parcelMetrics!;
});

const filteredAssignments = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  const gid = selectedGroupFilter.value;
  return props.assignments.filter((a) => {
    if (gid && !a.matchedGroupIds.includes(gid)) return false;
    if (!q) return true;
    return (
      a.point.idLabel.toLowerCase().includes(q) ||
      a.point.desc.toLowerCase().includes(q) ||
      a.ownerGroup.name.toLowerCase().includes(q)
    );
  });
});

const allFilteredChecked = computed(() => {
  if (filteredAssignments.value.length === 0) return false;
  return filteredAssignments.value.every((a) => checkedUids.value.includes(a.point.uid));
});

function toggleCheckAll(ev: Event) {
  const checked = (ev.target as HTMLInputElement).checked;
  if (checked) {
    const set = new Set(checkedUids.value);
    for (const a of filteredAssignments.value) set.add(a.point.uid);
    checkedUids.value = Array.from(set);
  } else {
    const remove = new Set(filteredAssignments.value.map((a) => a.point.uid));
    checkedUids.value = checkedUids.value.filter((uid) => !remove.has(uid));
  }
}

function createGroupFromChecked() {
  if (checkedUids.value.length === 0) return;
  emit('create-group-from-selection', [...checkedUids.value]);
  checkedUids.value = [];
}

function buildBoundaryFromChecked() {
  if (checkedUids.value.length < 3) return;
  emit('build-boundary-from-uids', [...checkedUids.value]);
  activeTab.value = 'catastro';
}

function onBuildFromGroupSelect(ev: Event) {
  const sel = ev.target as HTMLSelectElement;
  const gid = sel.value;
  if (!gid) return;
  emit('build-boundary-from-group', gid);
  sel.value = '';
}

function filterByGroup(groupId: string) {
  selectedGroupFilter.value = groupId;
  activeTab.value = 'points';
}

function submitManualPoint() {
  if (!Number.isFinite(manualPt.e) || !Number.isFinite(manualPt.n)) return;
  emit('add-manual-point', {
    e: Number(manualPt.e),
    n: Number(manualPt.n),
    z: Number(manualPt.z) || 0,
    desc: manualPt.desc.trim()
  });
  showAddForm.value = false;
}

const filteredLayers = computed(() => {
  const q = layerSearch.value.trim().toLowerCase();
  if (!q) return props.cadLayers;
  return props.cadLayers.filter((l) => l.name.toLowerCase().includes(q));
});
</script>
