<template>
  <div class="app-shell">
    <CivilRibbon
      :toolspace-open="toolspaceOpen"
      :display="display"
      :cadastral="cadastral"
      :has-surface="Boolean(surface)"
      :surface-settings="surfaceSettings"
      :has-alignment="Boolean(alignment)"
      :civil="civil"
      :utm-zone="utmZone"
      :visible-count="evalResult.visibleCount"
      :total-count="points.length"
      :active-file-name="activeFileName"
      @open-cad-file="handleOpenCadFile"
      @open-projects="projectsModalOpen = true"
      @new-drawing="handleNewDrawing"
      @open-import="importModalOpen = true"
      @new-group="openNewGroupModal"
      @load-demo="handleLoadDemo"
      @toggle-rumbos="handleToggleRumbos"
      @toggle-cuadro="handleToggleCuadro"
      @open-loteo="handleOpenLoteo"
      @toggle-tin="handleToggleTin"
      @toggle-curvas="handleToggleCurvas"
      @toggle-eje="handleToggleEje"
      @open-perfil="handleOpenPerfil"
      @open-volumen="handleOpenVolumen"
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
        :cadastral="cadastral"
        :parcel-metrics="parcelMetrics"
        :surface="surface"
        :surface-settings="surfaceSettings"
        :spot-elevations="spotElevations"
        :alignment="alignment"
        :profile="profile"
        :volume-result="volumeResult"
        :civil="civil"
        :has-boundary="Boolean(boundary && boundary.points.length >= 2)"
        :active-file-name="activeFileName"
        :requested-tab="requestedToolspaceTab"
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
        @build-boundary-from-uids="handleBuildBoundaryFromUids"
        @build-boundary-from-group="handleBuildBoundaryFromGroup"
        @use-selected-polyline="handleUseSelectedPolyline"
        @toggle-parcel-closed="handleToggleParcelClosed"
        @reverse-parcel-order="handleReverseParcelOrder"
        @zoom-parcel="handleZoomParcel"
        @update-cadastral="handleUpdateCadastral"
        @pick-table-anchor="handlePickTableAnchor"
        @copy-table-csv="handleCopyTableCsv"
        @open-loteo="handleOpenLoteo"
        @zoom-lot="handleZoomLot"
        @add-cut-points-to-cogo="handleAddCutPointsToCogo"
        @clear-lots="handleClearLots"
        @build-surface="handleBuildSurface"
        @clear-surface="handleClearSurface"
        @update-surface-settings="handleUpdateSurfaceSettings"
        @pick-spot-elevation="handlePickSpotElevation"
        @clear-spot-elevations="handleClearSpotElevations"
        @build-alignment="handleBuildAlignment"
        @clear-alignment="handleClearAlignment"
        @update-civil="handleUpdateCivil"
        @open-profile="handleOpenPerfil"
        @apply-balance-z="handleApplyBalanceZ"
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

    <LoteoModal
      :open="loteoModalOpen"
      :metrics="parcelMetrics"
      :parcel-name="projectName"
      :sec-decimals="cadastral.secDecimals"
      :initial-show-lot-bearings="cadastral.showLotBearings"
      @close="loteoModalOpen = false"
      @apply="handleApplyLots"
    />

    <ProfileModal
      :open="profileModalOpen"
      :alignment="alignment"
      :profile="profile"
      :civil="civil"
      @close="profileModalOpen = false"
      @update-civil="handleUpdateCivil"
      @insert-in-cad="handleInsertProfileInCad"
      @export-profile-csv="handleExportProfileCsv"
    />

    <ProjectsModal
      :open="projectsModalOpen"
      :initial-tab="projectsModalInitialTab"
      :current-project-name="projectName"
      :local-projects="localProjects"
      :build-current-record="buildCurrentProjectRecord"
      @close="projectsModalOpen = false"
      @save-local="handleSaveLocalProject"
      @delete-local="handleDeleteLocalProject"
      @load-project="handleLoadSavedProject"
      @export-json="handleExportProjectJson"
      @import-json="handleImportProjectJson"
    />

    <div v-if="toastMessage" class="cad-toast">{{ toastMessage }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue';
import { MlCadViewer } from '@mlightcad/cad-viewer';
import {
  AcApDocManager,
  AcApSettingManager,
  AcEdOpenMode
} from '@mlightcad/cad-simple-viewer';
import CivilRibbon from '@/components/CivilRibbon.vue';
import ToolspacePanel, { type ToolspaceTab } from '@/components/ToolspacePanel.vue';
import ImportPointsModal from '@/components/ImportPointsModal.vue';
import PointGroupModal from '@/components/PointGroupModal.vue';
import LoteoModal from '@/components/LoteoModal.vue';
import ProfileModal from '@/components/ProfileModal.vue';
import ProjectsModal from '@/components/ProjectsModal.vue';
import type {
  AlignmentModel,
  BoundaryLink,
  CadLayerRow,
  CadastralState,
  CadastralVertex,
  CivilState,
  CogoPoint,
  LongitudinalProfile,
  LotSubdivisionResult,
  PointGroup,
  PolygonMetrics,
  SavedProjectRecord,
  SpotElevationMarker,
  SurfaceModel,
  SurfaceSettings,
  SurveyDisplayOptions,
  VolumeResult
} from '@/types/survey';
import {
  buildGroupLayerName,
  createDefaultAllGroup,
  evaluatePointAssignments,
  extractUniqueCodes,
  GROUP_COLOR_PALETTE
} from '@/services/pointGroupEngine';
import { buildChiriquiDemoDataset, nextPointUid } from '@/services/csvParser';
import { analyzePolygon, buildAnatiTableCsv } from '@/services/cadastralEngine';
import {
  buildTinSurface,
  sampleElevationAt,
  suggestContourInterval
} from '@/services/surfaceEngine';
import {
  buildAlignment,
  buildLongitudinalProfile,
  buildProfileCsv,
  computeCorridorVolume,
  computePadVolume
} from '@/services/civilEngine';
import {
  deleteLocalProject,
  loadLocalProjects,
  saveLocalProject
} from '@/services/projectStore';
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
const requestedToolspaceTab = ref<ToolspaceTab | null>(null);
const importModalOpen = ref(false);
const groupModalOpen = ref(false);
const loteoModalOpen = ref(false);
const profileModalOpen = ref(false);
const projectsModalOpen = ref(false);
const projectsModalInitialTab = ref<'local' | 'cloud'>('local');
const editingGroup = ref<PointGroup | null>(null);
const presetSelectionUids = ref<string[]>([]);
const localProjects = ref<SavedProjectRecord[]>(loadLocalProjects());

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

const cadastral = reactive<CadastralState>({
  showBearings: false,
  showAreaLabel: false,
  showTable: false,
  showLots: false,
  showLotBearings: false,
  secDecimals: 0,
  showAzimuthInTable: false,
  tableAnchor: null,
  tableTarget: 'main',
  lotDivision: null
});

const surface = ref<SurfaceModel | null>(null);
const spotElevations = ref<SpotElevationMarker[]>([]);
const surfaceSettings = reactive<SurfaceSettings>({
  sourceMode: 'visible',
  showTin: true,
  showContours: true,
  showContourLabels: true,
  smoothContours: true,
  minorInterval: 0.25,
  majorEvery: 4,
  maxEdgeLength: 0,
  clipToBoundary: false
});

const alignment = ref<AlignmentModel | null>(null);
const civil = reactive<CivilState>({
  alignmentSource: 'auto-eje',
  startStation: 0,
  stationInterval: 20,
  showAlignment: true,
  showStations: true,
  showProfileInCad: false,
  profileExaggeration: 5,
  designStartZ: null,
  designEndZ: null,
  volumeMode: 'pad',
  padDesignZ: 45.5,
  padSlopePct: 0,
  padSlopeAzimuth: 0,
  corridorWidth: 6,
  cutSlopeH: 1.0,
  fillSlopeH: 1.5,
  showVolumeMap: false
});

const evalResult = computed(() => evaluatePointAssignments(points.value, groups.value));

const profile = computed<LongitudinalProfile | null>(() => {
  if (!alignment.value) return null;
  return buildLongitudinalProfile({
    alignment: alignment.value,
    surface: surface.value,
    designStartZ: civil.designStartZ,
    designEndZ: civil.designEndZ
  });
});

const volumeResult = computed<VolumeResult | null>(() => {
  if (!surface.value) return null;
  if (civil.volumeMode === 'corridor') {
    if (!alignment.value || !profile.value) return null;
    return computeCorridorVolume({
      alignment: alignment.value,
      profile: profile.value,
      surface: surface.value,
      roadWidth: civil.corridorWidth,
      cutSlopeH: civil.cutSlopeH,
      fillSlopeH: civil.fillSlopeH
    });
  }
  return computePadVolume({
    surface: surface.value,
    designZ: civil.padDesignZ,
    slopePct: civil.padSlopePct,
    slopeAzimuthDeg: civil.padSlopeAzimuth
  });
});

const parcelMetrics = computed<PolygonMetrics | null>(() => {
  if (!boundary.value || boundary.value.points.length < 2) return null;
  const verts: CadastralVertex[] = boundary.value.points.map((p, idx) => ({
    id: p.id || String(idx + 1),
    e: p.e,
    n: p.n,
    z: p.z ?? 0
  }));
  return analyzePolygon(verts, boundary.value.closed, cadastral.secDecimals);
});

const nextPointNumber = computed(() => {
  if (points.value.length === 0) return 1;
  return Math.max(...points.value.map((p) => p.num)) + 1;
});

function notify(msg: string, ms = 3800) {
  toastMessage.value = msg;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMessage.value = '';
  }, ms);
}

function focusToolspaceTab(tab: ToolspaceTab) {
  toolspaceOpen.value = true;
  requestedToolspaceTab.value = null;
  nextTick(() => {
    requestedToolspaceTab.value = tab;
  });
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
    cadastral,
    parcelMetrics: parcelMetrics.value,
    surface: surface.value,
    surfaceSettings,
    spotElevations: spotElevations.value,
    alignment: alignment.value,
    profile: profile.value,
    volumeResult: volumeResult.value,
    civil,
    projectName: projectName.value,
    utmZone: utmZone.value,
    autoZoom
  });
  refreshCadLayers();
}

/**
 * Ensures there is an active parcel boundary before running RUMBOS, CUADRO, or LOTE.
 * Tries: existing boundary -> selected/drawing CAD polyline -> visible MOJ points -> visible points.
 */
function ensureActiveParcel(): boolean {
  if (boundary.value && boundary.value.points.length >= 2) {
    return true;
  }
  const picked = surveyCad.getSelectedPolyline();
  if (picked.polyline && picked.polyline.vertices.length >= 3) {
    boundary.value = {
      name: `POLILINEA_${picked.polyline.layer}`,
      closed: picked.polyline.closed,
      color: '#f59e0b',
      points: picked.polyline.vertices.map((v) => ({ e: v.e, n: v.n, z: v.z, id: v.id }))
    };
    display.showBoundary = true;
    return true;
  }
  const visiblePts = evalResult.value.assignments
    .filter((a) => a.isVisible)
    .map((a) => a.point);
  const mojPts = visiblePts.filter((p) => p.desc.toUpperCase().startsWith('MOJ'));
  const src = mojPts.length >= 3 ? mojPts : visiblePts;
  if (src.length >= 3) {
    boundary.value = {
      name: mojPts.length >= 3 ? 'LINDERO_MOJONES' : 'POLIGONO_ACTIVO',
      closed: true,
      color: '#f59e0b',
      points: src.map((p) => ({ e: p.e, n: p.n, z: p.z, id: p.idLabel }))
    };
    display.showBoundary = true;
    return true;
  }
  return false;
}

async function onCadViewerReady() {
  cadReady.value = true;

  // Initialize a clean local metric DXF canvas immediately so Model layout & zoomTo work right away
  await surveyCad.ensureDocumentInitialized();

  // Register AutoCAD-style surveying + Phase 2 ANATI commands on MLightCAD's command line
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
    },
    onRumbos: () => {
      handleToggleRumbos();
    },
    onCuadro: () => {
      handleToggleCuadro();
    },
    onLote: () => {
      handleOpenLoteo();
    },
    onUseSelectedPolyline: () => {
      handleUseSelectedPolyline();
    },
    onTin: () => {
      handleToggleTin();
    },
    onCurvas: () => {
      handleToggleCurvas();
    },
    onCota: () => {
      handlePickSpotElevation();
    },
    onEje: () => {
      handleToggleEje();
    },
    onPerfil: () => {
      handleOpenPerfil();
    },
    onVolumen: () => {
      handleOpenVolumen();
    },
    onProyectos: () => {
      projectsModalOpen.value = true;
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

  // Auto-open Cloudflare R2 tab when returning from Zero Trust Access login (/api/login -> /?cloud=1)
  try {
    const qs = new URLSearchParams(window.location.search);
    if (qs.get('cloud') === '1') {
      qs.delete('cloud');
      const cleanUrl = `${window.location.pathname}${qs.toString() ? '?' + qs.toString() : ''}${window.location.hash}`;
      window.history.replaceState({}, '', cleanUrl);
      projectsModalInitialTab.value = 'cloud';
      projectsModalOpen.value = true;
    }
  } catch {
    // non-fatal
  }

  refreshCadLayers();
  notify('CAD Pro listo · Comandos: IMPORTPTS, PTGROUP, TOPODEMO, RUMBOS, CUADRO, LOTE, TIN, CURVAS, EJE, PERFIL, VOLUMEN.', 5500);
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

  cadastral.showBearings = true;
  cadastral.showAreaLabel = true;
  cadastral.lotDivision = null;
  cadastral.showLots = false;
  cadastral.tableAnchor = null;
  cadastral.tableTarget = 'main';

  syncToCad(true);
  notify(`⚡ Proyecto "${projectName.value}" recibido desde calculos.ricardosanjur.com (${imported.length} vértices UTM ${utmZone.value}N).`, 5000);
}

async function handleOpenCadFile(file: File) {
  notify(`Abriendo ${file.name}...`, 4000);
  try {
    const ok = await surveyCad.openCadFile(file);
    if (ok) {
      activeFileName.value = file.name;
      if (points.value.length > 0 || boundary.value) {
        syncToCad(false);
      } else {
        refreshCadLayers();
      }
      notify(`✅ Plano "${file.name}" abierto. Selecciona una polilínea y ejecuta RUMBOS / CUADRO / LOTE.`);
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
    cadastral.showBearings = false;
    cadastral.showAreaLabel = false;
    cadastral.showTable = false;
    cadastral.showLots = false;
    cadastral.lotDivision = null;
    cadastral.tableAnchor = null;
    cadastral.tableTarget = 'main';
    surface.value = null;
    spotElevations.value = [];
    alignment.value = null;
    civil.showProfileInCad = false;
    civil.showVolumeMap = false;
    civil.designStartZ = null;
    civil.designEndZ = null;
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
  cadastral.lotDivision = null;
  cadastral.showLots = false;
  cadastral.tableAnchor = null;
  cadastral.tableTarget = 'main';
  surface.value = null;
  spotElevations.value = [];
  alignment.value = null;
  civil.showProfileInCad = false;
  civil.showVolumeMap = false;
  civil.designStartZ = null;
  civil.designEndZ = null;
  syncToCad(true);
  notify('🗺️ Demo UTM 17N Chiriquí cargada (36 pts + lindero + 5 pts EJE). Prueba Rumbos, TIN, Eje, Perfil o Volúmenes.');
}

// ==================== PHASE 3: TIN SURFACE & CONTOURS HANDLERS ====================

function resolveSurfaceSourcePoints(): { pts: CogoPoint[]; label: string } {
  const mode = surfaceSettings.sourceMode;
  if (mode === 'all') {
    return { pts: points.value, label: 'Todos los puntos' };
  }
  if (mode === 'visible') {
    return {
      pts: evalResult.value.assignments.filter((a) => a.isVisible).map((a) => a.point),
      label: 'Puntos visibles'
    };
  }
  const grp = groups.value.find((g) => g.id === mode);
  const matching = evalResult.value.assignments
    .filter((a) => a.matchedGroupIds.includes(mode))
    .map((a) => a.point);
  return { pts: matching, label: grp ? grp.name : 'Grupo' };
}

function handleBuildSurface(autoSuggestInterval = false) {
  const { pts, label } = resolveSurfaceSourcePoints();
  if (pts.length < 3) {
    notify('⚠️ Se necesitan al menos 3 puntos COGO con cota Z (carga Demo UTM o importa un CSV).');
    return false;
  }

  if (autoSuggestInterval) {
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of pts) {
      if (Number.isFinite(p.z)) {
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
    }
    if (Number.isFinite(minZ) && maxZ > minZ) {
      surfaceSettings.minorInterval = suggestContourInterval(minZ, maxZ);
    }
  }

  const res = buildTinSurface({
    points: pts,
    name: `TIN_${projectName.value}`,
    sourceLabel: label,
    settings: surfaceSettings,
    boundary: boundary.value
  });

  if (!res.ok) {
    notify(`⚠️ ${res.error}`, 4800);
    return false;
  }

  surface.value = res.surface;
  if (autoSuggestInterval) {
    civil.padDesignZ = Number(res.surface.stats.meanZ.toFixed(2));
  }
  focusToolspaceTab('surface');
  syncToCad(false);
  notify(
    `🔺 Superficie TIN generada: ${res.surface.stats.triangleCount} triángulos · ${res.surface.stats.majorContourCount} curvas maestras y ${res.surface.stats.minorContourCount} secundarias (ΔZ ${(res.surface.stats.maxZ - res.surface.stats.minZ).toFixed(2)} m).`,
    4800
  );
  return true;
}

function handleToggleTin() {
  if (!surface.value) {
    surfaceSettings.showTin = true;
    surfaceSettings.showContours = true;
    handleBuildSurface(true);
    return;
  }
  surfaceSettings.showTin = !surfaceSettings.showTin;
  focusToolspaceTab('surface');
  syncToCad(false);
  notify(surfaceSettings.showTin ? '🔺 Malla TIN visible (TOPO_TIN).' : '🔺 Malla TIN ocultada.');
}

function handleToggleCurvas() {
  if (!surface.value) {
    surfaceSettings.showTin = true;
    surfaceSettings.showContours = true;
    handleBuildSurface(true);
    return;
  }
  surfaceSettings.showContours = !surfaceSettings.showContours;
  focusToolspaceTab('surface');
  syncToCad(false);
  notify(
    surfaceSettings.showContours
      ? '〰️ Curvas de nivel visibles (TOPO_CURVAS_MENOR / MAYOR).'
      : '〰️ Curvas de nivel ocultadas.'
  );
}

function handleUpdateSurfaceSettings(patch: Partial<SurfaceSettings>) {
  const needsRebuild =
    patch.sourceMode !== undefined ||
    patch.minorInterval !== undefined ||
    patch.majorEvery !== undefined ||
    patch.smoothContours !== undefined ||
    patch.maxEdgeLength !== undefined ||
    patch.clipToBoundary !== undefined;

  Object.assign(surfaceSettings, patch);

  if (surface.value && needsRebuild) {
    handleBuildSurface(false);
  } else if (surface.value) {
    syncToCad(false);
  }
}

function handleClearSurface() {
  surface.value = null;
  spotElevations.value = [];
  syncToCad(false);
  notify('🗑️ Superficie TIN y curvas eliminadas del plano.');
}

async function handlePickSpotElevation() {
  if (!surface.value) {
    const ok = handleBuildSurface(true);
    if (!ok) return;
  }
  notify('🎯 Haz clic sobre cualquier punto dentro de la superficie TIN para interpolar cota Z y pendiente % (Esc para cancelar)...', 6000);
  const pt = await surveyCad.pickPointOnCanvas('Seleccione punto sobre la superficie TIN para consultar cota Z:');
  if (!pt || !surface.value) {
    notify('Consulta de cota cancelada.');
    return;
  }
  const hit = sampleElevationAt(surface.value, pt.e, pt.n);
  if (!hit) {
    notify('⚠️ El punto seleccionado está fuera de los triángulos de la superficie TIN.');
    return;
  }
  const marker: SpotElevationMarker = {
    id: `spot-${Date.now().toString(36)}`,
    e: pt.e,
    n: pt.n,
    z: hit.z,
    slopePct: hit.slopePct
  };
  spotElevations.value = [...spotElevations.value, marker];
  focusToolspaceTab('surface');
  syncToCad(false);
  notify(`🎯 Cota interpolada: Z = ${hit.z.toFixed(3)} m · Pendiente ${hit.slopePct.toFixed(1)}% (E ${pt.e.toFixed(2)}, N ${pt.n.toFixed(2)}).`, 5200);
}

function handleClearSpotElevations() {
  spotElevations.value = [];
  syncToCad(false);
  notify('🗑️ Cotas interpoladas eliminadas.');
}

// ==================== PHASE 4: ALIGNMENT, PROFILE, VOLUMES & PROJECTS ====================

function handleBuildAlignment(silentError = false): boolean {
  const src = civil.alignmentSource;
  let verts: CadastralVertex[] = [];
  let sourceLabel = 'Eje';

  if (src === 'cad-polyline') {
    const picked = surveyCad.getSelectedPolyline();
    if (picked.polyline && picked.polyline.vertices.length >= 2) {
      verts = picked.polyline.vertices;
      sourceLabel = `Polilínea CAD (${picked.polyline.layer})`;
    }
  } else if (src === 'auto-eje') {
    const ejePts = points.value.filter((p) => p.desc.toUpperCase().startsWith('EJE'));
    if (ejePts.length >= 2) {
      verts = ejePts.map((p) => ({ id: p.idLabel, e: p.e, n: p.n, z: p.z, desc: p.desc }));
      sourceLabel = `Puntos EJE (${ejePts.length})`;
    } else if (boundary.value && boundary.value.points.length >= 2) {
      verts = boundary.value.points.map((p, i) => ({
        id: p.id || String(i + 1),
        e: p.e,
        n: p.n,
        z: p.z
      }));
      sourceLabel = 'Lindero Activo';
    }
  } else {
    const grp = groups.value.find((g) => g.id === src);
    const matching = evalResult.value.assignments
      .filter((a) => a.matchedGroupIds.includes(src))
      .map((a) => a.point);
    verts = matching.map((p) => ({ id: p.idLabel, e: p.e, n: p.n, z: p.z, desc: p.desc }));
    sourceLabel = grp ? grp.name : 'Grupo';
  }

  if (verts.length < 2) {
    if (!silentError) {
      notify('⚠️ Se necesitan al menos 2 puntos EJE (o una polilínea CAD) para generar el alineamiento.');
    }
    return false;
  }

  const res = buildAlignment({
    rawVertices: verts,
    name: `EJE_${projectName.value}`,
    sourceLabel,
    startStation: civil.startStation,
    stationInterval: civil.stationInterval
  });
  if (!res.ok) {
    if (!silentError) notify(`⚠️ ${res.error}`);
    return false;
  }

  alignment.value = res.alignment;
  civil.showAlignment = true;
  civil.showStations = true;
  focusToolspaceTab('civil');
  syncToCad(false);
  notify(
    `🛣️ Alineamiento generado (${res.alignment.totalLength.toFixed(2)} m · ${res.alignment.ticks.length} estaciones cada ${res.alignment.stationInterval} m).`,
    4500
  );
  return true;
}

function handleToggleEje() {
  if (!alignment.value) {
    handleBuildAlignment();
    return;
  }
  civil.showAlignment = !civil.showAlignment;
  focusToolspaceTab('civil');
  syncToCad(false);
  notify(civil.showAlignment ? '🛣️ Alineamiento visible (TOPO_EJE).' : '🛣️ Alineamiento ocultado.');
}

function handleClearAlignment() {
  alignment.value = null;
  civil.showProfileInCad = false;
  civil.designStartZ = null;
  civil.designEndZ = null;
  syncToCad(false);
  notify('🗑️ Alineamiento eliminado.');
}

function handleOpenPerfil() {
  if (!alignment.value) {
    const ok = handleBuildAlignment();
    if (!ok) return;
  }
  // Auto-generate TIN if points exist so Terrain Natural (TN) profile is rich!
  if (!surface.value && points.value.length >= 3) {
    handleBuildSurface(true);
  }
  focusToolspaceTab('civil');
  profileModalOpen.value = true;
}

function handleInsertProfileInCad() {
  civil.showProfileInCad = true;
  syncToCad(false);
  surveyCad.zoomExtents();
  notify('📈 Perfil Longitudinal insertado en el plano CAD (capas TOPO_PERFIL / TN / RAS).');
}

function handleExportProfileCsv() {
  if (!profile.value) return;
  const csv = buildProfileCsv(profile.value);
  const safe = projectName.value.replace(/[^A-Za-z0-9_-]+/g, '_') || 'Perfil';
  downloadTextFile(`${safe}_Perfil_Longitudinal.csv`, csv, 'text/csv');
  notify('📄 Perfil Longitudinal exportado a CSV (Excel).');
}

function handleOpenVolumen() {
  if (!surface.value) {
    const ok = handleBuildSurface(true);
    if (!ok) return;
  }
  focusToolspaceTab('civil');
  civil.showVolumeMap = !civil.showVolumeMap;
  syncToCad(false);
  if (volumeResult.value) {
    notify(
      `📦 Volúmenes (Z=${civil.padDesignZ.toFixed(2)}m): Corte ${volumeResult.value.cutM3.toFixed(1)} m³ · Relleno ${volumeResult.value.fillM3.toFixed(1)} m³.`,
      4800
    );
  }
}

function handleApplyBalanceZ() {
  if (!volumeResult.value || volumeResult.value.balanceZ === null) return;
  civil.padDesignZ = Number(volumeResult.value.balanceZ.toFixed(3));
  syncToCad(false);
  notify(`⚖️ Cota de Balance aplicada: Z = ${civil.padDesignZ.toFixed(3)} m (Corte ≈ Relleno).`);
}

function handleUpdateCivil(patch: Partial<CivilState>) {
  const needsAlignRebuild =
    patch.alignmentSource !== undefined ||
    patch.startStation !== undefined ||
    patch.stationInterval !== undefined;
  Object.assign(civil, patch);
  if (alignment.value && needsAlignRebuild) {
    handleBuildAlignment(true);
  } else {
    syncToCad(false);
  }
}

function buildCurrentProjectRecord(name: string): SavedProjectRecord {
  const cleanName = name.trim() || projectName.value || 'Proyecto_CAD';
  const existing = localProjects.value.find(
    (p) => p.name.toLowerCase() === cleanName.toLowerCase()
  );
  return {
    id: existing?.id || `proj-${Date.now().toString(36)}`,
    name: cleanName,
    updatedAt: new Date().toISOString(),
    utmZone: utmZone.value,
    pointCount: points.value.length,
    storage: 'local',
    snapshot: {
      version: 4,
      projectName: cleanName,
      utmZone: utmZone.value,
      points: points.value,
      groups: groups.value,
      boundary: boundary.value,
      display: { ...display },
      cadastral: {
        showBearings: cadastral.showBearings,
        showAreaLabel: cadastral.showAreaLabel,
        showTable: cadastral.showTable,
        showLots: false,
        showLotBearings: cadastral.showLotBearings,
        secDecimals: cadastral.secDecimals,
        showAzimuthInTable: cadastral.showAzimuthInTable,
        tableAnchor: cadastral.tableAnchor,
        tableTarget: 'main'
      },
      surfaceSettings: { ...surfaceSettings },
      civil: { ...civil },
      hasSurface: Boolean(surface.value),
      hasAlignment: Boolean(alignment.value)
    }
  };
}

function handleSaveLocalProject(name: string) {
  projectName.value = name;
  const rec = buildCurrentProjectRecord(name);
  localProjects.value = saveLocalProject(rec);
  notify(`💾 Proyecto "${rec.name}" guardado localmente (${rec.pointCount} puntos).`);
}

function handleDeleteLocalProject(id: string) {
  localProjects.value = deleteLocalProject(id);
  notify('🗑️ Proyecto local eliminado.');
}

function handleLoadSavedProject(rec: SavedProjectRecord) {
  const s = rec.snapshot;
  if (!s) return;
  projectName.value = s.projectName || rec.name;
  activeFileName.value = `${projectName.value} (${rec.storage === 'cloud' ? 'Nube' : 'Local'})`;
  utmZone.value = s.utmZone === 18 ? 18 : 17;
  points.value = s.points || [];
  groups.value = s.groups?.length ? s.groups : [createDefaultAllGroup()];
  boundary.value = s.boundary || null;
  if (s.display) Object.assign(display, s.display);
  if (s.cadastral) Object.assign(cadastral, s.cadastral, { lotDivision: null });
  if (s.surfaceSettings) Object.assign(surfaceSettings, s.surfaceSettings);
  if (s.civil) Object.assign(civil, s.civil);

  surface.value = null;
  alignment.value = null;
  spotElevations.value = [];

  if (s.hasSurface && points.value.length >= 3) {
    handleBuildSurface(false);
  }
  if (s.hasAlignment) {
    handleBuildAlignment(true);
  }
  syncToCad(true);
  notify(`📂 Proyecto "${projectName.value}" restaurado (${points.value.length} puntos).`);
}

function handleExportProjectJson(name: string) {
  const rec = buildCurrentProjectRecord(name);
  const safe = rec.name.replace(/[^A-Za-z0-9_-]+/g, '_') || 'Proyecto_CAD';
  downloadTextFile(`${safe}.cadpro.json`, JSON.stringify(rec, null, 2), 'application/json');
  notify(`⬇️ Archivo "${safe}.cadpro.json" exportado.`);
}

async function handleImportProjectJson(file: File) {
  try {
    const txt = await file.text();
    const parsed = JSON.parse(txt) as SavedProjectRecord;
    if (!parsed || !parsed.snapshot) {
      notify('⚠️ El archivo JSON no es un proyecto válido de CAD Pro.');
      return;
    }
    handleLoadSavedProject(parsed);
  } catch {
    notify('❌ No se pudo leer el archivo .cadpro.json.');
  }
}

// ==================== PHASE 2: CATASTRO ANATI HANDLERS ====================

function handleToggleRumbos() {
  if (!ensureActiveParcel()) {
    notify('⚠️ Carga Demo UTM, importa puntos o selecciona una polilínea CAD primero.');
    return;
  }
  const next = !cadastral.showBearings;
  cadastral.showBearings = next;
  if (next) {
    cadastral.showAreaLabel = true;
    focusToolspaceTab('catastro');
  }
  syncToCad(false);
  notify(
    next
      ? `🧭 RUMBOS activado: ${parcelMetrics.value?.legs.length || 0} tramos acotados + Área ${parcelMetrics.value?.anatiAreaText || ''}.`
      : '🧭 Rumbos y distancias ocultados.'
  );
}

function handleToggleCuadro() {
  if (!ensureActiveParcel()) {
    notify('⚠️ Carga Demo UTM, importa puntos o selecciona una polilínea CAD primero.');
    return;
  }
  const next = !cadastral.showTable;
  cadastral.showTable = next;
  if (next) {
    focusToolspaceTab('catastro');
  }
  syncToCad(false);
  if (next) {
    surveyCad.zoomExtents();
    notify('📋 CUADRO de Datos de Campo ANATI insertado en el plano CAD (capas TOPO_CUADRO_DATOS / TEXTO).');
  } else {
    notify('📋 Cuadro de Datos ocultado.');
  }
}

function handleOpenLoteo() {
  if (!ensureActiveParcel()) {
    notify('⚠️ Necesitas un polígono cerrado (Demo UTM o polilínea CAD) para usar LOTE.');
    return;
  }
  focusToolspaceTab('catastro');
  loteoModalOpen.value = true;
}

function handleUseSelectedPolyline() {
  const { polyline, fromSelection } = surveyCad.getSelectedPolyline();
  if (!polyline) {
    notify('⚠️ No se encontró una polilínea cerrada en el plano. Dibuja una PLINE o abre un DWG/DXF.');
    return;
  }
  boundary.value = {
    name: `CAD_${polyline.layer}`,
    closed: polyline.closed,
    color: '#f59e0b',
    points: polyline.vertices.map((v) => ({ e: v.e, n: v.n, z: v.z, id: v.id }))
  };
  display.showBoundary = true;
  cadastral.showBearings = true;
  cadastral.showAreaLabel = true;
  cadastral.lotDivision = null;
  cadastral.showLots = false;
  cadastral.tableTarget = 'main';
  cadastral.tableAnchor = null;
  focusToolspaceTab('catastro');
  syncToCad(false);
  handleZoomParcel();
  notify(
    `📐 Polilínea ${fromSelection ? 'seleccionada' : `de capa "${polyline.layer}"`} adoptada (${polyline.vertexCount} vértices · ${parcelMetrics.value?.anatiAreaText || ''}).`
  );
}

function handleBuildBoundaryFromUids(uids: string[]) {
  const ordered = points.value.filter((p) => uids.includes(p.uid));
  if (ordered.length < 3) return;
  boundary.value = {
    name: 'POLIGONO_SELECCION',
    closed: true,
    color: '#f59e0b',
    points: ordered.map((p) => ({ e: p.e, n: p.n, z: p.z, id: p.idLabel }))
  };
  display.showBoundary = true;
  cadastral.showBearings = true;
  cadastral.showAreaLabel = true;
  cadastral.lotDivision = null;
  cadastral.showLots = false;
  cadastral.tableTarget = 'main';
  syncToCad(false);
  notify(`📐 Polígono creado con ${ordered.length} puntos seleccionados.`);
}

function handleBuildBoundaryFromGroup(groupId: string) {
  const grp = groups.value.find((g) => g.id === groupId);
  const matching = evalResult.value.assignments
    .filter((a) => a.matchedGroupIds.includes(groupId))
    .map((a) => a.point);
  if (matching.length < 3) {
    notify('⚠️ Ese grupo tiene menos de 3 puntos para formar un polígono.');
    return;
  }
  boundary.value = {
    name: grp ? grp.name : 'POLIGONO_GRUPO',
    closed: true,
    color: '#f59e0b',
    points: matching.map((p) => ({ e: p.e, n: p.n, z: p.z, id: p.idLabel }))
  };
  display.showBoundary = true;
  cadastral.showBearings = true;
  cadastral.showAreaLabel = true;
  cadastral.lotDivision = null;
  cadastral.showLots = false;
  cadastral.tableTarget = 'main';
  syncToCad(false);
  handleZoomParcel();
  notify(`📐 Polígono catastral generado desde "${grp?.name}" (${matching.length} vértices).`);
}

function handleToggleParcelClosed() {
  if (!boundary.value) return;
  boundary.value = { ...boundary.value, closed: !boundary.value.closed };
  cadastral.lotDivision = null;
  cadastral.showLots = false;
  syncToCad(false);
}

function handleReverseParcelOrder() {
  if (!boundary.value || boundary.value.points.length < 2) return;
  const pts = [...boundary.value.points];
  const first = pts[0];
  const reversed = [first, ...pts.slice(1).reverse()];
  boundary.value = { ...boundary.value, points: reversed };
  syncToCad(false);
  notify('🔄 Sentido del polígono invertido (horario ↔ antihorario).');
}

function handleZoomParcel() {
  if (!parcelMetrics.value) return;
  surveyCad.zoomToBox(parcelMetrics.value.bounds, 0.25);
}

function handleUpdateCadastral(patch: Partial<CadastralState>) {
  Object.assign(cadastral, patch);
  syncToCad(false);
}

async function handlePickTableAnchor() {
  if (!ensureActiveParcel()) return;
  notify('📍 Haz clic en el plano CAD para ubicar la esquina superior izquierda del Cuadro ANATI (Esc para cancelar)...', 6000);
  const pt = await surveyCad.pickPointOnCanvas('Especifique esquina superior izquierda del Cuadro de Datos ANATI:');
  if (!pt) {
    notify('Ubicación manual cancelada.');
    return;
  }
  cadastral.tableAnchor = pt;
  cadastral.showTable = true;
  syncToCad(false);
  notify(`📋 Cuadro ANATI ubicado en E=${pt.e.toFixed(2)}, N=${pt.n.toFixed(2)}.`);
}

async function handleCopyTableCsv() {
  if (!parcelMetrics.value) return;
  let targetMetrics = parcelMetrics.value;
  let title = projectName.value;
  if (cadastral.tableTarget !== 'main' && cadastral.lotDivision) {
    const found = cadastral.lotDivision.lots.find((l) => l.id === cadastral.tableTarget);
    if (found) {
      targetMetrics = found.metrics;
      title = `${projectName.value} - ${found.name}`;
    }
  }
  const csv = buildAnatiTableCsv(targetMetrics, title, utmZone.value, cadastral.showAzimuthInTable);
  try {
    await navigator.clipboard.writeText(csv);
    notify('📄 Cuadro de Datos ANATI copiado al portapapeles (listo para pegar en Excel).');
  } catch {
    downloadTextFile(`${title.replace(/[^A-Za-z0-9_-]+/g, '_')}_Cuadro_ANATI.csv`, csv, 'text/csv');
    notify('📄 Cuadro de Datos descargado como archivo CSV.');
  }
}

function handleApplyLots(payload: { result: LotSubdivisionResult; showLotBearings: boolean }) {
  cadastral.lotDivision = payload.result;
  cadastral.showLots = true;
  cadastral.showLotBearings = payload.showLotBearings;
  syncToCad(false);
  if (cadastral.showTable) {
    surveyCad.zoomExtents();
  } else {
    handleZoomParcel();
  }
  notify(
    `✂️ Subdivisión aplicada: ${payload.result.lots.length} lotes dibujados en TOPO_LOTES (${payload.result.cutVertices.length} mojones de corte).`
  );
}

function handleZoomLot(lotId: string) {
  const lot = cadastral.lotDivision?.lots.find((l) => l.id === lotId);
  if (!lot) return;
  surveyCad.zoomToBox(lot.metrics.bounds, 0.3);
}

function handleAddCutPointsToCogo() {
  const cuts = cadastral.lotDivision?.cutVertices;
  if (!cuts || cuts.length === 0) return;

  let nextNum = nextPointNumber.value;
  const added: CogoPoint[] = [];
  for (const cv of cuts) {
    const exists = points.value.some((p) => Math.hypot(p.e - cv.e, p.n - cv.n) < 0.01);
    if (exists) continue;
    added.push({
      uid: nextPointUid(),
      num: nextNum,
      idLabel: cv.id,
      e: cv.e,
      n: cv.n,
      z: cv.z ?? 0,
      desc: cv.desc || 'CORTE'
    });
    nextNum++;
  }

  if (added.length === 0) {
    notify('Los mojones de corte ya existen en la lista de puntos COGO.');
    return;
  }

  points.value = [...points.value, ...added];

  // Ensure a dedicated "Mojones de Corte" group exists at high priority
  const hasCutGroup = groups.value.some((g) => g.id === 'grp-corte-lotes');
  if (!hasCutGroup) {
    const cutGrp: PointGroup = {
      id: 'grp-corte-lotes',
      name: 'Mojones de Corte',
      layerName: buildGroupLayerName('Mojones de Corte'),
      visible: true,
      color: '#ec4899',
      filterType: 'code',
      codes: ['CORTE', 'MOJ CORTE*'],
      rangeSpec: '',
      selectedUids: [],
      showLabels: true,
      markerScale: 1.15,
      priority: 5
    };
    const allGrp = groups.value.find((g) => g.isDefaultAll) || createDefaultAllGroup();
    const others = groups.value
      .filter((g) => !g.isDefaultAll)
      .sort((a, b) => a.priority - b.priority);
    groups.value = [cutGrp, ...others, allGrp].map((g, i) => ({
      ...g,
      priority: g.isDefaultAll ? 9999 : (i + 1) * 10
    }));
  }

  syncToCad(false);
  notify(`📍 ${added.length} mojones de corte agregados a Puntos COGO (grupo "Mojones de Corte").`);
}

function handleClearLots() {
  cadastral.lotDivision = null;
  cadastral.showLots = false;
  cadastral.tableTarget = 'main';
  syncToCad(false);
  notify('🗑️ Subdivisión de lotes eliminada del plano.');
}

// ==================== PHASE 1: COGO POINTS & GROUPS HANDLERS ====================

function handleImportPoints(payload: {
  points: CogoPoint[];
  replaceExisting: boolean;
  autoCreateGroups: boolean;
}) {
  if (payload.replaceExisting) {
    points.value = payload.points;
    boundary.value = null;
    cadastral.lotDivision = null;
    cadastral.showLots = false;
  } else {
    points.value = [...points.value, ...payload.points];
  }

  if (payload.autoCreateGroups) {
    const codes = extractUniqueCodes(payload.points);
    const nextPriority = 10;
    const existingNames = new Set(groups.value.map((g) => g.name.toLowerCase()));
    const newGroups: PointGroup[] = [];

    codes.forEach((c, idx) => {
      const grpName = `Código ${c.code}`;
      if (existingNames.has(grpName.toLowerCase())) return;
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
      priority: 5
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
  const grp = groups.value.find((g) => g.layerName === name);
  if (grp) grp.visible = isOn;
  if (name === 'TOPO_RUMBOS_DIST') cadastral.showBearings = isOn;
  if (name === 'TOPO_AREA_CENTRO') cadastral.showAreaLabel = isOn;
  if (name === 'TOPO_CUADRO_DATOS') cadastral.showTable = isOn;
  if (name === 'TOPO_LOTES') cadastral.showLots = isOn;
  if (name === 'TOPO_TIN') surfaceSettings.showTin = isOn;
  if (name === 'TOPO_CURVAS_MENOR' || name === 'TOPO_CURVAS_MAYOR') surfaceSettings.showContours = isOn;
  if (name === 'TOPO_CURVAS_LBL') surfaceSettings.showContourLabels = isOn;
  if (name === 'TOPO_EJE') civil.showAlignment = isOn;
  if (name === 'TOPO_EJE_EST') civil.showStations = isOn;
  if (name === 'TOPO_PERFIL') civil.showProfileInCad = isOn;
  if (name === 'TOPO_VOL_CORTE' || name === 'TOPO_VOL_RELLENO') civil.showVolumeMap = isOn;
  refreshCadLayers();
}

function handleExportDxf() {
  if (points.value.length === 0 && !boundary.value && !surface.value && !alignment.value) {
    notify('⚠️ Carga puntos COGO o la Demo UTM primero para exportar DXF.');
    return;
  }
  const dxf = buildSurveyDxf({
    points: points.value,
    groups: groups.value,
    boundary: boundary.value,
    display,
    cadastral,
    parcelMetrics: parcelMetrics.value,
    surface: surface.value,
    surfaceSettings,
    spotElevations: spotElevations.value,
    alignment: alignment.value,
    profile: profile.value,
    volumeResult: volumeResult.value,
    civil,
    projectName: projectName.value,
    utmZone: utmZone.value,
    onlyVisible: true
  });
  const safeName = projectName.value.replace(/[^A-Za-z0-9_-]+/g, '_') || 'Topografia_Pro';
  const utmSuffix = `_UTM${utmZone.value}N`;
  const fileBase = safeName.toUpperCase().endsWith(utmSuffix) ? safeName : `${safeName}${utmSuffix}`;
  downloadTextFile(`${fileBase}.dxf`, dxf);

  const extras: string[] = [];
  if (cadastral.showBearings) extras.push('Rumbos');
  if (cadastral.showTable) extras.push('Cuadro ANATI');
  if (cadastral.showLots && cadastral.lotDivision) extras.push(`${cadastral.lotDivision.lots.length} Lotes`);
  if (surface.value && surfaceSettings.showTin) extras.push(`${surface.value.stats.triangleCount} 3DFACE TIN`);
  if (surface.value && surfaceSettings.showContours) extras.push(`${surface.value.contours.length} Curvas 3D`);
  if (alignment.value && civil.showAlignment) extras.push('Eje');
  if (alignment.value && civil.showProfileInCad) extras.push('Perfil');
  const extraStr = extras.length > 0 ? ` + ${extras.join(', ')}` : '';
  notify(`💾 DXF AC1015 exportado (${evalResult.value.visibleCount} pts${extraStr}).`);
}

async function handleSendToCalculos() {
  const parcelPts = boundary.value?.points;
  const visiblePts = evalResult.value.assignments
    .filter((a) => a.isVisible)
    .map((a) => a.point);

  let toSend: CogoPoint[] = [];
  if (parcelPts && parcelPts.length >= 3) {
    toSend = parcelPts.slice(0, 60).map((p, idx) => ({
      uid: `b-${idx}`,
      num: idx + 1,
      idLabel: p.id || String(idx + 1),
      e: p.e,
      n: p.n,
      z: p.z ?? 0,
      desc: 'MOJ'
    }));
  } else {
    const visibleMoj = visiblePts.filter((p) => p.desc.toUpperCase().startsWith('MOJ'));
    toSend = (visibleMoj.length >= 3 ? visibleMoj : visiblePts).slice(0, 60);
  }

  if (toSend.length < 3) {
    notify('⚠️ Necesitas al menos 3 vértices para enviar un polígono a Planos ANATI.');
    return;
  }

  const url = await encodePointsForCalculos({
    projectName: projectName.value,
    utmZone: utmZone.value,
    crsMode: 'utm',
    closed: boundary.value ? boundary.value.closed : true,
    points: toSend
  });
  window.open(url, '_blank', 'noopener');
  notify(`⚡ Enviados ${toSend.length} vértices a calculos.ricardosanjur.com para hoja oficial ANATI.`);
}
</script>
