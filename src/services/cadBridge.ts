import {
  AcApContext,
  AcApDocManager,
  AcEdCommand,
  AcEdOpenMode,
  LIBREDWG_PARSER_WORKER_FILE
} from '@mlightcad/cad-simple-viewer';
import {
  AcCmColor,
  AcDbCircle,
  AcDbDatabaseConverterManager,
  AcDbEntity,
  AcDbFileType,
  AcDbLine,
  AcDbPolyline,
  AcDbText,
  AcGeBox2d,
  AcGePoint2d,
  AcGePoint3d
} from '@mlightcad/data-model';
import { AcDbLibreDwgConverter } from '@mlightcad/libredwg-converter';
import type {
  BoundaryLink,
  CadLayerRow,
  CogoPoint,
  PointGroup,
  SurveyDisplayOptions
} from '@/types/survey';
import { evaluatePointAssignments } from '@/services/pointGroupEngine';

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
      ['TOPODEMO', 'TOPODEMO', ['TD'], handlers.onLoadDemo]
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

/**
 * Manages our COGO point and boundary entities inside the active MLightCAD document,
 * keeping track of created handles so updates/toggles are fast and leak-free.
 */
class SurveyCadSyncController {
  private managedEntities: AcDbEntity[] = [];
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
    const hasLayoutView = Boolean((ctx.view as unknown as { activeLayoutView?: unknown }).activeLayoutView);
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
  }

  resetTrackedReferencesOnly(): void {
    this.managedEntities = [];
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
   * Re-renders all COGO points and optional boundary polyline into the active MLightCAD modelSpace.
   */
  syncSurveyEntities(params: {
    points: CogoPoint[];
    groups: PointGroup[];
    boundary: BoundaryLink | null;
    display: SurveyDisplayOptions;
    autoZoom?: boolean;
  }): void {
    const ctx = this.getDocAndView();
    if (!ctx) return;

    const { doc, view, db } = ctx;
    const { points, groups, boundary, display, autoZoom = false } = params;

    this.clearManagedEntities();

    if (points.length === 0 && (!boundary || boundary.points.length < 2)) {
      return;
    }

    // Ensure every Point Group has its layer created with exact color & visibility
    for (const grp of groups) {
      this.ensureLayer(grp.layerName, grp.color, grp.visible);
    }
    if (boundary && boundary.points.length >= 2) {
      this.ensureLayer('TOPO_LINDERO', boundary.color || '#f59e0b', display.showBoundary);
    }

    // Compute coordinate spread to size markers & labels ergonomically (works for UTM or local!)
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

    for (const a of assignments) {
      const pt = a.point;
      const grp = a.ownerGroup;
      const layer = grp.layerName;
      const r = baseScale * 0.45 * (grp.markerScale || 1);
      const d = r * 1.45;
      const th = baseScale * 0.72 * (grp.markerScale || 1);

      // Center circle marker
      const circle = new AcDbCircle(new AcGePoint3d(pt.e, pt.n, 0), r);
      circle.layer = layer;
      batch.push(circle);

      // Diagonal X cross (classic Civil 3D COGO point marker)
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

      // Text labels (#, Z, DESC)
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

    // Optional boundary polyline (from calculos.ricardosanjur.com or Demo MOJ perimeter)
    if (boundary && boundary.points.length >= 2) {
      const poly = new AcDbPolyline();
      boundary.points.forEach((bp, idx) => {
        poly.addVertexAt(idx, new AcGePoint2d(bp.e, bp.n));
      });
      poly.closed = boundary.closed;
      poly.layer = 'TOPO_LINDERO';
      batch.push(poly);
    }

    for (const ent of batch) {
      modelSpace.appendEntity(ent);
    }
    view.addEntity(batch);
    this.managedEntities = batch;

    // Re-apply visibility for each group layer after adding entities
    for (const grp of groups) {
      doc.layerStore.setLayerOn(grp.layerName, grp.visible);
    }
    if (boundary && boundary.points.length >= 2) {
      doc.layerStore.setLayerOn('TOPO_LINDERO', display.showBoundary);
    }

    if (autoZoom) {
      this.zoomToPoints(points, boundary);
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

export const surveyCad = new SurveyCadSyncController();
