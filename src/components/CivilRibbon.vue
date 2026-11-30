<template>
  <header class="civil-ribbon">
    <div class="ribbon-brand">
      <div class="brand-logo" title="Ricardo Sanjur · CAD Pro Topografía (cad.ricardosanjur.com)">RS</div>
      <div class="brand-text">
        <span class="brand-title">CAD PRO</span>
        <span class="brand-sub">cad.ricardosanjur.com</span>
      </div>
    </div>

    <div class="ribbon-divider" />

    <!-- Archivo CAD & Proyectos -->
    <div class="ribbon-group">
      <div class="ribbon-buttons">
        <button class="rbtn rbtn-accent" @click="triggerCadOpen" title="Abrir archivo .DWG o .DXF">
          <span class="rbtn-ic">📂</span>
          <span>DWG</span>
        </button>
        <button class="rbtn" @click="$emit('open-projects')" title="Proyectos locales, .cadpro.json y Nube Cloudflare R2 (Comando: PROYECTOS)">
          <span class="rbtn-ic">☁️</span>
          <span>Proy</span>
        </button>
        <button class="rbtn" @click="$emit('new-drawing')" title="Crear nuevo plano en blanco">
          <span class="rbtn-ic">📄</span>
        </button>
      </div>
      <span class="ribbon-group-label">Archivo</span>
    </div>

    <div class="ribbon-divider" />

    <!-- Puntos COGO y Grupos -->
    <div class="ribbon-group">
      <div class="ribbon-buttons">
        <button class="rbtn rbtn-primary" @click="$emit('open-import')" title="Importar CSV/TXT (Comando: IMPORTPTS)">
          <span class="rbtn-ic">📍</span>
          <span>CSV</span>
        </button>
        <button class="rbtn" @click="$emit('new-group')" title="Crear Grupo de Puntos filtrable (Comando: PTGROUP)">
          <span class="rbtn-ic">🗂️</span>
          <span>Grp+</span>
        </button>
        <button class="rbtn" @click="$emit('load-demo')" title="Cargar levantamiento UTM 17N Chiriquí (Comando: TOPODEMO)">
          <span class="rbtn-ic">🗺️</span>
          <span>Demo</span>
        </button>
      </div>
      <span class="ribbon-group-label">COGO</span>
    </div>

    <div class="ribbon-divider" />

    <!-- Fase 2: Catastro ANATI Panamá -->
    <div class="ribbon-group">
      <div class="ribbon-buttons">
        <button
          class="rbtn"
          :class="{ active: cadastral.showBearings }"
          @click="$emit('toggle-rumbos')"
          title="Acotar rumbos, distancias y área ANATI en el polígono (Comando: RUMBOS)"
        >
          <span class="rbtn-ic">🧭</span>
          <span>Rumbos</span>
        </button>
        <button
          class="rbtn"
          :class="{ active: cadastral.showTable }"
          @click="$emit('toggle-cuadro')"
          title="Insertar/ocultar Cuadro de Datos de Campo ANATI en el plano CAD (Comando: CUADRO)"
        >
          <span class="rbtn-ic">📋</span>
          <span>Cuadro</span>
        </button>
        <button
          class="rbtn"
          :class="{ active: Boolean(cadastral.showLots && cadastral.lotDivision) }"
          @click="$emit('open-loteo')"
          title="Subdividir en lotes o segregar área exacta ANATI (Comando: LOTE)"
        >
          <span class="rbtn-ic">✂️</span>
          <span>Loteo</span>
        </button>
      </div>
      <span class="ribbon-group-label">Catastro ANATI</span>
    </div>

    <div class="ribbon-divider" />

    <!-- Fase 3: Superficies TIN y Curvas de Nivel -->
    <div class="ribbon-group">
      <div class="ribbon-buttons">
        <button
          class="rbtn"
          :class="{ active: hasSurface && surfaceSettings.showTin }"
          @click="$emit('toggle-tin')"
          title="Generar/alternar Superficie TIN Delaunay 3D (Comando: TIN)"
        >
          <span class="rbtn-ic">🔺</span>
          <span>TIN</span>
        </button>
        <button
          class="rbtn"
          :class="{ active: hasSurface && surfaceSettings.showContours }"
          @click="$emit('toggle-curvas')"
          title="Generar/alternar Curvas de Nivel Maestras y Secundarias (Comando: CURVAS)"
        >
          <span class="rbtn-ic">〰️</span>
          <span>Curvas</span>
        </button>
      </div>
      <span class="ribbon-group-label">Superficie</span>
    </div>

    <div class="ribbon-divider" />

    <!-- Fase 4: Vialidad (Alineamiento, Perfil Longitudinal, Volúmenes) -->
    <div class="ribbon-group">
      <div class="ribbon-buttons">
        <button
          class="rbtn"
          :class="{ active: hasAlignment && civil.showAlignment }"
          @click="$emit('toggle-eje')"
          title="Generar/alternar Alineamiento Horizontal con abscisado 0+000 (Comando: EJE)"
        >
          <span class="rbtn-ic">🛣️</span>
          <span>Eje</span>
        </button>
        <button
          class="rbtn"
          :class="{ active: civil.showProfileInCad }"
          @click="$emit('open-perfil')"
          title="Abrir Perfil Longitudinal TN vs Rasante (Comando: PERFIL)"
        >
          <span class="rbtn-ic">📈</span>
          <span>Perfil</span>
        </button>
        <button
          class="rbtn"
          :class="{ active: civil.showVolumeMap }"
          @click="$emit('open-volumen')"
          title="Volúmenes Corte/Relleno y Cota de Balance (Comando: VOLUMEN)"
        >
          <span class="rbtn-ic">📦</span>
          <span>Vol</span>
        </button>
      </div>
      <span class="ribbon-group-label">Vial · Vol</span>
    </div>

    <div class="ribbon-divider" />

    <!-- Vista -->
    <div class="ribbon-group">
      <div class="ribbon-buttons">
        <button
          class="rbtn"
          :class="{ active: toolspaceOpen }"
          @click="$emit('toggle-toolspace')"
          title="Mostrar u ocultar panel lateral Toolspace"
        >
          <span class="rbtn-ic">◧</span>
        </button>
        <button
          class="rbtn"
          :class="{ active: display.showPointNumber || display.showElevation || display.showDescription }"
          @click="$emit('cycle-labels')"
          title="Alternar etiquetas de puntos (#, Z, Desc)"
        >
          <span>{{ labelModeText }}</span>
        </button>
        <button class="rbtn" @click="$emit('zoom-points')" title="Acercar a puntos COGO (Comando: ZOOMPTS)">
          <span class="rbtn-ic">🎯</span>
        </button>
        <button class="rbtn" @click="$emit('zoom-extents')" title="Zoom Extents a todo el plano">
          <span class="rbtn-ic">⛶</span>
        </button>
      </div>
      <span class="ribbon-group-label">Vista</span>
    </div>

    <div class="ribbon-divider" />

    <!-- Salida y Puente ANATI -->
    <div class="ribbon-group">
      <div class="ribbon-buttons">
        <button class="rbtn rbtn-success" @click="$emit('export-dxf')" title="Exportar puntos, ANATI, TIN 3DFACE, curvas 3D, eje y perfil a DXF AC1015 (Comando: EXPORTDXF)">
          <span class="rbtn-ic">💾</span>
          <span>DXF</span>
        </button>
        <button class="rbtn rbtn-bridge" @click="$emit('send-to-calculos')" title="Enviar polígono a calculos.ricardosanjur.com para hoja oficial ANATI">
          <span class="rbtn-ic">⚡</span>
          <span>ANATI</span>
        </button>
      </div>
      <span class="ribbon-group-label">Salida</span>
    </div>

    <div class="ribbon-spacer" />

    <!-- Estado rápido -->
    <div class="ribbon-status">
      <button
        class="crs-pill"
        @click="$emit('toggle-utm-zone')"
        title="Cambiar Zona UTM de Panamá (17N / 18N)"
      >
        {{ utmZone }}N
      </button>
      <div
        class="pts-pill"
        :title="activeFileName ? `${activeFileName} · ${visibleCount} de ${totalCount} pts` : `Mostrando ${visibleCount} de ${totalCount} puntos COGO`"
      >
        <span class="dot" :class="{ on: visibleCount > 0 }" />
        <span>{{ visibleCount }}/{{ totalCount }}</span>
      </div>
    </div>

    <input
      ref="cadFileInput"
      type="file"
      accept=".dwg,.dxf"
      class="hidden-input"
      @change="onCadFileSelected"
    />
  </header>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { CadastralState, CivilState, SurfaceSettings, SurveyDisplayOptions } from '@/types/survey';

const props = defineProps<{
  toolspaceOpen: boolean;
  display: SurveyDisplayOptions;
  cadastral: CadastralState;
  hasSurface: boolean;
  surfaceSettings: SurfaceSettings;
  hasAlignment: boolean;
  civil: CivilState;
  utmZone: 17 | 18;
  visibleCount: number;
  totalCount: number;
  activeFileName: string;
}>();

const emit = defineEmits<{
  (e: 'open-cad-file', file: File): void;
  (e: 'open-projects'): void;
  (e: 'new-drawing'): void;
  (e: 'open-import'): void;
  (e: 'new-group'): void;
  (e: 'load-demo'): void;
  (e: 'toggle-rumbos'): void;
  (e: 'toggle-cuadro'): void;
  (e: 'open-loteo'): void;
  (e: 'toggle-tin'): void;
  (e: 'toggle-curvas'): void;
  (e: 'toggle-eje'): void;
  (e: 'open-perfil'): void;
  (e: 'open-volumen'): void;
  (e: 'toggle-toolspace'): void;
  (e: 'cycle-labels'): void;
  (e: 'zoom-points'): void;
  (e: 'zoom-extents'): void;
  (e: 'export-dxf'): void;
  (e: 'send-to-calculos'): void;
  (e: 'toggle-utm-zone'): void;
}>();

const cadFileInput = ref<HTMLInputElement | null>(null);

function triggerCadOpen() {
  cadFileInput.value?.click();
}

function onCadFileSelected(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    emit('open-cad-file', file);
    input.value = '';
  }
}

const labelModeText = computed(() => {
  const d = props.display;
  if (d.showPointNumber && d.showElevation && d.showDescription) return '#,Z,D';
  if (d.showPointNumber && d.showDescription) return '#,D';
  if (d.showPointNumber) return '#';
  return 'Off';
});
</script>
