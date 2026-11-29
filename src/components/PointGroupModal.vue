<template>
  <div v-if="open" class="modal-backdrop" @click.self="$emit('close')">
    <div class="modal-card">
      <div class="modal-head">
        <div>
          <h3>🗂️ {{ editingGroup ? 'Editar Grupo de Puntos' : 'Nuevo Grupo de Puntos' }}</h3>
          <p>Filtra puntos COGO por código, rango numérico o selección para encender/apagar en 1 clic.</p>
        </div>
        <button class="ts-close" @click="$emit('close')">✕</button>
      </div>

      <div class="modal-body">
        <div class="form-row-2">
          <div class="field">
            <label>Nombre del Grupo</label>
            <input
              v-model="form.name"
              type="text"
              class="ts-input"
              placeholder="Ej. Mojones y BMs"
              :disabled="Boolean(editingGroup?.isDefaultAll)"
            />
          </div>
          <div class="field">
            <label>Color de capa CAD</label>
            <div class="color-swatches">
              <button
                v-for="hex in palette"
                :key="hex"
                type="button"
                class="swatch"
                :class="{ active: form.color.toLowerCase() === hex.toLowerCase() }"
                :style="{ backgroundColor: hex }"
                @click="form.color = hex"
              />
              <input v-model="form.color" type="color" class="color-native" title="Color personalizado" />
            </div>
          </div>
        </div>

        <div v-if="!editingGroup?.isDefaultAll" class="field">
          <label>Tipo de Filtro</label>
          <div class="filter-pills">
            <button
              type="button"
              class="fpill"
              :class="{ active: form.filterType === 'code' }"
              @click="form.filterType = 'code'"
            >
              Por Código / Desc.
            </button>
            <button
              type="button"
              class="fpill"
              :class="{ active: form.filterType === 'range' }"
              @click="form.filterType = 'range'"
            >
              Por Rango (#)
            </button>
            <button
              type="button"
              class="fpill"
              :class="{ active: form.filterType === 'selection' }"
              @click="form.filterType = 'selection'"
            >
              Selección Manual
            </button>
          </div>
        </div>

        <!-- Filtro por Código -->
        <div v-if="form.filterType === 'code'" class="field">
          <label>Códigos separados por coma (soporta comodines como MOJ*)</label>
          <input
            v-model="codesInput"
            type="text"
            class="ts-input mono"
            placeholder="Ej. MOJ, BM, LIND*"
          />
          <div v-if="availableCodes.length > 0" class="code-chips">
            <span class="chips-label">Códigos detectados:</span>
            <button
              v-for="item in availableCodes"
              :key="item.code"
              type="button"
              class="chip"
              :class="{ active: parsedCodes.includes(item.code) }"
              @click="toggleCodeChip(item.code)"
            >
              {{ item.code }} <small>({{ item.count }})</small>
            </button>
          </div>
        </div>

        <!-- Filtro por Rango -->
        <div v-else-if="form.filterType === 'range'" class="field">
          <label>Rangos o números de punto</label>
          <input
            v-model="form.rangeSpec"
            type="text"
            class="ts-input mono"
            placeholder="Ej. 1-10, 15, 22-30"
          />
        </div>

        <!-- Filtro por Selección Manual -->
        <div v-else-if="form.filterType === 'selection'" class="field">
          <label>Puntos seleccionados ({{ form.selectedUids.length }})</label>
          <div class="selection-box">
            <label v-for="pt in points" :key="pt.uid" class="sel-item">
              <input type="checkbox" :value="pt.uid" v-model="form.selectedUids" />
              <span class="mono">#{{ pt.idLabel }}</span>
              <span class="sel-desc">{{ pt.desc || 'Sin desc.' }}</span>
            </label>
          </div>
        </div>

        <div class="form-row-2">
          <label class="ts-check-row">
            <input type="checkbox" v-model="form.showLabels" />
            <span>Mostrar etiquetas (#, Z, Desc.)</span>
          </label>
          <div class="field-inline">
            <label>Tamaño marcador</label>
            <input type="range" min="0.5" max="2.2" step="0.1" v-model.number="form.markerScale" />
            <span class="mono">{{ form.markerScale.toFixed(1) }}x</span>
          </div>
        </div>

        <div class="preview-bar">
          🎯 Coinciden <strong>{{ previewMatchCount }}</strong> de {{ points.length }} puntos COGO
        </div>
      </div>

      <div class="modal-foot">
        <button class="tbtn" @click="$emit('close')">Cancelar</button>
        <button class="tbtn tbtn-primary" :disabled="!form.name.trim()" @click="save">
          {{ editingGroup ? 'Guardar Cambios' : 'Crear Grupo' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { CogoPoint, PointGroup, PointGroupFilterType } from '@/types/survey';
import {
  buildGroupLayerName,
  extractUniqueCodes,
  GROUP_COLOR_PALETTE,
  pointMatchesGroup
} from '@/services/pointGroupEngine';

const props = defineProps<{
  open: boolean;
  points: CogoPoint[];
  editingGroup: PointGroup | null;
  presetSelectionUids?: string[];
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'save', group: Omit<PointGroup, 'id' | 'priority'> & { id?: string }): void;
}>();

const palette = GROUP_COLOR_PALETTE;
const codesInput = ref('');

const form = reactive<{
  name: string;
  color: string;
  filterType: PointGroupFilterType;
  rangeSpec: string;
  selectedUids: string[];
  showLabels: boolean;
  markerScale: number;
  visible: boolean;
}>({
  name: '',
  color: '#f59e0b',
  filterType: 'code',
  rangeSpec: '1-10',
  selectedUids: [],
  showLabels: true,
  markerScale: 1.0,
  visible: true
});

watch(
  () => [props.open, props.editingGroup, props.presetSelectionUids] as const,
  ([isOpen, grp, preset]) => {
    if (!isOpen) return;
    if (grp) {
      form.name = grp.name;
      form.color = grp.color;
      form.filterType = grp.filterType;
      codesInput.value = grp.codes.join(', ');
      form.rangeSpec = grp.rangeSpec;
      form.selectedUids = [...grp.selectedUids];
      form.showLabels = grp.showLabels;
      form.markerScale = grp.markerScale;
      form.visible = grp.visible;
    } else if (preset && preset.length > 0) {
      form.name = `Selección (${preset.length} pts)`;
      form.color = '#ec4899';
      form.filterType = 'selection';
      codesInput.value = '';
      form.rangeSpec = '';
      form.selectedUids = [...preset];
      form.showLabels = true;
      form.markerScale = 1.1;
      form.visible = true;
    } else {
      form.name = '';
      form.color = palette[Math.floor(Math.random() * 6)];
      form.filterType = 'code';
      codesInput.value = '';
      form.rangeSpec = '1-10';
      form.selectedUids = [];
      form.showLabels = true;
      form.markerScale = 1.0;
      form.visible = true;
    }
  },
  { immediate: true }
);

const availableCodes = computed(() => extractUniqueCodes(props.points));

const parsedCodes = computed(() =>
  codesInput.value
    .split(/[,;]+/)
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean)
);

function toggleCodeChip(code: string) {
  const current = new Set(parsedCodes.value);
  if (current.has(code)) current.delete(code);
  else current.add(code);
  codesInput.value = Array.from(current).join(', ');
  if (!form.name.trim() && current.size > 0) {
    form.name = `Grupo ${Array.from(current).slice(0, 2).join(' + ')}`;
  }
}

const previewMatchCount = computed(() => {
  const candidate: PointGroup = {
    id: 'preview',
    name: form.name,
    layerName: 'PREVIEW',
    visible: true,
    color: form.color,
    filterType: form.filterType,
    codes: parsedCodes.value,
    rangeSpec: form.rangeSpec,
    selectedUids: form.selectedUids,
    showLabels: form.showLabels,
    markerScale: form.markerScale,
    priority: 1
  };
  return props.points.filter((pt) => pointMatchesGroup(pt, candidate)).length;
});

function save() {
  const name = form.name.trim();
  if (!name) return;
  const isDefaultAll = Boolean(props.editingGroup?.isDefaultAll);
  emit('save', {
    id: props.editingGroup?.id,
    name,
    layerName: buildGroupLayerName(name, isDefaultAll),
    visible: form.visible,
    color: form.color,
    filterType: isDefaultAll ? 'all' : form.filterType,
    codes: parsedCodes.value,
    rangeSpec: form.rangeSpec.trim(),
    selectedUids: [...form.selectedUids],
    showLabels: form.showLabels,
    markerScale: form.markerScale,
    isDefaultAll
  });
}
</script>
