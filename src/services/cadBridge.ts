import {
  AcApContext,
  AcApDocManager,
  AcEdCommand,
  AcEdOpenMode,
  AcEdPromptPointOptions,
  AcEdPromptStatus,
  LIBREDWG_PARSER_WORKER_FILE
} from '@mlightcad/cad-simple-viewer';
import {
  AcCmColor,
  AcDb2dPolyline,
  AcDbCircle,
  AcDbDatabaseConverterManager,
  AcDbEntity,
  AcDbFileType,
  AcDbLine,
  AcDbPolyline,
  AcDbText,
  AcDbTextHorizontalMode,
  AcDbTextVerticalMode,
  AcGeBox2d,
  AcGePoint2d,
  AcGePoint3d
} from '@mlightcad/data-model';
import { AcDbLibreDwgConverter } from '@mlightcad/libredwg-converter';
import type {
  AlignmentModel,
  BoundaryLink,
  CadLayerRow,
  CadPolylineInfo,
  CadastralState,
  CadastralVertex,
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
import { evaluatePointAssignments } from '@/services/pointGroupEngine';
import { analyzePolygon, formatAnatiArea, formatNumber } from '@/services/cadastralEngine';

let dwgConverterRegistered = false;
let commandsRegistered = false;

/**
 * Registers LibreDWG WASM worker for native .DWG loading in browser.
 * Call once BEFORE MlCadViewer mounts.
 */
export function registerDwgConverter(): void {
  if (dwgConverterRegistered) return;
  try {
    const parserWorkerUrl = `./assets/${LIBREDWG_PARSER_WORKER_FILE}`;
    AcDbDatabaseConverterManager.instance.register(
      AcDbFileType.DWG,
      new AcDbLibreDwgConverter({
        convertByEntityType: false,
        useWorker: true,
        parserWorkerUrl
      })
    );
    dwgConverterRegistered = true;
  } catch (err) {
    console.error('[cadBridge] Failed to register LibreDWG converter:', err);
  }
}

export interface SurveyCommandHandlers {
  onImportPoints: () => void;
  onNewPointGroup: () => void;
  onZoomPoints: () => void;
  onExportDxf: () => void;
  onLoadDemo: () => void;
  onRumbos: () => void;
  onCuadro: () => void;
  onLote: () => void;
  onUseSelectedPolyline: () => void;
  onTin: () => void;
  onCurvas: () => void;
  onCota: () => void;
  onEje: () => void;
  onPerfil: () => void;
  onVolumen: () => void;
  onProyectos: () => void;
}

class ActionSurveyCommand extends AcEdCommand {
  private readonly action: () => void;

  constructor(globalName: string, localName: string, action: () => void) {
    super();
    this.globalName = globalName;
    this.localName = localName;
    this.mode = AcEdOpenMode.Read;
    this.recordsUndoStack = false;
    this.action = action;
  }

  async execute(_context: AcApContext): Promise<void> {
    this.action();
  }
}

export function registerSurveyCommands(handlers: SurveyCommandHandlers): void {
  if (commandsRegistered) return;
  try {
    const cmdStack = AcApDocManager.instance.commandManager;
    const defs: Array<[string, string, string[], () => void]> = [
      ['IMPORTPTS', 'IMPORTPTS', ['IP', 'IMP'], handlers.onImportPoints],
      ['PTGROUP', 'PTGROUP', ['PG', 'GRUPOS'], handlers.onNewPointGroup],
      ['ZOOMPTS', 'ZOOMPTS', ['ZP'], handlers.onZoomPoints],
      ['EXPORTDXF', 'EXPORTDXF', ['EXD'], handlers.onExportDxf],
      ['TOPODEMO', 'TOPODEMO', ['TD'], handlers.onLoadDemo],
      // Phase 2 — Herramientas Catastrales ANATI
      ['RUMBOS', 'RUMBOS', ['RB', 'ACOTAR', 'ANOTAR'], handlers.onRumbos],
      ['CUADRO', 'CUADRO', ['CD', 'TABLA', 'DATOS'], handlers.onCuadro],
      ['LOTE', 'LOTE', ['LOTES', 'DIVIDIR', 'SEGREGAR'], handlers.onLote],
      ['POLIGONO', 'POLIGONO', ['POL', 'LINDERO'], handlers.onUseSelectedPolyline],
      // Phase 3 — Superficies TIN y Curvas de Nivel
      ['TIN', 'TIN', ['SUPERFICIE', 'SURF', 'DELAUNAY'], handlers.onTin],
      ['CURVAS', 'CURVAS', ['CN', 'CONTOURS', 'NIVEL'], handlers.onCurvas],
      ['COTA', 'COTA', ['SPOT', 'ELEV'], handlers.onCota],
      // Phase 4 — Alineamientos, Perfiles, Volúmenes y Proyectos
      ['EJE', 'EJE', ['ALINEAMIENTO', 'ALIGN', 'ABSCISAS'], handlers.onEje],
      ['PERFIL', 'PERFIL', ['PROFILE', 'RASANTE'], handlers.onPerfil],
      ['VOLUMEN', 'VOLUMEN', ['VOL', 'TERRACERIA', 'CUBICACION'], handlers.onVolumen],
      ['PROYECTOS', 'PROYECTOS', ['GUARDAR', 'NUBE', 'CLOUD'], handlers.onProyectos]
    ];

    for (const [gName, lName, aliases, fn] of defs) {
      if (!cmdStack.lookupGlobalCmd(gName)) {
        cmdStack.addCommand('TOPO', gName, lName, new ActionSurveyCommand(gName, lName, fn), aliases);
      }
    }
    commandsRegistered = true;
  } catch (err) {
    console.warn('[cadBridge] Could not register custom AutoCAD commands:', err);
  }
}

const BLANK_METRIC_DXF = [
  '0', 'SECTION',
  '2', 'HEADER',
  '9', '$ACADVER', '1', 'AC1015',
  '9', '$INSUNITS', '70', '6',
  '9', '$MEASUREMENT', '70', '1',
  '9', '$EXTMIN', '10', '0.0', '20', '0.0', '30', '0.0',
  '9', '$EXTMAX', '10', '100.0', '20', '100.0', '30', '0.0',
  '0', 'ENDSEC',
  '0', 'SECTION',
  '2', 'TABLES',
  '0', 'TABLE', '2', 'LTYPE', '5', '5', '100', 'AcDbSymbolTable', '70', '1',
  '0', 'LTYPE', '5', '14', '100', 'AcDbSymbolTableRecord', '100', 'AcDbLinetypeTableRecord',
  '2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0.0',
  '0', 'ENDTAB',
  '0', 'TABLE', '2', 'LAYER', '5', '2', '100', 'AcDbSymbolTable', '70', '1',
  '0', 'LAYER', '5', '10', '100', 'AcDbSymbolTableRecord', '100', 'AcDbLayerTableRecord',
  '2', '0', '70', '0', '62', '7', '6', 'CONTINUOUS',
  '0', 'ENDTAB',
  '0', 'TABLE', '2', 'STYLE', '5', '3', '100', 'AcDbSymbolTable', '70', '1',
  '0', 'STYLE', '5', '11', '100', 'AcDbSymbolTableRecord', '100', 'AcDbTextStyleTableRecord',
  '2', 'STANDARD', '70', '0', '40', '0.0', '41', '1.0', '50', '0.0', '71', '0', '42', '1.0', '3', 'txt', '4', '',
  '0', 'ENDTAB',
  '0', 'ENDSEC',
  '0', 'SECTION',
  '2', 'ENTITIES',
  '0', 'ENDSEC',
  '0', 'EOF',
  ''
].join('\r\n');

function createAlignedText(params: {
  text: string;
  x: number;
  y: number;
  height: number;
  layer: string;
  rotationRad?: number;
  hMode?: AcDbTextHorizontalMode;
  vMode?: AcDbTextVerticalMode;
}): AcDbText {
  const {
    text,
    x,
    y,
    height,
    layer,
    rotationRad = 0,
    hMode = AcDbTextHorizontalMode.LEFT,
    vMode = AcDbTextVerticalMode.BASELINE
  } = params;
  const t = new AcDbText();
  t.textString = text;
  t.height = height;
  t.layer = layer;
  t.rotation = rotationRad;
  const pt = new AcGePoint3d(x, y, 0);
  t.position = pt;
  if (hMode !== AcDbTextHorizontalMode.LEFT || vMode !== AcDbTextVerticalMode.BASELINE) {
    t.horizontalMode = hMode;
    t.verticalMode = vMode;
    t.alignmentPoint = new AcGePoint3d(x, y, 0);
  }
  return t;
}

/**
 * Manages our COGO points, boundary polyline, and Phase 2 ANATI Cadastral entities
 * (RUMBOS, AREA, CUADRO DE DATOS, LOTES) inside the active MLightCAD document.
 */
class SurveyCadSyncController {
  private managedEntities: AcDbEntity[] = [];
  private managedIds = new Set<string>();
  private initializedDoc = false;

  private getDocAndView() {
    const mgr = AcApDocManager.instance;
    if (!mgr) return null;
    const doc = mgr.curDocument;
    const view = mgr.curView;
    if (!doc || !view) return null;
    return { mgr, doc, view, db: doc.database };
  }

  /**
   * Ensures MLightCAD has an active initialized Model layout view so `addEntity` and `zoomTo`
   * work immediately without waiting on remote CDN templates.
   */
  async ensureDocumentInitialized(): Promise<boolean> {
    const ctx = this.getDocAndView();
    if (!ctx) return false;
    const hasLayoutView = Boolean(
      (ctx.view as unknown as { activeLayoutView?: unknown }).activeLayoutView
    );
    if (this.initializedDoc && hasLayoutView) return true;
    try {
      const buf = new TextEncoder().encode(BLANK_METRIC_DXF).buffer;
      const ok = await ctx.mgr.openDocument('Nuevo_Plano_UTM.dxf', buf, {
        mode: AcEdOpenMode.Write
      });
      this.initializedDoc = ok;
      return ok;
    } catch (err) {
      console.warn('[cadBridge] ensureDocumentInitialized warning:', err);
      return false;
    }
  }

  clearManagedEntities(): void {
    const ctx = this.getDocAndView();
    if (!ctx) {
      this.managedEntities = [];
      this.managedIds.clear();
      return;
    }
    const { view } = ctx;
    for (const ent of this.managedEntities) {
      try {
        view.removeEntity(ent);
      } catch {
        // ignore if view was already reset by opening a new drawing
      }
      try {
        ent.erase();
      } catch {
        // ignore if database was replaced
      }
    }
    this.managedEntities = [];
    this.managedIds.clear();
  }

  resetTrackedReferencesOnly(): void {
    this.managedEntities = [];
    this.managedIds.clear();
  }

  ensureLayer(layerName: string, hexColor: string, isOn: boolean): void {
    const ctx = this.getDocAndView();
    if (!ctx) return;
    const { doc } = ctx;
    try {
      doc.layerService.createLayers([layerName]);
      const color = new AcCmColor().setRGBFromCss(hexColor);
      doc.layerStore.setLayerColor(layerName, color);
      doc.layerStore.setLayerOn(layerName, isOn);
    } catch (err) {
      console.warn(`[cadBridge] ensureLayer(${layerName}) warning:`, err);
    }
  }

  /**
   * Instant visibility toggle via MLightCAD's AcApLayerStore (no entity rebuild!).
   */
  setGroupVisibility(group: PointGroup, visible: boolean): void {
    const ctx = this.getDocAndView();
    if (!ctx) return;
    try {
      ctx.doc.layerStore.setLayerOn(group.layerName, visible);
    } catch (err) {
      console.warn(`[cadBridge] setGroupVisibility(${group.layerName}) warning:`, err);
    }
  }

  /**
   * Re-renders all COGO points, boundary polyline, and Phase 2 ANATI cadastral overlays
   * (RUMBOS, AREA, CUADRO DE DATOS DE CAMPO, LOTES) into MLightCAD modelSpace.
   */
  syncSurveyEntities(params: {
    points: CogoPoint[];
    groups: PointGroup[];
    boundary: BoundaryLink | null;
    display: SurveyDisplayOptions;
    cadastral?: CadastralState;
    parcelMetrics?: PolygonMetrics | null;
    surface?: SurfaceModel | null;
    surfaceSettings?: SurfaceSettings;
    spotElevations?: SpotElevationMarker[];
    alignment?: AlignmentModel | null;
    profile?: LongitudinalProfile | null;
    volumeResult?: VolumeResult | null;
    civil?: CivilState;
    projectName?: string;
    utmZone?: 17 | 18;
    autoZoom?: boolean;
  }): void {
    const ctx = this.getDocAndView();
    if (!ctx) return;

    const { doc, view, db } = ctx;
    const {
      points,
      groups,
      boundary,
      display,
      cadastral,
      parcelMetrics,
      surface = null,
      surfaceSettings,
      spotElevations = [],
      alignment = null,
      profile = null,
      volumeResult = null,
      civil,
      projectName = 'POLIGONO',
      utmZone = 17,
      autoZoom = false
    } = params;

    this.clearManagedEntities();

    const hasBoundary = Boolean(boundary && boundary.points.length >= 2);
    const hasLots = Boolean(cadastral?.lotDivision && cadastral.lotDivision.lots.length > 0);
    const hasSurface = Boolean(surface && surface.triangles.length > 0);
    const hasAlignment = Boolean(alignment && alignment.vertices.length >= 2);
    if (points.length === 0 && !hasBoundary && !hasLots && !hasSurface && !hasAlignment) {
      return;
    }

    // Ensure every Point Group has its layer created with exact color & visibility
    for (const grp of groups) {
      this.ensureLayer(grp.layerName, grp.color, grp.visible);
    }
    if (hasBoundary) {
      this.ensureLayer('TOPO_LINDERO', boundary!.color || '#f59e0b', display.showBoundary);
    }

    // Compute coordinate spread to size markers, labels & ANATI table ergonomically (UTM or local)
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const pt of points) {
      if (pt.e < minX) minX = pt.e;
      if (pt.e > maxX) maxX = pt.e;
      if (pt.n < minY) minY = pt.n;
      if (pt.n > maxY) maxY = pt.n;
    }
    if (boundary) {
      for (const p of boundary.points) {
        if (p.e < minX) minX = p.e;
        if (p.e > maxX) maxX = p.e;
        if (p.n < minY) minY = p.n;
        if (p.n > maxY) maxY = p.n;
      }
    }
    const span = Number.isFinite(minX) ? Math.max(maxX - minX, maxY - minY, 20) : 100;
    const baseScale =
      Math.max(0.28, Math.min(span * 0.0085, 3.8)) * (display.globalTextScale || 1);

    const { assignments } = evaluatePointAssignments(points, groups);
    const modelSpace = db.tables.blockTable.modelSpace;
    const batch: AcDbEntity[] = [];

    // 0. Phase 3: TIN Surface & Contours (drawn first so points, boundary & labels stay crisp on top)
    if (surface && surfaceSettings && surface.triangles.length > 0) {
      // 0a. TIN Wireframe (unique edges)
      if (surfaceSettings.showTin) {
        this.ensureLayer('TOPO_TIN', '#475569', true);
        for (const [ia, ib] of surface.edges) {
          const va = surface.vertices[ia];
          const vb = surface.vertices[ib];
          const edgeLine = new AcDbLine(
            new AcGePoint3d(va.e, va.n, 0),
            new AcGePoint3d(vb.e, vb.n, 0)
          );
          edgeLine.layer = 'TOPO_TIN';
          batch.push(edgeLine);
        }
      }

      // 0b. Contour lines (minor + major)
      if (surfaceSettings.showContours && surface.contours.length > 0) {
        this.ensureLayer('TOPO_CURVAS_MENOR', '#b45309', true);
        this.ensureLayer('TOPO_CURVAS_MAYOR', '#fb923c', true);

        const hasMajor = surface.contours.some((c) => c.isMajor);
        if (surfaceSettings.showContourLabels) {
          this.ensureLayer('TOPO_CURVAS_LBL', '#fed7aa', true);
        }

        const lblTh = baseScale * 0.62;
        for (const c of surface.contours) {
          if (c.points.length < 2) continue;
          const poly = new AcDbPolyline();
          c.points.forEach((p, idx) => {
            poly.addVertexAt(idx, new AcGePoint2d(p.e, p.n));
          });
          poly.closed = c.closed;
          poly.elevation = c.elevation;
          poly.layer = c.isMajor ? 'TOPO_CURVAS_MAYOR' : 'TOPO_CURVAS_MENOR';
          batch.push(poly);

          // Elevation label on major contours (or on minor if no major exist)
          if (surfaceSettings.showContourLabels && c.labelAnchor && (c.isMajor || !hasMajor)) {
            const zTxt = Number.isInteger(c.elevation)
              ? c.elevation.toFixed(1)
              : c.elevation.toFixed(2).replace(/0$/, '');
            batch.push(
              createAlignedText({
                text: zTxt,
                x: c.labelAnchor.e,
                y: c.labelAnchor.n,
                height: c.isMajor ? lblTh * 1.08 : lblTh * 0.9,
                layer: 'TOPO_CURVAS_LBL',
                rotationRad: c.labelAnchor.rotationRad,
                hMode: AcDbTextHorizontalMode.CENTER,
                vMode: AcDbTextVerticalMode.MIDDLE
              })
            );
          }
        }
      }

      // 0c. Spot elevation query markers (COTA)
      if (spotElevations.length > 0) {
        this.ensureLayer('TOPO_COTAS_INTERP', '#2dd4bf', true);
        const sr = baseScale * 0.42;
        const sth = baseScale * 0.68;
        for (const sp of spotElevations) {
          const c = new AcDbCircle(new AcGePoint3d(sp.e, sp.n, 0), sr);
          c.layer = 'TOPO_COTAS_INTERP';
          batch.push(c);
          const h1 = new AcDbLine(new AcGePoint3d(sp.e - sr * 1.6, sp.n, 0), new AcGePoint3d(sp.e + sr * 1.6, sp.n, 0));
          h1.layer = 'TOPO_COTAS_INTERP';
          batch.push(h1);
          const v1 = new AcDbLine(new AcGePoint3d(sp.e, sp.n - sr * 1.6, 0), new AcGePoint3d(sp.e, sp.n + sr * 1.6, 0));
          v1.layer = 'TOPO_COTAS_INTERP';
          batch.push(v1);
          batch.push(
            createAlignedText({
              text: `Z=${sp.z.toFixed(2)} (${sp.slopePct.toFixed(1)}%)`,
              x: sp.e + sr * 2.1,
              y: sp.n + sth * 0.35,
              height: sth,
              layer: 'TOPO_COTAS_INTERP'
            })
          );
        }
      }

      // 0d. Phase 4: Cut/Fill Earthworks Map overlay on TIN triangles
      if (civil?.showVolumeMap && volumeResult?.mode === 'pad' && volumeResult.triangleStates) {
        this.ensureLayer('TOPO_VOL_CORTE', '#ef4444', true);
        this.ensureLayer('TOPO_VOL_RELLENO', '#22c55e', true);
        for (let i = 0; i < surface.triangles.length; i++) {
          const state = volumeResult.triangleStates[i];
          if (!state) continue;
          const tri = surface.triangles[i];
          const va = surface.vertices[tri.a];
          const vb = surface.vertices[tri.b];
          const vc = surface.vertices[tri.c];
          const p = new AcDbPolyline();
          p.addVertexAt(0, new AcGePoint2d(va.e, va.n));
          p.addVertexAt(1, new AcGePoint2d(vb.e, vb.n));
          p.addVertexAt(2, new AcGePoint2d(vc.e, vc.n));
          p.closed = true;
          p.layer = state === 'cut' ? 'TOPO_VOL_CORTE' : 'TOPO_VOL_RELLENO';
          batch.push(p);
        }
      }
    }

    // 0e. Phase 4: Horizontal Alignment & Stationing (TOPO_EJE / TOPO_EJE_EST)
    if (alignment && civil?.showAlignment && alignment.vertices.length >= 2) {
      this.ensureLayer('TOPO_EJE', '#ef4444', true);
      const ejePoly = new AcDbPolyline();
      alignment.vertices.forEach((v, idx) => {
        ejePoly.addVertexAt(idx, new AcGePoint2d(v.e, v.n));
      });
      ejePoly.closed = false;
      ejePoly.layer = 'TOPO_EJE';
      batch.push(ejePoly);

      if (civil.showStations) {
        this.ensureLayer('TOPO_EJE_EST', '#fca5a5', true);
        const tickHalf = baseScale * 1.1;
        const estTh = baseScale * 0.68;
        for (const tk of alignment.ticks) {
          const h = tk.isMajor || tk.isPi ? tickHalf * 1.35 : tickHalf;
          const tickLine = new AcDbLine(
            new AcGePoint3d(tk.e - tk.nx * h, tk.n - tk.ny * h, 0),
            new AcGePoint3d(tk.e + tk.nx * h, tk.n + tk.ny * h, 0)
          );
          tickLine.layer = 'TOPO_EJE_EST';
          batch.push(tickLine);

          const lx = tk.e + tk.nx * (h + estTh * 1.6);
          const ly = tk.n + tk.ny * (h + estTh * 1.6);
          batch.push(
            createAlignedText({
              text: tk.label,
              x: lx,
              y: ly,
              height: tk.isMajor || tk.isPi ? estTh * 1.08 : estTh * 0.92,
              layer: 'TOPO_EJE_EST',
              rotationRad: tk.rotationRad,
              hMode: AcDbTextHorizontalMode.CENTER,
              vMode: AcDbTextVerticalMode.MIDDLE
            })
          );
        }
      }
    }

    // 0f. Phase 4: Vector Longitudinal Profile in Model Space (TOPO_PERFIL)
    if (alignment && profile && civil?.showProfileInCad && profile.samples.length >= 2) {
      this.ensureLayer('TOPO_PERFIL', '#38bdf8', true);
      this.ensureLayer('TOPO_PERFIL_TN', '#22c55e', true);
      this.ensureLayer('TOPO_PERFIL_RAS', '#f472b6', true);

      const anchorE = Number.isFinite(minX) ? minX : alignment.bounds.minE;
      const anchorN = (Number.isFinite(minY) ? minY : alignment.bounds.minN) - Math.max(span * 0.45, 35);
      const profEntities = buildCadLongitudinalProfileEntities({
        alignment,
        profile,
        anchorE,
        anchorN,
        exaggeration: civil.profileExaggeration || 5,
        textHeight: baseScale * 0.64
      });
      batch.push(...profEntities);
    }

    // 1. COGO Points
    for (const a of assignments) {
      const pt = a.point;
      const grp = a.ownerGroup;
      const layer = grp.layerName;
      const r = baseScale * 0.45 * (grp.markerScale || 1);
      const d = r * 1.45;
      const th = baseScale * 0.72 * (grp.markerScale || 1);

      const circle = new AcDbCircle(new AcGePoint3d(pt.e, pt.n, 0), r);
      circle.layer = layer;
      batch.push(circle);

      const cross1 = new AcDbLine(
        new AcGePoint3d(pt.e - d, pt.n - d, 0),
        new AcGePoint3d(pt.e + d, pt.n + d, 0)
      );
      cross1.layer = layer;
      batch.push(cross1);

      const cross2 = new AcDbLine(
        new AcGePoint3d(pt.e - d, pt.n + d, 0),
        new AcGePoint3d(pt.e + d, pt.n - d, 0)
      );
      cross2.layer = layer;
      batch.push(cross2);

      if (grp.showLabels) {
        const lx = pt.e + r * 2.0;
        let ly = pt.n + th * 0.55;

        if (display.showPointNumber) {
          const tNum = new AcDbText();
          tNum.textString = `#${pt.idLabel}`;
          tNum.position = new AcGePoint3d(lx, ly, 0);
          tNum.height = th;
          tNum.layer = layer;
          batch.push(tNum);
          ly -= th * 1.3;
        }

        if (display.showElevation && Number.isFinite(pt.z)) {
          const tZ = new AcDbText();
          tZ.textString = `Z ${pt.z.toFixed(2)}`;
          tZ.position = new AcGePoint3d(lx, ly, 0);
          tZ.height = th * 0.82;
          tZ.layer = layer;
          batch.push(tZ);
          ly -= th * 1.2;
        }

        if (display.showDescription && pt.desc) {
          const tDesc = new AcDbText();
          tDesc.textString = pt.desc;
          tDesc.position = new AcGePoint3d(lx, ly, 0);
          tDesc.height = th * 0.82;
          tDesc.layer = layer;
          batch.push(tDesc);
        }
      }
    }

    // 2. Active Boundary Polyline (TOPO_LINDERO)
    if (hasBoundary) {
      const poly = new AcDbPolyline();
      boundary!.points.forEach((bp, idx) => {
        poly.addVertexAt(idx, new AcGePoint2d(bp.e, bp.n));
      });
      poly.closed = boundary!.closed;
      poly.layer = 'TOPO_LINDERO';
      batch.push(poly);
    }

    // 3. Phase 2 ANATI Cadastral Overlays (RUMBOS, AREA, LOTES, CUADRO)
    const activeMetrics = parcelMetrics && parcelMetrics.legs.length > 0 ? parcelMetrics : null;

    if (cadastral && activeMetrics) {
      // 3a. RUMBOS Y DISTANCIAS (TOPO_RUMBOS_DIST)
      if (cadastral.showBearings) {
        this.ensureLayer('TOPO_RUMBOS_DIST', '#38bdf8', true);
        const legTh = baseScale * 0.78;
        const offsetOut = legTh * 1.45;
        const offsetIn = legTh * 1.15;

        for (const leg of activeMetrics.legs) {
          if (leg.dist < 0.05) continue;
          // Bearing outside the polygon edge, distance inside (or slightly below)
          const bx = leg.midE + leg.outNx * offsetOut;
          const by = leg.midN + leg.outNy * offsetOut;
          batch.push(
            createAlignedText({
              text: leg.bearingText,
              x: bx,
              y: by,
              height: legTh,
              layer: 'TOPO_RUMBOS_DIST',
              rotationRad: leg.textRotationRad,
              hMode: AcDbTextHorizontalMode.CENTER,
              vMode: AcDbTextVerticalMode.MIDDLE
            })
          );

          const dx = leg.midE - leg.outNx * offsetIn;
          const dy = leg.midN - leg.outNy * offsetIn;
          batch.push(
            createAlignedText({
              text: `${leg.dist.toFixed(2)} m`,
              x: dx,
              y: dy,
              height: legTh * 0.88,
              layer: 'TOPO_RUMBOS_DIST',
              rotationRad: leg.textRotationRad,
              hMode: AcDbTextHorizontalMode.CENTER,
              vMode: AcDbTextVerticalMode.MIDDLE
            })
          );
        }
      }

      // 3b. AREA EN CENTROIDE (TOPO_AREA_CENTRO)
      if (cadastral.showAreaLabel && activeMetrics.closed && activeMetrics.areaM2 > 0) {
        this.ensureLayer('TOPO_AREA_CENTRO', '#fbbf24', true);
        const cx = activeMetrics.centroid.e;
        const cy = activeMetrics.centroid.n;
        const thTitle = baseScale * 1.15;
        const thSub = baseScale * 0.86;
        const hasVisibleLots = Boolean(cadastral.showLots && hasLots);
        // If subdivided lots are visible, lift the main parcel title slightly so it doesn't collide
        const yOffset = hasVisibleLots ? activeMetrics.bounds.maxN - cy + thTitle * 3.5 : 0;

        batch.push(
          createAlignedText({
            text: projectName.toUpperCase(),
            x: cx,
            y: cy + yOffset + thTitle * 1.45,
            height: thTitle,
            layer: 'TOPO_AREA_CENTRO',
            hMode: AcDbTextHorizontalMode.CENTER,
            vMode: AcDbTextVerticalMode.MIDDLE
          })
        );
        batch.push(
          createAlignedText({
            text: `AREA = ${formatNumber(activeMetrics.areaM2, 2)} m2`,
            x: cx,
            y: cy + yOffset,
            height: thSub,
            layer: 'TOPO_AREA_CENTRO',
            hMode: AcDbTextHorizontalMode.CENTER,
            vMode: AcDbTextVerticalMode.MIDDLE
          })
        );
        batch.push(
          createAlignedText({
            text: formatAnatiArea(activeMetrics.areaM2, true),
            x: cx,
            y: cy + yOffset - thSub * 1.55,
            height: thSub * 0.92,
            layer: 'TOPO_AREA_CENTRO',
            hMode: AcDbTextHorizontalMode.CENTER,
            vMode: AcDbTextVerticalMode.MIDDLE
          })
        );
        batch.push(
          createAlignedText({
            text: `PERIM = ${formatNumber(activeMetrics.perimeter, 2)} m`,
            x: cx,
            y: cy + yOffset - thSub * 3.0,
            height: thSub * 0.84,
            layer: 'TOPO_AREA_CENTRO',
            hMode: AcDbTextHorizontalMode.CENTER,
            vMode: AcDbTextVerticalMode.MIDDLE
          })
        );
      }

      // 3c. SUBDIVISIÓN / LOTEO (TOPO_LOTES + TOPO_LOTES_LBL)
      if (cadastral.showLots && cadastral.lotDivision && cadastral.lotDivision.lots.length > 0) {
        this.ensureLayer('TOPO_LOTES', '#f472b6', true);
        this.ensureLayer('TOPO_LOTES_LBL', '#fbcfe8', true);

        const lotDiv = cadastral.lotDivision;
        const lotTh = baseScale * 0.9;

        // Draw each lot closed polyline and centroid label
        for (const lot of lotDiv.lots) {
          const verts = lot.metrics.vertices;
          if (verts.length < 3) continue;
          const lotPoly = new AcDbPolyline();
          verts.forEach((v, idx) => lotPoly.addVertexAt(idx, new AcGePoint2d(v.e, v.n)));
          lotPoly.closed = true;
          lotPoly.layer = 'TOPO_LOTES';
          batch.push(lotPoly);

          const lc = lot.metrics.centroid;
          batch.push(
            createAlignedText({
              text: lot.name,
              x: lc.e,
              y: lc.n + lotTh * 1.1,
              height: lotTh,
              layer: 'TOPO_LOTES_LBL',
              hMode: AcDbTextHorizontalMode.CENTER,
              vMode: AcDbTextVerticalMode.MIDDLE
            })
          );
          batch.push(
            createAlignedText({
              text: `${formatNumber(lot.metrics.areaM2, 2)} m2`,
              x: lc.e,
              y: lc.n - lotTh * 0.2,
              height: lotTh * 0.82,
              layer: 'TOPO_LOTES_LBL',
              hMode: AcDbTextHorizontalMode.CENTER,
              vMode: AcDbTextVerticalMode.MIDDLE
            })
          );
          batch.push(
            createAlignedText({
              text: formatAnatiArea(lot.metrics.areaM2, true),
              x: lc.e,
              y: lc.n - lotTh * 1.4,
              height: lotTh * 0.72,
              layer: 'TOPO_LOTES_LBL',
              hMode: AcDbTextHorizontalMode.CENTER,
              vMode: AcDbTextVerticalMode.MIDDLE
            })
          );

          // Optional bearings on every subdivided lot leg
          if (cadastral.showLotBearings) {
            const subTh = baseScale * 0.6;
            for (const leg of lot.metrics.legs) {
              if (leg.dist < 0.2) continue;
              const bx = leg.midE - leg.outNx * (subTh * 1.3);
              const by = leg.midN - leg.outNy * (subTh * 1.3);
              batch.push(
                createAlignedText({
                  text: `${leg.bearingText} (${leg.dist.toFixed(2)}m)`,
                  x: bx,
                  y: by,
                  height: subTh,
                  layer: 'TOPO_LOTES_LBL',
                  rotationRad: leg.textRotationRad,
                  hMode: AcDbTextHorizontalMode.CENTER,
                  vMode: AcDbTextVerticalMode.MIDDLE
                })
              );
            }
          }
        }

        // Mark cut vertices with small diamond/circle on TOPO_LOTES
        const cutR = baseScale * 0.38;
        for (const cv of lotDiv.cutVertices) {
          const cCirc = new AcDbCircle(new AcGePoint3d(cv.e, cv.n, 0), cutR);
          cCirc.layer = 'TOPO_LOTES';
          batch.push(cCirc);
          batch.push(
            createAlignedText({
              text: cv.id,
              x: cv.e + cutR * 1.8,
              y: cv.n + cutR * 1.2,
              height: baseScale * 0.65,
              layer: 'TOPO_LOTES_LBL'
            })
          );
        }
      }

      // 3d. CUADRO DE DATOS DE CAMPO ANATI (TOPO_CUADRO_DATOS + TOPO_CUADRO_TEXTO)
      if (cadastral.showTable) {
        let tableMetrics = activeMetrics;
        let tableTitle = projectName;
        if (cadastral.tableTarget !== 'main' && cadastral.lotDivision) {
          const foundLot = cadastral.lotDivision.lots.find((l) => l.id === cadastral.tableTarget);
          if (foundLot) {
            tableMetrics = foundLot.metrics;
            tableTitle = `${projectName} · ${foundLot.name}`;
          }
        }

        this.ensureLayer('TOPO_CUADRO_DATOS', '#cbd5e1', true);
        this.ensureLayer('TOPO_CUADRO_TEXTO', '#f8fafc', true);

        const tblTh = baseScale * 0.68;
        const anchorE =
          cadastral.tableAnchor?.e ??
          activeMetrics.bounds.maxE + Math.max(span * 0.16, tblTh * 12);
        const anchorN = cadastral.tableAnchor?.n ?? activeMetrics.bounds.maxN;

        const tableEntities = buildCadAnatiTableEntities({
          metrics: tableMetrics,
          title: tableTitle,
          utmZone,
          anchorE,
          anchorN,
          textHeight: tblTh,
          includeAzimuth: cadastral.showAzimuthInTable
        });
        batch.push(...tableEntities);
      }
    }

    for (const ent of batch) {
      modelSpace.appendEntity(ent);
    }
    view.addEntity(batch);
    this.managedEntities = batch;
    this.managedIds = new Set(batch.map((e) => e.objectId).filter(Boolean));

    // Re-apply visibility for each group layer after adding entities
    for (const grp of groups) {
      doc.layerStore.setLayerOn(grp.layerName, grp.visible);
    }
    if (hasBoundary) {
      doc.layerStore.setLayerOn('TOPO_LINDERO', display.showBoundary);
    }

    if (autoZoom) {
      this.zoomToPoints(points, boundary);
    }
  }

  /**
   * Lists all polylines (AcDbPolyline / AcDb2dPolyline) in modelSpace, prioritizing
   * user-drawn or imported DWG/DXF polylines so ANATI tools can analyze them directly.
   */
  listDrawingPolylines(): CadPolylineInfo[] {
    const ctx = this.getDocAndView();
    if (!ctx) return [];
    const results: CadPolylineInfo[] = [];
    const modelSpace = ctx.db.tables.blockTable.modelSpace;
    const it = modelSpace.newIterator();

    for (const ent of it) {
      const info = extractPolylineInfoFromEntity(ent);
      if (info && info.vertexCount >= 2) {
        results.push(info);
      }
    }
    return results;
  }

  /**
   * Reads the first selected polyline from MLightCAD's active selectionSet (if user clicked
   * a polyline on the canvas), or falls back to the first non-managed polyline in the drawing.
   */
  getSelectedPolyline(): { polyline: CadPolylineInfo | null; fromSelection: boolean } {
    const ctx = this.getDocAndView();
    if (!ctx) return { polyline: null, fromSelection: false };
    const modelSpace = ctx.db.tables.blockTable.modelSpace;

    // 1. Check active selectionSet first
    const selIds = ctx.view.selectionSet?.ids || [];
    for (const id of selIds) {
      const ent = modelSpace.getIdAt(id);
      if (!ent) continue;
      const info = extractPolylineInfoFromEntity(ent);
      if (info && info.vertexCount >= 3) {
        return { polyline: info, fromSelection: true };
      }
    }

    // 2. Fallback: look for the largest non-managed closed polyline in an opened DWG/DXF or user PLINE
    const all = this.listDrawingPolylines().filter(
      (p) => !this.managedIds.has(p.objectId) && p.vertexCount >= 3
    );
    if (all.length > 0) {
      all.sort((a, b) => b.areaM2 - a.areaM2);
      return { polyline: all[0], fromSelection: false };
    }
    return { polyline: null, fromSelection: false };
  }

  /**
   * Lets the user click a point on the MLightCAD canvas (e.g. to place the ANATI Cuadro de Datos).
   */
  async pickPointOnCanvas(message: string): Promise<{ e: number; n: number } | null> {
    const ctx = this.getDocAndView();
    if (!ctx) return null;
    try {
      const opts = new AcEdPromptPointOptions(message);
      const res = await ctx.view.editor.getPoint(opts);
      if (res.status === AcEdPromptStatus.OK && res.value) {
        return { e: res.value.x, n: res.value.y };
      }
      return null;
    } catch (err) {
      console.warn('[cadBridge] pickPointOnCanvas cancelled or failed:', err);
      return null;
    }
  }

  zoomToPoints(points: CogoPoint[], boundary?: BoundaryLink | null): void {
    const ctx = this.getDocAndView();
    if (!ctx) return;
    if (!(ctx.view as unknown as { activeLayoutView?: unknown }).activeLayoutView) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of points) {
      if (p.e < minX) minX = p.e;
      if (p.e > maxX) maxX = p.e;
      if (p.n < minY) minY = p.n;
      if (p.n > maxY) maxY = p.n;
    }
    if (boundary) {
      for (const p of boundary.points) {
        if (p.e < minX) minX = p.e;
        if (p.e > maxX) maxX = p.e;
        if (p.n < minY) minY = p.n;
        if (p.n > maxY) maxY = p.n;
      }
    }
    if (!Number.isFinite(minX)) {
      ctx.view.zoomToFitDrawing();
      return;
    }

    const dx = Math.max(maxX - minX, 15);
    const dy = Math.max(maxY - minY, 15);
    const padX = dx * 0.16;
    const padY = dy * 0.16;
    const box = new AcGeBox2d(
      new AcGePoint2d(minX - padX, minY - padY),
      new AcGePoint2d(maxX + padX, maxY + padY)
    );
    ctx.view.zoomTo(box, 1.08);
  }

  zoomToBox(bounds: { minE: number; minN: number; maxE: number; maxN: number }, padRatio = 0.22): void {
    const ctx = this.getDocAndView();
    if (!ctx) return;
    if (!(ctx.view as unknown as { activeLayoutView?: unknown }).activeLayoutView) return;
    const dx = Math.max(bounds.maxE - bounds.minE, 10);
    const dy = Math.max(bounds.maxN - bounds.minN, 10);
    const box = new AcGeBox2d(
      new AcGePoint2d(bounds.minE - dx * padRatio, bounds.minN - dy * padRatio),
      new AcGePoint2d(bounds.maxE + dx * padRatio, bounds.maxN + dy * padRatio)
    );
    ctx.view.zoomTo(box, 1.08);
  }

  zoomToSinglePoint(pt: CogoPoint, radius = 14): void {
    const ctx = this.getDocAndView();
    if (!ctx) return;
    if (!(ctx.view as unknown as { activeLayoutView?: unknown }).activeLayoutView) return;
    const box = new AcGeBox2d(
      new AcGePoint2d(pt.e - radius, pt.n - radius),
      new AcGePoint2d(pt.e + radius, pt.n + radius)
    );
    ctx.view.zoomTo(box, 1.0);
  }

  zoomExtents(): void {
    const ctx = this.getDocAndView();
    if (!ctx) return;
    if (!(ctx.view as unknown as { activeLayoutView?: unknown }).activeLayoutView) return;
    ctx.view.zoomToFitDrawing();
  }

  async openCadFile(file: File): Promise<boolean> {
    const mgr = AcApDocManager.instance;
    if (!mgr) return false;
    const content = await file.arrayBuffer();
    this.resetTrackedReferencesOnly();
    const ok = await mgr.openDocument(file.name, content, {
      mode: AcEdOpenMode.Write
    });
    if (ok) this.initializedDoc = true;
    return ok;
  }

  async newBlankDrawing(): Promise<boolean> {
    this.resetTrackedReferencesOnly();
    this.initializedDoc = false;
    return await this.ensureDocumentInitialized();
  }

  getCadLayers(): CadLayerRow[] {
    const ctx = this.getDocAndView();
    if (!ctx) return [];
    try {
      return ctx.doc.layerStore.getLayers().map((l) => ({
        name: l.name,
        cssColor: l.cssColor || '#cbd5e1',
        isOn: l.isOn,
        isFrozen: l.isFrozen,
        isLocked: l.isLocked,
        isSurveyLayer: l.name.startsWith('TOPO_')
      }));
    } catch {
      return [];
    }
  }

  toggleCadLayer(layerName: string, isOn: boolean): void {
    const ctx = this.getDocAndView();
    if (!ctx) return;
    try {
      ctx.doc.layerStore.setLayerOn(layerName, isOn);
    } catch (err) {
      console.warn('[cadBridge] toggleCadLayer warning:', err);
    }
  }

  executeCadCommand(cmdName: string): void {
    const mgr = AcApDocManager.instance;
    if (!mgr) return;
    try {
      mgr.sendStringToExecute(cmdName);
    } catch (err) {
      console.warn('[cadBridge] executeCadCommand warning:', err);
    }
  }
}

function extractPolylineInfoFromEntity(ent: AcDbEntity): CadPolylineInfo | null {
  const vertices: CadastralVertex[] = [];
  let closed = false;

  if (ent instanceof AcDbPolyline) {
    const n = ent.numberOfVertices;
    for (let i = 0; i < n; i++) {
      const p = ent.getPoint2dAt(i);
      vertices.push({ id: String(i + 1), e: p.x, n: p.y, z: ent.elevation || 0 });
    }
    closed = ent.closed;
  } else if (ent instanceof AcDb2dPolyline) {
    const pts = (ent as unknown as { vertices?: Array<{ x: number; y: number; z?: number }> })
      .vertices;
    if (Array.isArray(pts)) {
      pts.forEach((p, idx) => {
        vertices.push({ id: String(idx + 1), e: p.x, n: p.y, z: p.z || 0 });
      });
    }
    closed = Boolean((ent as unknown as { closed?: boolean }).closed);
  } else {
    return null;
  }

  if (vertices.length < 2) return null;
  const metrics = analyzePolygon(vertices, closed || vertices.length >= 3, 0);
  return {
    objectId: ent.objectId,
    layer: ent.layer || '0',
    closed: closed || metrics.vertices.length >= 3,
    vertexCount: metrics.vertices.length,
    areaM2: metrics.areaM2,
    perimeter: metrics.perimeter,
    vertices: metrics.vertices
  };
}

/**
 * Generates crisp vector geometry (grid lines + aligned text) for the official ANATI Panama
 * Field Data Table ("CUADRO DE DATOS DE CAMPO") inside Model Space.
 */
function buildCadAnatiTableEntities(params: {
  metrics: PolygonMetrics;
  title: string;
  utmZone: 17 | 18;
  anchorE: number;
  anchorN: number;
  textHeight: number;
  includeAzimuth: boolean;
}): AcDbEntity[] {
  const { metrics, title, utmZone, anchorE, anchorN, textHeight: th, includeAzimuth } = params;
  const ents: AcDbEntity[] = [];
  const gridLayer = 'TOPO_CUADRO_DATOS';
  const txtLayer = 'TOPO_CUADRO_TEXTO';

  const cols = includeAzimuth
    ? [
        { label: 'EST.', w: th * 5.2 },
        { label: 'P.V.', w: th * 5.2 },
        { label: 'RUMBO', w: th * 15.8 },
        { label: 'AZIMUT', w: th * 12.2 },
        { label: 'DIST (m)', w: th * 9.8 },
        { label: 'NORTE (Y)', w: th * 13.0 },
        { label: 'ESTE (X)', w: th * 13.0 }
      ]
    : [
        { label: 'EST.', w: th * 5.4 },
        { label: 'P.V.', w: th * 5.4 },
        { label: 'RUMBO', w: th * 16.2 },
        { label: 'DIST (m)', w: th * 10.2 },
        { label: 'NORTE (Y)', w: th * 13.4 },
        { label: 'ESTE (X)', w: th * 13.4 }
      ];

  const totalW = cols.reduce((s, c) => s + c.w, 0);
  const titleH = th * 3.1;
  const subH = th * 2.0;
  const hdrH = th * 2.4;
  const rowH = th * 2.15;
  const footerH = th * 3.2;

  const x0 = anchorE;
  const x1 = anchorE + totalW;
  const yTop = anchorN;
  const yAfterTitle = yTop - titleH;
  const yAfterSub = yAfterTitle - subH;
  const yAfterHdr = yAfterSub - hdrH;
  const yAfterRows = yAfterHdr - metrics.legs.length * rowH;
  const yBottom = yAfterRows - footerH;

  const addLine = (ax: number, ay: number, bx: number, by: number) => {
    const l = new AcDbLine(new AcGePoint3d(ax, ay, 0), new AcGePoint3d(bx, by, 0));
    l.layer = gridLayer;
    ents.push(l);
  };

  // Outer rectangle
  const outer = new AcDbPolyline();
  outer.addVertexAt(0, new AcGePoint2d(x0, yTop));
  outer.addVertexAt(1, new AcGePoint2d(x1, yTop));
  outer.addVertexAt(2, new AcGePoint2d(x1, yBottom));
  outer.addVertexAt(3, new AcGePoint2d(x0, yBottom));
  outer.closed = true;
  outer.layer = gridLayer;
  ents.push(outer);

  // Horizontal structural dividers
  addLine(x0, yAfterTitle, x1, yAfterTitle);
  addLine(x0, yAfterSub, x1, yAfterSub);
  addLine(x0, yAfterHdr, x1, yAfterHdr);
  addLine(x0, yAfterRows, x1, yAfterRows);

  // Title & Subtitle (auto-fitted to stay strictly inside the table frame)
  const titleStr = `CUADRO DE DATOS - ${title.toUpperCase()}`;
  const titleTextH = Math.min(th * 1.05, (totalW * 0.9) / Math.max(titleStr.length * 0.72, 1));
  ents.push(
    createAlignedText({
      text: titleStr,
      x: (x0 + x1) / 2,
      y: yTop - titleH / 2,
      height: titleTextH,
      layer: txtLayer,
      hMode: AcDbTextHorizontalMode.CENTER,
      vMode: AcDbTextVerticalMode.MIDDLE
    })
  );
  const subStr = `SISTEMA WGS84 UTM ZONA ${utmZone}N  |  UNIDADES: METROS`;
  const subTextH = Math.min(th * 0.78, (totalW * 0.9) / Math.max(subStr.length * 0.72, 1));
  ents.push(
    createAlignedText({
      text: subStr,
      x: (x0 + x1) / 2,
      y: yAfterTitle - subH / 2,
      height: subTextH,
      layer: txtLayer,
      hMode: AcDbTextHorizontalMode.CENTER,
      vMode: AcDbTextVerticalMode.MIDDLE
    })
  );

  // Column headers & vertical dividers
  let colX = x0;
  for (let c = 0; c < cols.length; c++) {
    const col = cols[c];
    if (c > 0) {
      addLine(colX, yAfterSub, colX, yAfterRows);
    }
    ents.push(
      createAlignedText({
        text: col.label,
        x: colX + col.w / 2,
        y: yAfterSub - hdrH / 2,
        height: th * 0.88,
        layer: txtLayer,
        hMode: AcDbTextHorizontalMode.CENTER,
        vMode: AcDbTextVerticalMode.MIDDLE
      })
    );
    colX += col.w;
  }

  // Data rows (1 per leg)
  for (let i = 0; i < metrics.legs.length; i++) {
    const leg = metrics.legs[i];
    const rowTop = yAfterHdr - i * rowH;
    const rowMid = rowTop - rowH / 2;
    if (i > 0) {
      addLine(x0, rowTop, x1, rowTop);
    }

    const cells = includeAzimuth
      ? [
          leg.fromId,
          leg.toId,
          leg.bearingText,
          leg.azimuthText,
          leg.dist.toFixed(2),
          leg.from.n.toFixed(3),
          leg.from.e.toFixed(3)
        ]
      : [
          leg.fromId,
          leg.toId,
          leg.bearingText,
          leg.dist.toFixed(2),
          leg.from.n.toFixed(3),
          leg.from.e.toFixed(3)
        ];

    let cx = x0;
    for (let c = 0; c < cols.length; c++) {
      ents.push(
        createAlignedText({
          text: cells[c],
          x: cx + cols[c].w / 2,
          y: rowMid,
          height: th * 0.82,
          layer: txtLayer,
          hMode: AcDbTextHorizontalMode.CENTER,
          vMode: AcDbTextVerticalMode.MIDDLE
        })
      );
      cx += cols[c].w;
    }
  }

  // Footer summary (auto-fitted inside table width)
  const areaLine = metrics.closed
    ? `AREA: ${formatNumber(metrics.areaM2, 2)} m2 (${formatAnatiArea(metrics.areaM2, true)}) | PERIM: ${formatNumber(metrics.perimeter, 2)} m`
    : `POLIGONAL ABIERTA | LONGITUD TOTAL: ${formatNumber(metrics.perimeter, 2)} m`;
  const footerTextH = Math.min(th * 0.84, (totalW * 0.92) / Math.max(areaLine.length * 0.72, 1));
  ents.push(
    createAlignedText({
      text: areaLine,
      x: (x0 + x1) / 2,
      y: yAfterRows - footerH / 2,
      height: footerTextH,
      layer: txtLayer,
      hMode: AcDbTextHorizontalMode.CENTER,
      vMode: AcDbTextVerticalMode.MIDDLE
    })
  );

  return ents;
}

/**
 * Generates a vector Civil 3D-style Longitudinal Profile grid (axes, vertical exaggeration,
 * TN terrain polyline, Design Grade rasante line, and station labels) in Model Space.
 */
function buildCadLongitudinalProfileEntities(params: {
  alignment: AlignmentModel;
  profile: LongitudinalProfile;
  anchorE: number;
  anchorN: number;
  exaggeration: number;
  textHeight: number;
}): AcDbEntity[] {
  const { alignment, profile, anchorE, anchorN, exaggeration, textHeight: th } = params;
  const ents: AcDbEntity[] = [];
  const exag = Math.max(1, exaggeration);

  const zMinGrid = Math.floor(profile.minZ - 1);
  const zMaxGrid = Math.ceil(profile.maxZ + 1);
  const zSpan = Math.max(2, zMaxGrid - zMinGrid);
  const len = Math.max(10, alignment.totalLength);
  const chartH = zSpan * exag;

  const x0 = anchorE;
  const y0 = anchorN;
  const x1 = x0 + len;
  const y1 = y0 + chartH;

  const addGridLine = (ax: number, ay: number, bx: number, by: number) => {
    const l = new AcDbLine(new AcGePoint3d(ax, ay, 0), new AcGePoint3d(bx, by, 0));
    l.layer = 'TOPO_PERFIL';
    ents.push(l);
  };

  // Frame
  const frame = new AcDbPolyline();
  frame.addVertexAt(0, new AcGePoint2d(x0, y0));
  frame.addVertexAt(1, new AcGePoint2d(x1, y0));
  frame.addVertexAt(2, new AcGePoint2d(x1, y1));
  frame.addVertexAt(3, new AcGePoint2d(x0, y1));
  frame.closed = true;
  frame.layer = 'TOPO_PERFIL';
  ents.push(frame);

  // Title banner
  ents.push(
    createAlignedText({
      text: `PERFIL LONGITUDINAL - ${alignment.name.toUpperCase()} (V:H = ${exag}:1 | RASANTE ${profile.designGradePct.toFixed(2)}%)`,
      x: (x0 + x1) / 2,
      y: y1 + th * 2.2,
      height: th * 1.15,
      layer: 'TOPO_PERFIL',
      hMode: AcDbTextHorizontalMode.CENTER,
      vMode: AcDbTextVerticalMode.MIDDLE
    })
  );

  // Horizontal elevation gridlines
  const zStep = zSpan <= 6 ? 1 : zSpan <= 16 ? 2 : 5;
  for (let z = zMinGrid; z <= zMaxGrid; z += zStep) {
    const y = y0 + (z - zMinGrid) * exag;
    addGridLine(x0, y, x1, y);
    ents.push(
      createAlignedText({
        text: `${z.toFixed(1)}`,
        x: x0 - th * 1.2,
        y,
        height: th * 0.82,
        layer: 'TOPO_PERFIL',
        hMode: AcDbTextHorizontalMode.RIGHT,
        vMode: AcDbTextVerticalMode.MIDDLE
      })
    );
  }

  // Vertical station gridlines + labels
  for (const tk of alignment.ticks) {
    const x = x0 + (tk.station - alignment.startStation);
    addGridLine(x, y0, x, y1);
    ents.push(
      createAlignedText({
        text: tk.label,
        x,
        y: y0 - th * 1.8,
        height: th * 0.78,
        layer: 'TOPO_PERFIL',
        hMode: AcDbTextHorizontalMode.CENTER,
        vMode: AcDbTextVerticalMode.MIDDLE
      })
    );
  }

  // Terrain Natural (TN) polyline
  const tnPoly = new AcDbPolyline();
  let tnIdx = 0;
  for (const s of profile.samples) {
    if (s.terrainZ === null) continue;
    const x = x0 + (s.station - alignment.startStation);
    const y = y0 + (s.terrainZ - zMinGrid) * exag;
    tnPoly.addVertexAt(tnIdx++, new AcGePoint2d(x, y));
  }
  if (tnIdx >= 2) {
    tnPoly.closed = false;
    tnPoly.layer = 'TOPO_PERFIL_TN';
    ents.push(tnPoly);
  }

  // Design Grade (Rasante) line
  const rasLine = new AcDbLine(
    new AcGePoint3d(x0, y0 + (profile.startDesignZ - zMinGrid) * exag, 0),
    new AcGePoint3d(x1, y0 + (profile.endDesignZ - zMinGrid) * exag, 0)
  );
  rasLine.layer = 'TOPO_PERFIL_RAS';
  ents.push(rasLine);

  return ents;
}

export const surveyCad = new SurveyCadSyncController();
