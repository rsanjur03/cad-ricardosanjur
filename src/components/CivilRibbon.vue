<template>
  <header class="civil-ribbon">
    <div class="ribbon-brand">
      <div class="brand-logo" title="Ricardo Sanjur · CAD Pro Topografía">RS</div>
      <div class="brand-text">
        <span class="brand-title">CAD PRO</span>
        <span class="brand-sub">cad.ricardosanjur.com</span>
      </div>
    </div>

    <div class="ribbon-divider" />

    <!-- Archivo CAD -->
    <div class="ribbon-group">
      <div class="ribbon-buttons">
        <button class="rbtn rbtn-accent" @click="triggerCadOpen" title="Abrir archivo .DWG o .DXF">
          <span class="rbtn-ic">📂</span>
          <span>DWG/DXF</span>
        </button>
        <button class="rbtn" @click="$emit('new-drawing')" title="Crear nuevo plano en blanco">
          <span class="rbtn-ic">📄</span>
          <span>Nuevo</span>
        </button>
      </div>
      <span class="ribbon-group-label">Archivo</span>
    </div>

    <div class="ribbon-divider" />

    <!-- Puntos COGO y Grupos (Civil 3D) -->
    <div class="ribbon-group">
      <div class="ribbon-buttons">
        <button class="rbtn rbtn-primary" @click="$emit('open-import')" title="Importar CSV/TXT (Comando: IMPORTPTS)">
          <span class="rbtn-ic">📍</span>
          <span>Importar Pts</span>
        </button>
        <button class="rbtn" @click="$emit('new-group')" title="Crear Grupo de Puntos filtrable (Comando: PTGROUP)">
          <span class="rbtn-ic">🗂️</span>
          <span>Grupo +</span>
        </button>
        <button class="rbtn" @click="$emit('load-demo')" title="Cargar levantamiento UTM 17N Chiriquí de ejemplo (Comando: TOPODEMO)">
          <span class="rbtn-ic">🗺️</span>
          <span>Demo UTM</span>
        </button>
      </div>
      <span class="ribbon-group-label">Topografía · COGO</span>
    </div>

    <div class="ribbon-divider" />

    <!-- Etiquetas y Vista -->
    <div class="ribbon-group">
      <div class="ribbon-buttons">
        <button
          class="rbtn"
          :class="{ active: toolspaceOpen }"
          @click="$emit('toggle-toolspace')"
          title="Mostrar u ocultar panel lateral Toolspace"
        >
          <span class="rbtn-ic">◧</span>
          <span>Toolspace</span>
        </button>
        <button
          class="rbtn"
          :class="{ active: display.showPointNumber || display.showElevation || display.showDescription }"
          @click="$emit('cycle-labels')"
          title="Alternar etiquetas de puntos (#, Z, Desc)"
        >
          <span class="rbtn-ic">🏷️</span>
          <span>{{ labelModeText }}</span>
        </button>
        <button class="rbtn" @click="$emit('zoom-points')" title="Acercar a puntos COGO (Comando: ZOOMPTS)">
          <span class="rbtn-ic">🎯</span>
          <span>Zoom Pts</span>
        </button>
        <button class="rbtn" @click="$emit('zoom-extents')" title="Zoom Extents a todo el plano">
          <span class="rbtn-ic">⛶</span>
          <span>Extents</span>
        </button>
      </div>
      <span class="ribbon-group-label">Vista y Etiquetas</span>
    </div>

    <div class="ribbon-divider" />

    <!-- Exportar y Puente ANATI -->
    <div class="ribbon-group">
      <div class="ribbon-buttons">
        <button class="rbtn rbtn-success" @click="$emit('export-dxf')" title="Exportar puntos visibles y lindero a AutoCAD DXF AC1015 (Comando: EXPORTDXF)">
          <span class="rbtn-ic">💾</span>
          <span>Exportar DXF</span>
        </button>
        <button class="rbtn rbtn-bridge" @click="$emit('send-to-calculos')" title="Enviar puntos visibles a calculos.ricardosanjur.com para hoja ANATI">
          <span class="rbtn-ic">⚡</span>
          <span>Planos ANATI</span>
        </button>
      </div>
      <span class="ribbon-group-label">Salida y Puente</span>
    </div>

    <div class="ribbon-spacer" />

    <!-- Estado rápido -->
    <div class="ribbon-status">
      <button
        class="crs-pill"
        @click="$emit('toggle-utm-zone')"
        title="Cambiar Zona UTM de Panamá (17N / 18N)"
      >
        UTM {{ utmZone }}N
      </button>
      <div class="pts-pill" :title="activeFileName ? `${activeFileName} · ${visibleCount} de ${totalCount} pts` : `Mostrando ${visibleCount} de ${totalCount} puntos COGO`">
        <span class="dot" :class="{ on: visibleCount > 0 }" />
        <span>{{ visibleCount }}/{{ totalCount }} pts</span>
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
import type { SurveyDisplayOptions } from '@/types/survey';

const props = defineProps<{
  toolspaceOpen: boolean;
  display: SurveyDisplayOptions;
  utmZone: 17 | 18;
  visibleCount: number;
  totalCount: number;
  activeFileName: string;
}>();

const emit = defineEmits<{
  (e: 'open-cad-file', file: File): void;
  (e: 'new-drawing'): void;
  (e: 'open-import'): void;
  (e: 'new-group'): void;
  (e: 'load-demo'): void;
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
  if (d.showPointNumber && d.showElevation && d.showDescription) return 'Etq: #,Z,D';
  if (d.showPointNumber && d.showDescription) return 'Etq: #,D';
  if (d.showPointNumber) return 'Etq: #';
  return 'Etq: Off';
});
</script>
