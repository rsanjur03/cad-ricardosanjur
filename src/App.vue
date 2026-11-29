<template>
  <div class="app-shell">
    <CivilRibbon
      :toolspace-open="toolspaceOpen"
      :display="display"
      :utm-zone="utmZone"
      :visible-count="evalResult.visibleCount"
      :total-count="points.length"
      :active-file-name="activeFileName"
      @open-cad-file="handleOpenCadFile"
      @new-drawing="handleNewDrawing"
      @open-import="importModalOpen = true"
      @new-group="openNewGroupModal"
      @load-demo="handleLoadDemo"
      @toggle-toolspace="toolspaceOpen = !toolspaceOpen"
      @cycle-labels="cycleLabels"
      @zoom-points="handleZoomPoints"
      @zoom-extents="handleZoomExtents"
      @export-dxf="handleExportDxf"
      @send-to-calculos="handleSendToCalculos"
      @toggle-utm-zone="utmZone = utmZone === 17 ? 18 : 17"
    />

    <main class="workspace-body">
      <ToolspacePanel
        v-show="toolspaceOpen"
        :points="points"
        :groups="groups"
        :assignments="evalResult.assignments"
        :matched-counts="evalResult.countsByGroupId"
        :owned-counts="evalResult.ownedCountsByGroupId"
        :cad-layers="cadLayers"
        :display="display"
        :has-boundary="Boolean(boundary && boundary.points.length >= 2)"
        :active-file-name="activeFileName"
        @close="toolspaceOpen = false"
        @new-group="openNewGroupModal"
        @edit-group="openEditGroupModal"
        @delete-group="handleDeleteGroup"
        @toggle-group="handleToggleGroup"
        @isolate-group="handleIsolateGroup"
        @zoom-group="handleZoomGroup"
        @move-group="handleMoveGroup"
        @set-all-groups-visible="handleSetAllGroupsVisible"
        @open-import="importModalOpen = true"
        @load-demo="handleLoadDemo"
        @zoom-point="handleZoomSinglePoint"
        @delete-point="handleDeletePoint"
        @add-manual-point="handleAddManualPoint"
        @create-group-from-selection="openGroupFromSelection"
        @update-text-scale="handleUpdateTextScale"
        @toggle-boundary="handleToggleBoundary"
        @refresh-layers="refreshCadLayers"
        @toggle-cad-layer="handleToggleCadLayer"
      />

      <section class="cad-stage">
        <MlCadViewer
          locale="en"
          theme="dark"
          :mode="writeMode"
          :background="0x0e141f"
          @create="onCadViewerReady"
        />
      </section>
    </main>

    <ImportPointsModal
      :open="importModalOpen"
      :next-num="nextPointNumber"
      @close="importModalOpen = false"
      @import="handleImportPoints"
    />

    <PointGroupModal
      :open="groupModalOpen"
      :points="points"
      :editing-group="editingGroup"
      :preset-selection-uids="presetSelectionUids"
      @close="closeGroupModal"
      @save="handleSaveGroup"
    />

    <div v-if="toastMessage" class="cad-toast">{{ toastMessage }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { MlCadViewer } from '@mlightcad/cad-viewer';
import {
  AcApDocManager,
  AcApSettingManager,
  AcEdOpenMode
} from '@mlightcad/cad-simple-viewer';
import CivilRibbon from '@/components/CivilRibbon.vue';
import ToolspacePanel from '@/components/ToolspacePanel.vue';
import ImportPointsModal from '@/components/ImportPointsModal.vue';
import PointGroupModal from '@/components/PointGroupModal.vue';
import type {
  BoundaryLink,
  CadLayerRow,
  CogoPoint,
  PointGroup,
  SurveyDisplayOptions
} from '@/types/survey';
import {
  buildGroupLayerName,
  createDefaultAllGroup,
  evaluatePointAssignments,
  extractUniqueCodes,
  GROUP_COLOR_PALETTE
} from '@/services/pointGroupEngine';
import { buildChiriquiDemoDataset, nextPointUid } from '@/services/csvParser';
import { buildSurveyDxf, downloadTextFile } from '@/services/dxfExporter';
import { decodeProjectFromHash, encodePointsForCalculos } from '@/services/shareBridge';
import {
  registerDwgConverter,
  registerSurveyCommands,
  surveyCad
} from '@/services/cadBridge';

// 1. Register LibreDWG WASM parser BEFORE MlCadViewer mounts
registerDwgConverter();

// 2. Configure MLightCAD settings (keep Command Line, Coordinates, Ribbon & Toolbar active)
AcApSettingManager.configure({ storageKey: 'cad.ricardosanjur.mlightcad.settings' });
AcApSettingManager.instance.apply(
  {
    isShowRibbon: true,
    isShowToolbar: true,
    isShowCommandLine: true,
    isShowCoordinate: true,
    isShowLanguageSelector: false
  },
  { persist: false }
);

const writeMode = AcEdOpenMode.Write;
const cadReady = ref(false);
const toolspaceOpen = ref(true);
const importModalOpen = ref(false);
const groupModalOpen = ref(false);
const editingGroup = ref<PointGroup | null>(null);
const presetSelectionUids = ref<string[]>([]);

const projectName = ref('Levantamiento_Pro');
const activeFileName = ref('');
const utmZone = ref<17 | 18>(17);
const points = ref<CogoPoint[]>([]);
const groups = ref<PointGroup[]>([createDefaultAllGroup()]);
const boundary = ref<BoundaryLink | null>(null);
const cadLayers = ref<CadLayerRow[]>([]);
const toastMessage = ref('');
let toastTimer: number | null = null;

const display = reactive<SurveyDisplayOptions>({
  showPointNumber: true,
  showElevation: true,
  showDescription: true,
  globalTextScale: 1.0,
  showBoundary: true
});

const evalResult = computed(() => evaluatePointAssignments(points.value, groups.value));

const nextPointNumber = computed(() => {
  if (points.value.length === 0) return 1;
  return Math.max(...points.value.map((p) => p.num)) + 1;
});

function notify(msg: string, ms = 3600) {
  toastMessage.value = msg;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMessage.value = '';
  }, ms);
}

function refreshCadLayers() {
  cadLayers.value = surveyCad.getCadLayers();
}

function syncToCad(autoZoom = false) {
  if (!cadReady.value) return;
  surveyCad.syncSurveyEntities({
    points: points.value,
    groups: groups.value,
    boundary: boundary.value,
    display,
    autoZoom
  });
  refreshCadLayers();
}

async function onCadViewerReady() {
  cadReady.value = true;

  // Initialize a clean local metric DXF canvas immediately so Model layout & zoomTo work right away
  await surveyCad.ensureDocumentInitialized();

  // Register AutoCAD-style surveying commands on MLightCAD's command line
  registerSurveyCommands({
    onImportPoints: () => {
      importModalOpen.value = true;
    },
    onNewPointGroup: () => {
      openNewGroupModal();
    },
    onZoomPoints: () => {
      handleZoomPoints();
    },
    onExportDxf: () => {
      handleExportDxf();
    },
    onLoadDemo: () => {
      handleLoadDemo();
    }
  });

  // Listen for document activations so Capas CAD stays synchronized
  try {
    AcApDocManager.instance.events.documentActivated.addEventListener(() => {
      const doc = AcApDocManager.instance.curDocument;
      if (doc?.fileName) activeFileName.value = doc.fileName;
      refreshCadLayers();
    });
  } catch {
    // non-fatal
  }

  // Check if opened from calculos.ricardosanjur.com via #p=... bridge
  try {
    const incoming = await decodeProjectFromHash(window.location.hash);
    if (incoming && incoming.points.length > 0) {
      loadSharedBridgePayload(incoming);
      return;
    }
  } catch (err) {
    console.warn('[App] Could not decode incoming #p=... payload:', err);
  }

  refreshCadLayers();
  notify('CAD Pro listo. Usa "Demo UTM", "Importar Puntos" o "Abrir DWG/DXF" (comandos: IMPORTPTS, PTGROUP, TOPODEMO).', 4800);
}

function loadSharedBridgePayload(payload: Awaited<ReturnType<typeof decodeProjectFromHash>>) {
  if (!payload) return;
  projectName.value = payload.projectName || 'Desde_Calculos';
  activeFileName.value = `${projectName.value} (Puente ANATI)`;
  utmZone.value = payload.utmZone === 18 ? 18 : 17;

  const imported: CogoPoint[] = payload.points.map((p, idx) => {
    const numParsed = Number(String(p.id).replace(/[^\d-]/g, ''));
    return {
      uid: nextPointUid(),
      num: Number.isFinite(numParsed) && numParsed > 0 ? numParsed : idx + 1,
      idLabel: String(p.id || idx + 1),
      e: Number(p.e) || 0,
      n: Number(p.n) || 0,
      z: Number(p.z) || 0,
      desc: (p.desc || 'MOJ').trim()
    };
  });

  points.value = imported;
  groups.value = [
    {
      id: 'grp-anati-vertices',
      name: 'Vértices Polígono ANATI',
      layerName: buildGroupLayerName('Vértices Polígono ANATI'),
      visible: true,
      color: '#f59e0b',
      filterType: 'range',
      codes: [],
      rangeSpec: `1-${imported.length}`,
      selectedUids: [],
      showLabels: true,
      markerScale: 1.2,
      priority: 10
    },
    createDefaultAllGroup()
  ];
  boundary.value = {
    name: projectName.value,
    closed: payload.closed !== false,
    color: '#f59e0b',
    points: imported.map((p) => ({ e: p.e, n: p.n, z: p.z, id: p.idLabel }))
  };

  syncToCad(true);
  notify(`⚡ Proyecto "${projectName.value}" recibido desde calculos.ricardosanjur.com (${imported.length} vértices UTM ${utmZone.value}N).`, 5000);
}

async function handleOpenCadFile(file: File) {
  notify(`Abriendo ${file.name}...`, 4000);
  try {
    const ok = await surveyCad.openCadFile(file);
    if (ok) {
      activeFileName.value = file.name;
      // Re-overlay any loaded COGO points on top of the opened DWG/DXF
      if (points.value.length > 0) {
        syncToCad(false);
      } else {
        refreshCadLayers();
      }
      notify(`✅ Plano "${file.name}" abierto correctamente.`);
    } else {
      notify(`⚠️ No se pudo abrir "${file.name}". Verifica que sea DWG o DXF válido.`);
    }
  } catch (err) {
    console.error('[App] openCadFile failed:', err);
    notify(`❌ Error al abrir "${file.name}".`);
  }
}

async function handleNewDrawing() {
  try {
    await surveyCad.newBlankDrawing();
    activeFileName.value = 'Sin_Titulo.dxf';
    points.value = [];
    groups.value = [createDefaultAllGroup()];
    boundary.value = null;
    refreshCadLayers();
    notify('📄 Nuevo plano creado.');
  } catch (err) {
    console.error(err);
  }
}

function handleLoadDemo() {
  const demo = buildChiriquiDemoDataset();
  projectName.value = demo.projectName;
  activeFileName.value = 'Demo_Chiriqui_UTM17N';
  utmZone.value = demo.utmZone;
  points.value = demo.points;
  groups.value = demo.groups;
  boundary.value = demo.boundary;
  syncToCad(true);
  notify('🗺️ Demo UTM 17N Chiriquí cargada (36 puntos COGO + 4 Grupos filtrables).');
}

function handleImportPoints(payload: {
  points: CogoPoint[];
  replaceExisting: boolean;
  autoCreateGroups: boolean;
}) {
  if (payload.replaceExisting) {
    points.value = payload.points;
    boundary.value = null;
  } else {
    points.value = [...points.value, ...payload.points];
  }

  if (payload.autoCreateGroups) {
    const codes = extractUniqueCodes(payload.points);
    let nextPriority = 10;
    const existingNames = new Set(groups.value.map((g) => g.name.toLowerCase()));
    const newGroups: PointGroup[] = [];

    codes.forEach((c, idx) => {
      const grpName = `Código ${c.code}`;
      if (existingNames.has(grpName.toLowerCase())) return;
      // Skip if an existing code group already includes this code
      const alreadyCovered = groups.value.some(
        (g) => g.filterType === 'code' && g.codes.includes(c.code)
      );
      if (alreadyCovered) return;

      newGroups.push({
        id: `grp-code-${c.code.toLowerCase()}-${Date.now().toString(36)}`,
        name: grpName,
        layerName: buildGroupLayerName(grpName),
        visible: true,
        color: GROUP_COLOR_PALETTE[(idx + 1) % GROUP_COLOR_PALETTE.length],
        filterType: 'code',
        codes: [c.code],
        rangeSpec: '',
        selectedUids: [],
        showLabels: true,
        markerScale: 1.0,
        priority: nextPriority + idx * 5
      });
    });

    if (newGroups.length > 0) {
      const custom = groups.value.filter((g) => !g.isDefaultAll);
      const allGrp = groups.value.find((g) => g.isDefaultAll) || createDefaultAllGroup();
      groups.value = [...custom, ...newGroups, allGrp].map((g, i) => ({
        ...g,
        priority: g.isDefaultAll ? 9999 : (i + 1) * 10
      }));
    }
  }

  importModalOpen.value = false;
  syncToCad(true);
  notify(`✅ ${payload.points.length} puntos COGO importados al plano.`);
}

function openNewGroupModal() {
  editingGroup.value = null;
  presetSelectionUids.value = [];
  groupModalOpen.value = true;
}

function openEditGroupModal(grp: PointGroup) {
  editingGroup.value = grp;
  presetSelectionUids.value = [];
  groupModalOpen.value = true;
}

function openGroupFromSelection(uids: string[]) {
  editingGroup.value = null;
  presetSelectionUids.value = uids;
  groupModalOpen.value = true;
}

function closeGroupModal() {
  groupModalOpen.value = false;
  editingGroup.value = null;
  presetSelectionUids.value = [];
}

function handleSaveGroup(data: Omit<PointGroup, 'id' | 'priority'> & { id?: string }) {
  if (data.id) {
    groups.value = groups.value.map((g) =>
      g.id === data.id
        ? {
            ...g,
            name: data.name,
            layerName: data.layerName,
            color: data.color,
            filterType: data.filterType,
            codes: data.codes,
            rangeSpec: data.rangeSpec,
            selectedUids: data.selectedUids,
            showLabels: data.showLabels,
            markerScale: data.markerScale
          }
        : g
    );
    notify(`✏️ Grupo "${data.name}" actualizado.`);
  } else {
    const customCount = groups.value.filter((g) => !g.isDefaultAll).length;
    const newGrp: PointGroup = {
      id: `grp-${Date.now().toString(36)}`,
      name: data.name,
      layerName: data.layerName,
      visible: true,
      color: data.color,
      filterType: data.filterType,
      codes: data.codes,
      rangeSpec: data.rangeSpec,
      selectedUids: data.selectedUids,
      showLabels: data.showLabels,
      markerScale: data.markerScale,
      priority: 5 // Put new group at top priority so it immediately takes ownership!
    };
    const allGrp = groups.value.find((g) => g.isDefaultAll) || createDefaultAllGroup();
    const others = groups.value
      .filter((g) => !g.isDefaultAll)
      .sort((a, b) => a.priority - b.priority);
    groups.value = [newGrp, ...others, allGrp].map((g, i) => ({
      ...g,
      priority: g.isDefaultAll ? 9999 : (i + 1) * 10
    }));
    notify(`🗂️ Grupo "${data.name}" creado (prioridad #1, ${customCount + 1} grupos activos).`);
  }
  closeGroupModal();
  syncToCad(false);
}

function handleDeleteGroup(groupId: string) {
  const grp = groups.value.find((g) => g.id === groupId);
  if (!grp || grp.isDefaultAll) return;
  groups.value = groups.value.filter((g) => g.id !== groupId);
  syncToCad(false);
  notify(`🗑️ Grupo "${grp.name}" eliminado.`);
}

function handleToggleGroup(groupId: string) {
  const target = groups.value.find((g) => g.id === groupId);
  if (!target) return;
  target.visible = !target.visible;
  // Instant layer toggle in MLightCAD!
  surveyCad.setGroupVisibility(target, target.visible);
  refreshCadLayers();
}

function handleIsolateGroup(groupId: string) {
  for (const g of groups.value) {
    g.visible = g.id === groupId;
    surveyCad.setGroupVisibility(g, g.visible);
  }
  refreshCadLayers();
  const target = groups.value.find((g) => g.id === groupId);
  if (target) notify(`🎯 Grupo aislado: "${target.name}"`);
}

function handleSetAllGroupsVisible(visible: boolean) {
  for (const g of groups.value) {
    g.visible = visible;
    surveyCad.setGroupVisibility(g, visible);
  }
  refreshCadLayers();
}

function handleMoveGroup(groupId: string, delta: -1 | 1) {
  const custom = groups.value
    .filter((g) => !g.isDefaultAll)
    .sort((a, b) => a.priority - b.priority);
  const idx = custom.findIndex((g) => g.id === groupId);
  if (idx < 0) return;
  const swapIdx = idx + delta;
  if (swapIdx < 0 || swapIdx >= custom.length) return;
  const [moved] = custom.splice(idx, 1);
  custom.splice(swapIdx, 0, moved);
  const allGrp = groups.value.find((g) => g.isDefaultAll) || createDefaultAllGroup();
  groups.value = [...custom, allGrp].map((g, i) => ({
    ...g,
    priority: g.isDefaultAll ? 9999 : (i + 1) * 10
  }));
  syncToCad(false);
}

function handleZoomGroup(groupId: string) {
  const matching = evalResult.value.assignments
    .filter((a) => a.matchedGroupIds.includes(groupId))
    .map((a) => a.point);
  if (matching.length === 0) {
    notify('Ese grupo no tiene puntos para enfocar.');
    return;
  }
  surveyCad.zoomToPoints(matching);
}

function handleZoomPoints() {
  const visiblePts = evalResult.value.assignments
    .filter((a) => a.isVisible)
    .map((a) => a.point);
  const target = visiblePts.length > 0 ? visiblePts : points.value;
  if (target.length === 0) {
    surveyCad.zoomExtents();
    return;
  }
  surveyCad.zoomToPoints(target, boundary.value);
}

function handleZoomExtents() {
  surveyCad.zoomExtents();
}

function handleZoomSinglePoint(pt: CogoPoint) {
  surveyCad.zoomToSinglePoint(pt, 12);
}

function handleAddManualPoint(pt: { e: number; n: number; z: number; desc: string }) {
  const num = nextPointNumber.value;
  const created: CogoPoint = {
    uid: nextPointUid(),
    num,
    idLabel: String(num),
    e: pt.e,
    n: pt.n,
    z: pt.z,
    desc: pt.desc
  };
  points.value = [...points.value, created];
  syncToCad(false);
  surveyCad.zoomToSinglePoint(created, 16);
  notify(`📍 Punto #${num} agregado (${pt.e.toFixed(2)}, ${pt.n.toFixed(2)}).`);
}

function handleDeletePoint(uid: string) {
  points.value = points.value.filter((p) => p.uid !== uid);
  syncToCad(false);
}

function cycleLabels() {
  if (display.showPointNumber && display.showElevation && display.showDescription) {
    display.showElevation = false;
  } else if (display.showPointNumber && display.showDescription) {
    display.showDescription = false;
  } else if (display.showPointNumber) {
    display.showPointNumber = false;
  } else {
    display.showPointNumber = true;
    display.showElevation = true;
    display.showDescription = true;
  }
  syncToCad(false);
}

function handleUpdateTextScale(scale: number) {
  display.globalTextScale = scale;
  syncToCad(false);
}

function handleToggleBoundary(show: boolean) {
  display.showBoundary = show;
  if (boundary.value) {
    surveyCad.toggleCadLayer('TOPO_LINDERO', show);
    refreshCadLayers();
  }
}

function handleToggleCadLayer(name: string, isOn: boolean) {
  surveyCad.toggleCadLayer(name, isOn);
  // Keep Point Group toggle in sync if it is a survey group layer
  const grp = groups.value.find((g) => g.layerName === name);
  if (grp) grp.visible = isOn;
  refreshCadLayers();
}

function handleExportDxf() {
  if (points.value.length === 0 && !boundary.value) {
    notify('⚠️ Carga puntos COGO o la Demo UTM primero para exportar DXF.');
    return;
  }
  const dxf = buildSurveyDxf({
    points: points.value,
    groups: groups.value,
    boundary: boundary.value,
    display,
    onlyVisible: true
  });
  const safeName = projectName.value.replace(/[^A-Za-z0-9_-]+/g, '_') || 'Topografia_Pro';
  downloadTextFile(`${safeName}_UTM${utmZone.value}N.dxf`, dxf);
  notify(`💾 DXF AC1015 exportado (${evalResult.value.visibleCount} puntos visibles en capas por grupo).`);
}

async function handleSendToCalculos() {
  const visiblePts = evalResult.value.assignments
    .filter((a) => a.isVisible)
    .map((a) => a.point);

  if (visiblePts.length < 3) {
    notify('⚠️ Necesitas al menos 3 puntos visibles para enviar un polígono a Planos ANATI.');
    return;
  }
  // Prefer MOJ points if there are >=3 visible MOJ points; otherwise send visible points (up to 60)
  const visibleMoj = visiblePts.filter((p) => p.desc.toUpperCase().startsWith('MOJ'));
  const toSend = (visibleMoj.length >= 3 ? visibleMoj : visiblePts).slice(0, 60);

  const url = await encodePointsForCalculos({
    projectName: projectName.value,
    utmZone: utmZone.value,
    crsMode: 'utm',
    closed: true,
    points: toSend
  });
  window.open(url, '_blank', 'noopener');
  notify(`⚡ Enviados ${toSend.length} puntos a calculos.ricardosanjur.com (${visibleMoj.length >= 3 ? 'Mojones' : 'Puntos visibles'}).`);
}
</script>
