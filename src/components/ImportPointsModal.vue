<template>
  <div v-if="open" class="modal-backdrop" @click.self="$emit('close')">
    <div class="modal-card modal-lg">
      <div class="modal-head">
        <div>
          <h3>📍 Importar Puntos COGO (CSV / TXT)</h3>
          <p>Carga archivos de estación total, GNSS RTK o pega tus coordenadas directamente.</p>
        </div>
        <button class="ts-close" @click="$emit('close')">✕</button>
      </div>

      <div class="modal-body">
        <div class="form-row-2">
          <div class="field">
            <label>Formato de columnas</label>
            <select v-model="format" class="ts-select">
              <option value="PENZD">PENZD (Punto, Este, Norte, Cota Z, Desc.)</option>
              <option value="PNEZD">PNEZD (Punto, Norte, Este, Cota Z, Desc.)</option>
              <option value="ENZ">ENZ (Este, Norte, Cota Z, [Desc.])</option>
              <option value="NEZ">NEZ (Norte, Este, Cota Z, [Desc.])</option>
              <option value="EN">EN (Este, Norte, [Desc.])</option>
              <option value="NE">NE (Norte, Este, [Desc.])</option>
            </select>
          </div>
          <div class="field">
            <label>Archivo de campo (.csv, .txt, .pts)</label>
            <input type="file" accept=".csv,.txt,.pts,.asc" class="file-input" @change="onFilePick" />
          </div>
        </div>

        <div class="field">
          <div class="field-head">
            <label>Datos de puntos (delimitador automático: coma, punto y coma, tab o espacio)</label>
            <button type="button" class="link-btn" @click="fillSampleText">Pegar muestra PENZD</button>
          </div>
          <textarea
            v-model="rawText"
            rows="6"
            class="ts-textarea mono"
            placeholder="1, 342500.000, 932560.000, 44.520, MOJ&#10;2, 342542.650, 932556.840, 44.910, MOJ&#10;3, 342512.000, 932588.000, 45.180, TN"
          />
        </div>

        <div class="import-options">
          <label class="ts-check-row">
            <input type="checkbox" v-model="replaceExisting" />
            <span>Reemplazar puntos existentes (desmarcado = agregar a los actuales)</span>
          </label>
          <label class="ts-check-row">
            <input type="checkbox" v-model="autoCreateGroups" />
            <span>Crear automáticamente Grupos de Puntos por código de descripción</span>
          </label>
        </div>

        <div class="preview-bar">
          <span class="preview-stat">
            ✅ <strong>{{ parsed.points.length }}</strong> puntos válidos detectados
          </span>
          <span v-if="parsed.skippedLines > 0" class="preview-warn">
            ({{ parsed.skippedLines }} líneas omitidas / encabezados)
          </span>
        </div>

        <div v-if="parsed.points.length > 0" class="preview-table-wrap">
          <table class="pts-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Este (X)</th>
                <th>Norte (Y)</th>
                <th>Cota Z</th>
                <th>Descripción</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="pt in parsed.points.slice(0, 8)" :key="pt.uid">
                <td class="mono">{{ pt.idLabel }}</td>
                <td class="mono">{{ pt.e.toFixed(3) }}</td>
                <td class="mono">{{ pt.n.toFixed(3) }}</td>
                <td class="mono">{{ pt.z.toFixed(3) }}</td>
                <td>{{ pt.desc || '—' }}</td>
              </tr>
            </tbody>
          </table>
          <div v-if="parsed.points.length > 8" class="preview-more">
            ... y {{ parsed.points.length - 8 }} puntos adicionales
          </div>
        </div>
      </div>

      <div class="modal-foot">
        <button class="tbtn" @click="$emit('close')">Cancelar</button>
        <button
          class="tbtn tbtn-primary"
          :disabled="parsed.points.length === 0"
          @click="confirmImport"
        >
          Importar {{ parsed.points.length }} Puntos al CAD
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { CogoPoint, CsvFormat } from '@/types/survey';
import { parseSurveyText } from '@/services/csvParser';

const props = defineProps<{
  open: boolean;
  nextNum: number;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (
    e: 'import',
    payload: {
      points: CogoPoint[];
      replaceExisting: boolean;
      autoCreateGroups: boolean;
    }
  ): void;
}>();

const format = ref<CsvFormat>('PENZD');
const rawText = ref('');
const replaceExisting = ref(false);
const autoCreateGroups = ref(true);

const parsed = computed(() =>
  parseSurveyText(rawText.value, format.value, replaceExisting.value ? 1 : props.nextNum)
);

function onFilePick(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    rawText.value = String(reader.result || '');
  };
  reader.readAsText(file);
}

function fillSampleText() {
  format.value = 'PENZD';
  rawText.value = [
    'Pto,Este,Norte,Cota,Desc',
    '101,342505.250,932565.120,44.610,MOJ',
    '102,342555.800,932562.450,45.120,MOJ',
    '103,342560.100,932610.300,46.040,MOJ',
    '104,342508.900,932612.800,45.580,MOJ',
    '105,342530.400,932585.200,45.320,TN',
    '106,342542.100,932592.700,45.650,ARB MANGO',
    '107,342502.000,932558.500,44.390,POSTE ELEC'
  ].join('\n');
}

function confirmImport() {
  if (parsed.value.points.length === 0) return;
  emit('import', {
    points: parsed.value.points,
    replaceExisting: replaceExisting.value,
    autoCreateGroups: autoCreateGroups.value
  });
  rawText.value = '';
}
</script>
