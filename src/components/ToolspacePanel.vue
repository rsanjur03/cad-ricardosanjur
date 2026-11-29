<template>
  <aside class="toolspace" aria-label="Toolspace de Topografía">
    <div class="ts-header">
      <div class="ts-title-row">
        <span class="ts-title">TOOLSPACE</span>
        <span class="ts-subtitle" :title="activeFileName || 'Prospector · Topografía'">{{ activeFileName || 'Prospector · Topografía' }}</span>
      </div>
      <button class="ts-close" @click="$emit('close')" title="Ocultar Toolspace">✕</button>
    </div>

    <div class="ts-tabs">
      <button
        class="ts-tab"
        :class="{ active: activeTab === 'groups' }"
        @click="activeTab = 'groups'"
      >
        Grupos <span class="badge">{{ groups.length }}</span>
      </button>
      <button
        class="ts-tab"
        :class="{ active: activeTab === 'points' }"
        @click="activeTab = 'points'"
      >
        Puntos <span class="badge">{{ points.length }}</span>
      </button>
      <button
        class="ts-tab"
        :class="{ active: activeTab === 'layers' }"
        @click="activeTab = 'layers'"
      >
        Capas <span class="badge">{{ cadLayers.length }}</span>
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

    <!-- TAB 3: CAPAS CAD (DWG/DXF) -->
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
import { computed, reactive, ref } from 'vue';
import type {
  CadLayerRow,
  CogoPoint,
  PointGroup,
  SurveyDisplayOptions
} from '@/types/survey';
import {
  describeGroupFilter,
  type PointAssignment
} from '@/services/pointGroupEngine';

const props = defineProps<{
  points: CogoPoint[];
  groups: PointGroup[];
  assignments: PointAssignment[];
  matchedCounts: Record<string, number>;
  ownedCounts: Record<string, number>;
  cadLayers: CadLayerRow[];
  display: SurveyDisplayOptions;
  hasBoundary: boolean;
  activeFileName?: string;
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
  (e: 'update-text-scale', scale: number): void;
  (e: 'toggle-boundary', show: boolean): void;
  (e: 'refresh-layers'): void;
  (e: 'toggle-cad-layer', name: string, isOn: boolean): void;
}>();

const activeTab = ref<'groups' | 'points' | 'layers'>('groups');
const searchQuery = ref('');
const selectedGroupFilter = ref('');
const layerSearch = ref('');
const checkedUids = ref<string[]>([]);
const showAddForm = ref(false);

const manualPt = reactive({
  e: 342530,
  n: 932590,
  z: 45.5,
  desc: 'MOJ'
});

const orderedGroups = computed(() =>
  [...props.groups].sort((a, b) => a.priority - b.priority)
);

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
