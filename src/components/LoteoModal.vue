<template>
  <dialog
    ref="dialogEl"
    class="native-cad-dialog"
    aria-labelledby="loteo-dialog-title"
    closedby="any"
    @close="onNativeClose"
    @pointerdown="onPointerDown"
    @pointerup="onPointerUp"
  >
    <div class="modal-head">
      <h1 id="loteo-dialog-title" class="dialog-h1">✂️ Loteo y Segregación Catastral (LOTE)</h1>
      <button type="button" class="ts-close" aria-label="Cerrar ventana" @click="requestClose">✕</button>
    </div>

    <div class="modal-body">
      <div v-if="!metrics || !metrics.closed || metrics.areaM2 <= 0" class="modal-warn">
        ⚠️ Se requiere un polígono cerrado válido (mínimo 3 vértices) para subdividir o segregar.
        Usa <strong>Demo UTM</strong>, crea un polígono desde un grupo de mojones o selecciona una polilínea en el CAD.
      </div>

      <template v-else>
        <!-- Resumen de la finca madre -->
        <div class="loteo-parent-card">
          <div class="loteo-parent-title">Finca Madre · {{ parcelName }}</div>
          <div class="loteo-parent-stats">
            <span><strong>{{ formatNumber(metrics.areaM2, 2) }} m²</strong></span>
            <span>{{ metrics.anatiAreaText }}</span>
            <span>Perím: {{ formatNumber(metrics.perimeter, 2) }} m</span>
          </div>
        </div>

        <!-- Modo de subdivisión -->
        <div class="field-group">
          <label>Método de Subdivisión ANATI</label>
          <div class="radio-row">
            <label class="radio-card" :class="{ active: mode === 'equal-count' }">
              <input v-model="mode" type="radio" value="equal-count" />
              <span>N Lotes de Área Igual</span>
            </label>
            <label class="radio-card" :class="{ active: mode === 'segregate-area' }">
              <input v-model="mode" type="radio" value="segregate-area" />
              <span>Segregar Área Exacta + Resto</span>
            </label>
          </div>
        </div>

        <!-- Parámetros según modo -->
        <div v-if="mode === 'equal-count'" class="field-grid-2">
          <div class="field-group">
            <label for="loteo-count">Cantidad de Lotes (2–20)</label>
            <input
              id="loteo-count"
              v-model.number="numLots"
              type="number"
              min="2"
              max="20"
              step="1"
              class="ts-input"
              autofocus
            />
          </div>
          <div class="field-group">
            <label for="loteo-prefix">Prefijo de Nombres</label>
            <input
              id="loteo-prefix"
              v-model="namePrefix"
              type="text"
              class="ts-input"
              placeholder="Ej. LOTE"
            />
          </div>
        </div>

        <div v-else class="field-grid-2">
          <div class="field-group">
            <label for="loteo-target-area">Área a Segregar (m²)</label>
            <input
              id="loteo-target-area"
              v-model.number="targetAreaM2"
              type="number"
              min="1"
              :max="Math.max(1, Math.floor(metrics.areaM2 - 1))"
              step="1"
              class="ts-input"
              autofocus
            />
          </div>
          <div class="field-group">
            <label>Equivalencia Rápida</label>
            <div class="preset-chips">
              <button type="button" class="chip" @click="targetAreaM2 = Math.round(metrics.areaM2 * 0.25)">25%</button>
              <button type="button" class="chip" @click="targetAreaM2 = Math.round(metrics.areaM2 * 0.5)">50%</button>
              <button type="button" class="chip" @click="targetAreaM2 = Math.min(1000, Math.round(metrics.areaM2 * 0.4))">1,000 m²</button>
            </div>
          </div>
        </div>

        <!-- Azimut del corte -->
        <div class="field-group">
          <label for="loteo-az">
            Azimut de Líneas Divisorias: <strong class="mono">{{ cutAzimuthDeg.toFixed(1) }}°</strong>
          </label>
          <div class="az-row">
            <input
              id="loteo-az"
              v-model.number="cutAzimuthDeg"
              type="range"
              min="0"
              max="359"
              step="0.5"
              class="az-slider"
            />
            <input
              v-model.number="cutAzimuthDeg"
              type="number"
              min="0"
              max="360"
              step="0.5"
              class="ts-input az-num"
            />
          </div>
          <div class="preset-chips">
            <button type="button" class="chip" @click="cutAzimuthDeg = 0">N–S (0°)</button>
            <button type="button" class="chip" @click="cutAzimuthDeg = 90">E–W (90°)</button>
            <button
              v-if="firstLegAz !== null"
              type="button"
              class="chip"
              @click="cutAzimuthDeg = Number(firstLegAz.toFixed(1))"
            >
              Paralelo Lado 1–2 ({{ firstLegAz.toFixed(1) }}°)
            </button>
            <button
              v-if="perpFirstLegAz !== null"
              type="button"
              class="chip"
              @click="cutAzimuthDeg = Number(perpFirstLegAz.toFixed(1))"
            >
              Perpendicular Lado 1–2 ({{ perpFirstLegAz.toFixed(1) }}°)
            </button>
          </div>
        </div>

        <label class="ts-check-row">
          <input v-model="showLotBearings" type="checkbox" />
          <span>Acotar rumbos y distancias dentro de cada lote (TOPO_LOTES_LBL)</span>
        </label>

        <!-- Vista previa en vivo de los lotes resultantes -->
        <div v-if="preview.ok" class="loteo-preview">
          <div class="preview-summary">
            <span>Vista previa: <strong>{{ preview.result.lots.length }} lotes</strong> · {{ preview.result.cutVertices.length }} mojones de corte</span>
          </div>
          <div class="loteo-preview-list">
            <div v-for="lot in preview.result.lots" :key="lot.id" class="loteo-row">
              <span class="color-dot" :style="{ backgroundColor: lot.color }" />
              <span class="loteo-name">{{ lot.name }}</span>
              <span class="mono loteo-area">{{ formatNumber(lot.metrics.areaM2, 2) }} m²</span>
              <span class="mono loteo-anati">{{ lot.metrics.anatiAreaText }}</span>
            </div>
          </div>
        </div>
        <div v-else class="modal-warn">{{ preview.error }}</div>
      </template>
    </div>

    <div class="modal-foot">
      <button type="button" class="tbtn" @click="requestClose">Cancelar</button>
      <button
        type="button"
        class="tbtn tbtn-primary"
        :disabled="!preview.ok"
        @click="confirmApply"
      >
        ✂️ Aplicar Loteo en CAD
      </button>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { LotDivisionMode, LotSubdivisionResult, PolygonMetrics } from '@/types/survey';
import { formatNumber, normAzimuth, subdividePolygon } from '@/services/cadastralEngine';

const props = defineProps<{
  open: boolean;
  metrics: PolygonMetrics | null;
  parcelName: string;
  secDecimals: 0 | 1;
  initialShowLotBearings: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'apply', payload: { result: LotSubdivisionResult; showLotBearings: boolean }): void;
}>();

const dialogEl = ref<HTMLDialogElement | null>(null);
const mode = ref<LotDivisionMode>('equal-count');
const numLots = ref(2);
const namePrefix = ref('LOTE');
const targetAreaM2 = ref(1000);
const cutAzimuthDeg = ref(0);
const showLotBearings = ref(false);
let pressedOutside = false;

const firstLegAz = computed(() => {
  if (!props.metrics || props.metrics.legs.length === 0) return null;
  return props.metrics.legs[0].azimuthDeg;
});

const perpFirstLegAz = computed(() => {
  if (firstLegAz.value === null) return null;
  return normAzimuth(firstLegAz.value + 90);
});

watch(
  () => props.open,
  (isOpen) => {
    const el = dialogEl.value;
    if (!el) return;
    if (isOpen) {
      showLotBearings.value = props.initialShowLotBearings;
      if (props.metrics && props.metrics.areaM2 > 10) {
        targetAreaM2.value = Math.round(props.metrics.areaM2 / 2);
      }
      if (perpFirstLegAz.value !== null && cutAzimuthDeg.value === 0) {
        cutAzimuthDeg.value = Number(perpFirstLegAz.value.toFixed(1));
      }
      if (!el.open) {
        el.showModal();
      }
    } else if (el.open) {
      el.close();
    }
  }
);

const preview = computed(() => {
  if (!props.metrics || !props.metrics.closed || props.metrics.vertices.length < 3) {
    return { ok: false as const, error: 'Polígono cerrado no disponible.' };
  }
  return subdividePolygon({
    vertices: props.metrics.vertices,
    mode: mode.value,
    numLots: numLots.value,
    targetAreaM2: targetAreaM2.value,
    cutAzimuthDeg: cutAzimuthDeg.value,
    namePrefix: namePrefix.value,
    secDecimals: props.secDecimals
  });
});

function requestClose() {
  const el = dialogEl.value;
  if (el?.open) el.close();
  emit('close');
}

function onNativeClose() {
  if (dialogEl.value) dialogEl.value.returnValue = '';
  emit('close');
}

// Fallback light-dismiss for browsers without native `closedby="any"` (e.g. Safari)
function isPointerOutside(e: PointerEvent): boolean {
  const el = dialogEl.value;
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}

function onPointerDown(e: PointerEvent) {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    pressedOutside = isPointerOutside(e);
  }
}

function onPointerUp(e: PointerEvent) {
  if (!('closedBy' in HTMLDialogElement.prototype) && pressedOutside && isPointerOutside(e)) {
    requestClose();
  }
  pressedOutside = false;
}

function confirmApply() {
  if (!preview.value.ok) return;
  emit('apply', {
    result: preview.value.result,
    showLotBearings: showLotBearings.value
  });
  requestClose();
}
</script>
