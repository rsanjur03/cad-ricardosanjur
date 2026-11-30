<template>
  <dialog
    ref="dialogEl"
    class="native-cad-dialog native-cad-dialog-xl"
    aria-labelledby="profile-dialog-title"
    closedby="any"
    @close="onNativeClose"
    @pointerdown="onPointerDown"
    @pointerup="onPointerUp"
  >
    <div class="modal-head">
      <h1 id="profile-dialog-title" class="dialog-h1">
        📈 Perfil Longitudinal · {{ alignment?.name || 'Eje' }}
      </h1>
      <button type="button" class="ts-close" aria-label="Cerrar perfil" @click="requestClose">✕</button>
    </div>

    <div class="modal-body">
      <div v-if="!alignment || !profile" class="modal-warn">
        ⚠️ Genera un Alineamiento (<code>EJE</code>) primero para visualizar el perfil longitudinal.
      </div>

      <template v-else>
        <!-- Controles de Rasante y Escala -->
        <div class="prof-controls">
          <div class="field-group">
            <label for="prof-z-start">Rasante Inicio (m)</label>
            <input
              id="prof-z-start"
              type="number"
              step="0.05"
              class="ts-input"
              :value="profile.startDesignZ.toFixed(2)"
              autofocus
              @change="$emit('update-civil', { designStartZ: Number(($event.target as HTMLInputElement).value) })"
            />
          </div>
          <div class="field-group">
            <label for="prof-z-end">Rasante Fin (m)</label>
            <input
              id="prof-z-end"
              type="number"
              step="0.05"
              class="ts-input"
              :value="profile.endDesignZ.toFixed(2)"
              @change="$emit('update-civil', { designEndZ: Number(($event.target as HTMLInputElement).value) })"
            />
          </div>
          <div class="field-group">
            <label for="prof-exag">Exageración V:H</label>
            <select
              id="prof-exag"
              class="ts-select"
              :value="civil.profileExaggeration"
              @change="$emit('update-civil', { profileExaggeration: Number(($event.target as HTMLSelectElement).value) })"
            >
              <option :value="1">1 : 1</option>
              <option :value="2">2 : 1</option>
              <option :value="5">5 : 1 (Estándar)</option>
              <option :value="10">10 : 1</option>
            </select>
          </div>
          <div class="prof-kpis">
            <div class="prof-kpi">
              <span class="anati-lbl">Pend. Rasante</span>
              <span class="mono prof-kpi-val">{{ profile.designGradePct.toFixed(2) }}%</span>
            </div>
            <div class="prof-kpi">
              <span class="anati-lbl">Corte Máx</span>
              <span class="mono prof-kpi-cut">-{{ profile.maxCut.toFixed(2) }} m</span>
            </div>
            <div class="prof-kpi">
              <span class="anati-lbl">Relleno Máx</span>
              <span class="mono prof-kpi-fill">+{{ profile.maxFill.toFixed(2) }} m</span>
            </div>
          </div>
        </div>

        <!-- Gráfico SVG de Ingeniería -->
        <div class="prof-svg-wrap">
          <svg
            :viewBox="`0 0 ${svgW} ${svgH}`"
            class="prof-svg"
            role="img"
            :aria-label="`Gráfico de perfil longitudinal de ${alignment.name}`"
          >
            <!-- Fondo -->
            <rect :x="padL" :y="padT" :width="plotW" :height="plotH" fill="#0b111d" stroke="#2a3952" stroke-width="1" />

            <!-- Cuadrícula horizontal (Cotas Z) -->
            <g v-for="zLine in yGridLines" :key="'y-' + zLine.z">
              <line
                :x1="padL"
                :y1="zLine.y"
                :x2="padL + plotW"
                :y2="zLine.y"
                stroke="#1e293b"
                stroke-dasharray="3,3"
                stroke-width="1"
              />
              <text
                :x="padL - 7"
                :y="zLine.y + 3.5"
                text-anchor="end"
                fill="#94a3b8"
                font-size="10"
                font-family="Consolas, monospace"
              >
                {{ zLine.z.toFixed(1) }}
              </text>
            </g>

            <!-- Cuadrícula vertical (Estaciones) -->
            <g v-for="tk in xGridLines" :key="'x-' + tk.station">
              <line
                :x1="tk.x"
                :y1="padT"
                :x2="tk.x"
                :y2="padT + plotH"
                stroke="#1e293b"
                stroke-dasharray="3,3"
                stroke-width="1"
              />
              <text
                :x="tk.x"
                :y="padT + plotH + 15"
                text-anchor="middle"
                fill="#cbd5e1"
                font-size="10"
                font-family="Consolas, monospace"
              >
                {{ tk.label }}
              </text>
            </g>

            <!-- Zonas sombreadas Corte (rojo) y Relleno (verde) -->
            <polygon
              v-for="(poly, idx) in cutFillPolys"
              :key="'cf-' + idx"
              :points="poly.points"
              :fill="poly.type === 'cut' ? 'rgba(239, 68, 68, 0.25)' : 'rgba(34, 197, 94, 0.25)'"
            />

            <!-- Línea de Terreno Natural (TN) -->
            <polyline
              v-if="tnSvgPoints"
              :points="tnSvgPoints"
              fill="none"
              stroke="#22c55e"
              stroke-width="2.2"
              stroke-linejoin="round"
            />

            <!-- Línea de Rasante de Diseño -->
            <line
              :x1="rasSvg.x1"
              :y1="rasSvg.y1"
              :x2="rasSvg.x2"
              :y2="rasSvg.y2"
              stroke="#f472b6"
              stroke-width="2"
              stroke-dasharray="7,4"
            />

            <!-- Leyenda -->
            <g :transform="`translate(${padL + 10}, ${padT + 14})`">
              <rect x="-4" y="-10" width="236" height="18" rx="4" fill="rgba(15,23,42,0.85)" stroke="#2b3b55" />
              <line x1="2" y1="-1" x2="18" y2="-1" stroke="#22c55e" stroke-width="2.5" />
              <text x="23" y="2" fill="#e2e8f0" font-size="10">Terreno (TN)</text>
              <line x1="98" y1="-1" x2="114" y2="-1" stroke="#f472b6" stroke-width="2" stroke-dasharray="4,2" />
              <text x="119" y="2" fill="#e2e8f0" font-size="10">Rasante</text>
              <rect x="168" y="-5" width="8" height="8" fill="rgba(239,68,68,0.6)" />
              <text x="179" y="2" fill="#fca5a5" font-size="9.5">Corte</text>
              <rect x="206" y="-5" width="8" height="8" fill="rgba(34,197,94,0.6)" />
              <text x="217" y="2" fill="#86efac" font-size="9.5">Rell.</text>
            </g>
          </svg>
        </div>

        <!-- Tabla resumida de estaciones -->
        <div class="prof-table-wrap">
          <table class="pts-table">
            <thead>
              <tr>
                <th>Estación</th>
                <th>Cota TN (m)</th>
                <th>Rasante (m)</th>
                <th>Corte (-) / Rell. (+)</th>
                <th>Pend. TN</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="s in keySamples" :key="s.station">
                <td class="mono col-id">{{ s.stationLabel }}</td>
                <td class="mono">{{ s.terrainZ !== null ? s.terrainZ.toFixed(3) : '—' }}</td>
                <td class="mono">{{ s.designZ.toFixed(3) }}</td>
                <td
                  class="mono"
                  :class="{
                    'prof-kpi-cut': s.cutFill !== null && s.cutFill < -0.005,
                    'prof-kpi-fill': s.cutFill !== null && s.cutFill > 0.005
                  }"
                >
                  {{ s.cutFill !== null ? `${s.cutFill >= 0 ? '+' : ''}${s.cutFill.toFixed(3)} m` : '—' }}
                </td>
                <td class="mono">{{ s.slopePct !== null ? `${s.slopePct.toFixed(1)}%` : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>

    <div class="modal-foot">
      <button type="button" class="tbtn" @click="$emit('export-profile-csv')" :disabled="!profile">
        📄 Exportar CSV
      </button>
      <button
        type="button"
        class="tbtn tbtn-primary"
        :disabled="!profile"
        @click="insertIntoCad"
      >
        📐 {{ civil.showProfileInCad ? 'Actualizar Perfil en CAD' : 'Insertar Perfil en CAD' }}
      </button>
      <button type="button" class="tbtn" @click="requestClose">Cerrar</button>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { AlignmentModel, CivilState, LongitudinalProfile } from '@/types/survey';

const props = defineProps<{
  open: boolean;
  alignment: AlignmentModel | null;
  profile: LongitudinalProfile | null;
  civil: CivilState;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'update-civil', patch: Partial<CivilState>): void;
  (e: 'insert-in-cad'): void;
  (e: 'export-profile-csv'): void;
}>();

const dialogEl = ref<HTMLDialogElement | null>(null);
let pressedOutside = false;

const svgW = 760;
const svgH = 260;
const padL = 52;
const padR = 20;
const padT = 18;
const padB = 30;
const plotW = svgW - padL - padR;
const plotH = svgH - padT - padB;

watch(
  () => props.open,
  (isOpen) => {
    const el = dialogEl.value;
    if (!el) return;
    if (isOpen && !el.open) el.showModal();
    else if (!isOpen && el.open) el.close();
  }
);

const zBounds = computed(() => {
  if (!props.profile) return { minZ: 0, maxZ: 10 };
  const minZ = Math.floor((props.profile.minZ - 0.5) * 2) / 2;
  const maxZ = Math.ceil((props.profile.maxZ + 0.5) * 2) / 2;
  return { minZ, maxZ: Math.max(minZ + 1, maxZ) };
});

function sx(station: number): number {
  if (!props.alignment) return padL;
  const frac = (station - props.alignment.startStation) / Math.max(props.alignment.totalLength, 1e-6);
  return padL + frac * plotW;
}

function sy(z: number): number {
  const { minZ, maxZ } = zBounds.value;
  const frac = (z - minZ) / Math.max(maxZ - minZ, 1e-6);
  return padT + plotH - frac * plotH;
}

const yGridLines = computed(() => {
  const { minZ, maxZ } = zBounds.value;
  const span = maxZ - minZ;
  const step = span <= 3 ? 0.5 : span <= 8 ? 1 : span <= 20 ? 2 : 5;
  const out: Array<{ z: number; y: number }> = [];
  for (let z = Math.ceil(minZ / step) * step; z <= maxZ + 1e-6; z += step) {
    out.push({ z, y: sy(z) });
  }
  return out;
});

const xGridLines = computed(() => {
  if (!props.alignment) return [];
  const ticks = props.alignment.ticks;
  // Avoid overlapping x-axis text if many stations
  const stride = ticks.length > 10 ? Math.ceil(ticks.length / 8) : 1;
  return ticks
    .filter((_, i) => i === 0 || i === ticks.length - 1 || i % stride === 0)
    .map((t) => ({ station: t.station, label: t.label, x: sx(t.station) }));
});

const tnSvgPoints = computed(() => {
  if (!props.profile) return '';
  return props.profile.samples
    .filter((s) => s.terrainZ !== null)
    .map((s) => `${sx(s.station).toFixed(1)},${sy(s.terrainZ as number).toFixed(1)}`)
    .join(' ');
});

const rasSvg = computed(() => {
  if (!props.alignment || !props.profile) return { x1: padL, y1: padT, x2: padL, y2: padT };
  return {
    x1: sx(props.alignment.startStation),
    y1: sy(props.profile.startDesignZ),
    x2: sx(props.alignment.startStation + props.alignment.totalLength),
    y2: sy(props.profile.endDesignZ)
  };
});

const cutFillPolys = computed(() => {
  if (!props.profile) return [];
  const valid = props.profile.samples.filter((s) => s.terrainZ !== null);
  const out: Array<{ type: 'cut' | 'fill'; points: string }> = [];
  for (let i = 0; i < valid.length - 1; i++) {
    const a = valid[i];
    const b = valid[i + 1];
    const avgDiff = ((a.cutFill ?? 0) + (b.cutFill ?? 0)) / 2;
    const type: 'cut' | 'fill' = avgDiff < 0 ? 'cut' : 'fill';
    const pts = [
      `${sx(a.station).toFixed(1)},${sy(a.terrainZ as number).toFixed(1)}`,
      `${sx(b.station).toFixed(1)},${sy(b.terrainZ as number).toFixed(1)}`,
      `${sx(b.station).toFixed(1)},${sy(b.designZ).toFixed(1)}`,
      `${sx(a.station).toFixed(1)},${sy(a.designZ).toFixed(1)}`
    ].join(' ');
    out.push({ type, points: pts });
  }
  return out;
});

const keySamples = computed(() => {
  if (!props.profile || !props.alignment) return [];
  const tickSet = new Set(props.alignment.ticks.map((t) => Math.round(t.station * 10)));
  const filtered = props.profile.samples.filter((s) => tickSet.has(Math.round(s.station * 10)));
  return filtered.length >= 2 ? filtered : props.profile.samples;
});

function insertIntoCad() {
  emit('insert-in-cad');
  requestClose();
}

function requestClose() {
  const el = dialogEl.value;
  if (el?.open) el.close();
  emit('close');
}

function onNativeClose() {
  if (dialogEl.value) dialogEl.value.returnValue = '';
  emit('close');
}

function isPointerOutside(e: PointerEvent): boolean {
  const el = dialogEl.value;
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}

function onPointerDown(e: PointerEvent) {
  if (!('closedBy' in HTMLDialogElement.prototype)) pressedOutside = isPointerOutside(e);
}

function onPointerUp(e: PointerEvent) {
  if (!('closedBy' in HTMLDialogElement.prototype) && pressedOutside && isPointerOutside(e)) {
    requestClose();
  }
  pressedOutside = false;
}
</script>
