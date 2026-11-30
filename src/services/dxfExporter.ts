import type {
  AlignmentModel,
  BoundaryLink,
  CadastralState,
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
import { formatAnatiArea, formatNumber } from '@/services/cadastralEngine';

function hexToAci(hex: string): number {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return 7;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);

  const aciTable: Array<[number, number, number, number]> = [
    [1, 255, 0, 0],
    [2, 255, 255, 0],
    [3, 0, 255, 0],
    [4, 0, 255, 255],
    [5, 0, 0, 255],
    [6, 255, 0, 255],
    [7, 255, 255, 255],
    [8, 128, 128, 128],
    [30, 255, 127, 0],
    [40, 255, 191, 0],
    [94, 34, 197, 94],
    [140, 56, 189, 248],
    [200, 168, 85, 247],
    [220, 236, 72, 153]
  ];

  let bestAci = 7;
  let bestDist = Infinity;
  for (const [aci, ar, ag, ab] of aciTable) {
    const d = (r - ar) ** 2 + (g - ag) ** 2 + (b - ab) ** 2;
    if (d < bestDist) {
      bestDist = d;
      bestAci = aci;
    }
  }
  return bestAci;
}

function hexToTrueColor(hex: string): number {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return 0xffffff;
  return parseInt(clean, 16);
}

/** Converts degree symbol to AutoCAD native %%d and strips non-ASCII accents */
function sanitizeDxfText(str: string): string {
  return String(str || '')
    .replace(/°/g, '%%d')
    .replace(/±/g, '%%p')
    .replace(/²/g, '2')
    .replace(/[\r\n]+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '');
}

/**
 * Exports COGO points (grouped into their Civil 3D Point Group layers), boundary polyline,
 * AND Phase 2 ANATI Cadastral layers (TOPO_RUMBOS_DIST, TOPO_AREA_CENTRO, TOPO_CUADRO_DATOS,
 * TOPO_CUADRO_TEXTO, TOPO_LOTES, TOPO_LOTES_LBL) to an AutoCAD AC1015 (R2000) DXF string.
 */
export function buildSurveyDxf(params: {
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
  onlyVisible?: boolean;
}): string {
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
    onlyVisible = true
  } = params;
  const { assignments } = evaluatePointAssignments(points, groups);
  const filtered = onlyVisible ? assignments.filter((a) => a.isVisible) : assignments;

  let handleCounter = 0x100;
  const nextHandle = () => (handleCounter++).toString(16).toUpperCase();

  // Compute extents and appropriate marker/text scale from spread
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const a of filtered) {
    if (a.point.e < minX) minX = a.point.e;
    if (a.point.e > maxX) maxX = a.point.e;
    if (a.point.n < minY) minY = a.point.n;
    if (a.point.n > maxY) maxY = a.point.n;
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
    minX = 0;
    minY = 0;
    maxX = 100;
    maxY = 100;
  }

  const span = Math.max(maxX - minX, maxY - minY, 20);
  const baseScale = Math.max(0.28, Math.min(span * 0.0085, 3.8)) * (display.globalTextScale || 1);

  const activeMetrics = parcelMetrics && parcelMetrics.legs.length > 0 ? parcelMetrics : null;
  const hasLots = Boolean(
    cadastral?.showLots && cadastral.lotDivision && cadastral.lotDivision.lots.length > 0
  );

  // Collect unique layers
  const layerMap = new Map<string, { color: string; isOff: boolean }>();
  layerMap.set('0', { color: '#ffffff', isOff: false });
  for (const g of groups) {
    layerMap.set(g.layerName, { color: g.color, isOff: !g.visible });
    layerMap.set(`${g.layerName}_LBL`, { color: g.color, isOff: !g.visible });
  }
  if (boundary && boundary.points.length >= 2) {
    layerMap.set('TOPO_LINDERO', { color: boundary.color || '#f59e0b', isOff: !display.showBoundary });
  }
  if (cadastral && activeMetrics) {
    if (cadastral.showBearings) {
      layerMap.set('TOPO_RUMBOS_DIST', { color: '#38bdf8', isOff: false });
    }
    if (cadastral.showAreaLabel && activeMetrics.closed) {
      layerMap.set('TOPO_AREA_CENTRO', { color: '#fbbf24', isOff: false });
    }
    if (cadastral.showTable) {
      layerMap.set('TOPO_CUADRO_DATOS', { color: '#cbd5e1', isOff: false });
      layerMap.set('TOPO_CUADRO_TEXTO', { color: '#ffffff', isOff: false });
    }
    if (hasLots) {
      layerMap.set('TOPO_LOTES', { color: '#f472b6', isOff: false });
      layerMap.set('TOPO_LOTES_LBL', { color: '#fbcfe8', isOff: false });
    }
  }
  if (surface && surfaceSettings && surface.triangles.length > 0) {
    if (surfaceSettings.showTin) {
      layerMap.set('TOPO_TIN', { color: '#64748b', isOff: false });
    }
    if (surfaceSettings.showContours && surface.contours.length > 0) {
      layerMap.set('TOPO_CURVAS_MENOR', { color: '#b45309', isOff: false });
      layerMap.set('TOPO_CURVAS_MAYOR', { color: '#fb923c', isOff: false });
      if (surfaceSettings.showContourLabels) {
        layerMap.set('TOPO_CURVAS_LBL', { color: '#fed7aa', isOff: false });
      }
    }
    if (spotElevations.length > 0) {
      layerMap.set('TOPO_COTAS_INTERP', { color: '#2dd4bf', isOff: false });
    }
    if (civil?.showVolumeMap && volumeResult?.mode === 'pad') {
      layerMap.set('TOPO_VOL_CORTE', { color: '#ef4444', isOff: false });
      layerMap.set('TOPO_VOL_RELLENO', { color: '#22c55e', isOff: false });
    }
  }
  if (alignment && civil?.showAlignment && alignment.vertices.length >= 2) {
    layerMap.set('TOPO_EJE', { color: '#ef4444', isOff: false });
    if (civil.showStations) {
      layerMap.set('TOPO_EJE_EST', { color: '#fca5a5', isOff: false });
    }
    if (profile && civil.showProfileInCad) {
      layerMap.set('TOPO_PERFIL', { color: '#38bdf8', isOff: false });
      layerMap.set('TOPO_PERFIL_TN', { color: '#22c55e', isOff: false });
      layerMap.set('TOPO_PERFIL_RAS', { color: '#f472b6', isOff: false });
    }
  }

  const lines: string[] = [];
  const push = (code: number, value: string | number) => {
    lines.push(String(code), String(value));
  };

  // HEADER
  push(0, 'SECTION');
  push(2, 'HEADER');
  push(9, '$ACADVER');
  push(1, 'AC1015');
  push(9, '$INSUNITS');
  push(70, 6); // Meters
  push(9, '$MEASUREMENT');
  push(70, 1); // Metric
  push(9, '$PDMODE');
  push(70, 35); // Circle + Cross point style in AutoCAD
  push(9, '$PDSIZE');
  push(40, (baseScale * 0.9).toFixed(4));
  push(9, '$EXTMIN');
  push(10, (minX - span * 0.08).toFixed(4));
  push(20, (minY - span * 0.08).toFixed(4));
  push(30, 0);
  push(9, '$EXTMAX');
  push(10, (maxX + span * (cadastral?.showTable ? 0.95 : 0.1)).toFixed(4));
  push(20, (maxY + span * 0.08).toFixed(4));
  push(30, 0);
  push(0, 'ENDSEC');

  // TABLES
  push(0, 'SECTION');
  push(2, 'TABLES');

  // LTYPE table
  push(0, 'TABLE');
  push(2, 'LTYPE');
  push(5, nextHandle());
  push(100, 'AcDbSymbolTable');
  push(70, 1);
  push(0, 'LTYPE');
  push(5, nextHandle());
  push(100, 'AcDbSymbolTableRecord');
  push(100, 'AcDbLinetypeTableRecord');
  push(2, 'CONTINUOUS');
  push(70, 0);
  push(3, 'Solid line');
  push(72, 65);
  push(73, 0);
  push(40, 0.0);
  push(0, 'ENDTAB');

  // LAYER table
  push(0, 'TABLE');
  push(2, 'LAYER');
  push(5, nextHandle());
  push(100, 'AcDbSymbolTable');
  push(70, layerMap.size);
  for (const [layerName, info] of layerMap.entries()) {
    const aci = hexToAci(info.color);
    push(0, 'LAYER');
    push(5, nextHandle());
    push(100, 'AcDbSymbolTableRecord');
    push(100, 'AcDbLayerTableRecord');
    push(2, layerName);
    push(70, 0);
    push(62, info.isOff ? -aci : aci);
    push(420, hexToTrueColor(info.color));
    push(6, 'CONTINUOUS');
  }
  push(0, 'ENDTAB');

  // STYLE table
  push(0, 'TABLE');
  push(2, 'STYLE');
  push(5, nextHandle());
  push(100, 'AcDbSymbolTable');
  push(70, 1);
  push(0, 'STYLE');
  push(5, nextHandle());
  push(100, 'AcDbSymbolTableRecord');
  push(100, 'AcDbTextStyleTableRecord');
  push(2, 'STANDARD');
  push(70, 0);
  push(40, 0);
  push(41, 1);
  push(50, 0);
  push(71, 0);
  push(42, 1);
  push(3, 'txt');
  push(4, '');
  push(0, 'ENDTAB');

  push(0, 'ENDSEC');

  // ENTITIES
  push(0, 'SECTION');
  push(2, 'ENTITIES');

  const emitText = (
    layer: string,
    x: number,
    y: number,
    z: number,
    height: number,
    text: string,
    rotationDeg = 0,
    hAlign = 0,
    vAlign = 0
  ) => {
    const clean = sanitizeDxfText(text);
    if (!clean) return;
    push(0, 'TEXT');
    push(5, nextHandle());
    push(100, 'AcDbEntity');
    push(8, layer);
    push(100, 'AcDbText');
    push(10, x.toFixed(4));
    push(20, y.toFixed(4));
    push(30, z.toFixed(4));
    push(40, height.toFixed(4));
    push(1, clean);
    if (Math.abs(rotationDeg) > 1e-4) {
      push(50, rotationDeg.toFixed(3));
    }
    push(7, 'STANDARD');
    if (hAlign !== 0 || vAlign !== 0) {
      push(72, hAlign);
      push(11, x.toFixed(4));
      push(21, y.toFixed(4));
      push(31, z.toFixed(4));
    }
    push(100, 'AcDbText');
    if (vAlign !== 0) {
      push(73, vAlign);
    }
  };

  const emitLine = (
    layer: string,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number
  ) => {
    push(0, 'LINE');
    push(5, nextHandle());
    push(100, 'AcDbEntity');
    push(8, layer);
    push(100, 'AcDbLine');
    push(10, x1.toFixed(4));
    push(20, y1.toFixed(4));
    push(30, z1.toFixed(4));
    push(11, x2.toFixed(4));
    push(21, y2.toFixed(4));
    push(31, z2.toFixed(4));
  };

  const emitCircle = (layer: string, cx: number, cy: number, cz: number, r: number) => {
    push(0, 'CIRCLE');
    push(5, nextHandle());
    push(100, 'AcDbEntity');
    push(8, layer);
    push(100, 'AcDbCircle');
    push(10, cx.toFixed(4));
    push(20, cy.toFixed(4));
    push(30, cz.toFixed(4));
    push(40, r.toFixed(4));
  };

  const emitPolyline = (
    layer: string,
    pts: Array<{ e: number; n: number }>,
    closed: boolean,
    elevation = 0
  ) => {
    if (pts.length < 2) return;
    push(0, 'LWPOLYLINE');
    push(5, nextHandle());
    push(100, 'AcDbEntity');
    push(8, layer);
    push(100, 'AcDbPolyline');
    push(90, pts.length);
    push(70, closed ? 1 : 0);
    if (Math.abs(elevation) > 1e-6) {
      push(38, elevation.toFixed(4));
    }
    for (const p of pts) {
      push(10, p.e.toFixed(4));
      push(20, p.n.toFixed(4));
    }
  };

  const emit3dFace = (
    layer: string,
    a: { e: number; n: number; z: number },
    b: { e: number; n: number; z: number },
    c: { e: number; n: number; z: number }
  ) => {
    push(0, '3DFACE');
    push(5, nextHandle());
    push(100, 'AcDbEntity');
    push(8, layer);
    push(100, 'AcDbFace');
    push(10, a.e.toFixed(4));
    push(20, a.n.toFixed(4));
    push(30, a.z.toFixed(4));
    push(11, b.e.toFixed(4));
    push(21, b.n.toFixed(4));
    push(31, b.z.toFixed(4));
    push(12, c.e.toFixed(4));
    push(22, c.n.toFixed(4));
    push(32, c.z.toFixed(4));
    // Repeat 3rd vertex as 4th vertex for triangular 3DFACE
    push(13, c.e.toFixed(4));
    push(23, c.n.toFixed(4));
    push(33, c.z.toFixed(4));
  };

  // 1. COGO Points
  for (const a of filtered) {
    const pt = a.point;
    const grp = a.ownerGroup;
    const layer = grp.layerName;
    const lblLayer = `${grp.layerName}_LBL`;
    const r = baseScale * 0.45 * (grp.markerScale || 1);
    const th = baseScale * 0.72 * (grp.markerScale || 1);

    push(0, 'POINT');
    push(5, nextHandle());
    push(100, 'AcDbEntity');
    push(8, layer);
    push(100, 'AcDbPoint');
    push(10, pt.e.toFixed(4));
    push(20, pt.n.toFixed(4));
    push(30, pt.z.toFixed(4));

    emitCircle(layer, pt.e, pt.n, pt.z, r);

    const d = r * 1.45;
    emitLine(layer, pt.e - d, pt.n - d, pt.z, pt.e + d, pt.n + d, pt.z);
    emitLine(layer, pt.e - d, pt.n + d, pt.z, pt.e + d, pt.n - d, pt.z);

    if (grp.showLabels) {
      const lx = pt.e + r * 2.1;
      let ly = pt.n + th * 0.65;
      if (display.showPointNumber) {
        emitText(lblLayer, lx, ly, pt.z, th, `#${pt.idLabel}`);
        ly -= th * 1.32;
      }
      if (display.showElevation && Number.isFinite(pt.z)) {
        emitText(lblLayer, lx, ly, pt.z, th * 0.85, `Z=${pt.z.toFixed(2)}`);
        ly -= th * 1.25;
      }
      if (display.showDescription && pt.desc) {
        emitText(lblLayer, lx, ly, pt.z, th * 0.85, pt.desc);
      }
    }
  }

  // 2. Active Boundary LWPOLYLINE
  if (display.showBoundary && boundary && boundary.points.length >= 2) {
    emitPolyline('TOPO_LINDERO', boundary.points, boundary.closed);
  }

  // 3. Phase 2 ANATI Cadastral Entities
  if (cadastral && activeMetrics) {
    // 3a. RUMBOS Y DISTANCIAS
    if (cadastral.showBearings) {
      const legTh = baseScale * 0.78;
      const offsetOut = legTh * 1.45;
      const offsetIn = legTh * 1.15;
      for (const leg of activeMetrics.legs) {
        if (leg.dist < 0.05) continue;
        emitText(
          'TOPO_RUMBOS_DIST',
          leg.midE + leg.outNx * offsetOut,
          leg.midN + leg.outNy * offsetOut,
          0,
          legTh,
          leg.bearingText,
          leg.textRotationDeg,
          1,
          2
        );
        emitText(
          'TOPO_RUMBOS_DIST',
          leg.midE - leg.outNx * offsetIn,
          leg.midN - leg.outNy * offsetIn,
          0,
          legTh * 0.88,
          `${leg.dist.toFixed(2)} m`,
          leg.textRotationDeg,
          1,
          2
        );
      }
    }

    // 3b. AREA EN CENTROIDE
    if (cadastral.showAreaLabel && activeMetrics.closed && activeMetrics.areaM2 > 0) {
      const cx = activeMetrics.centroid.e;
      const cy = activeMetrics.centroid.n;
      const thTitle = baseScale * 1.15;
      const thSub = baseScale * 0.86;
      const yOffset = hasLots ? activeMetrics.bounds.maxN - cy + thTitle * 3.5 : 0;

      emitText('TOPO_AREA_CENTRO', cx, cy + yOffset + thTitle * 1.45, 0, thTitle, projectName.toUpperCase(), 0, 1, 2);
      emitText('TOPO_AREA_CENTRO', cx, cy + yOffset, 0, thSub, `AREA = ${formatNumber(activeMetrics.areaM2, 2)} m2`, 0, 1, 2);
      emitText('TOPO_AREA_CENTRO', cx, cy + yOffset - thSub * 1.55, 0, thSub * 0.92, formatAnatiArea(activeMetrics.areaM2, true), 0, 1, 2);
      emitText('TOPO_AREA_CENTRO', cx, cy + yOffset - thSub * 3.0, 0, thSub * 0.84, `PERIM = ${formatNumber(activeMetrics.perimeter, 2)} m`, 0, 1, 2);
    }

    // 3c. LOTES SUBDIVIDIDOS
    if (hasLots && cadastral.lotDivision) {
      const lotTh = baseScale * 0.9;
      for (const lot of cadastral.lotDivision.lots) {
        if (lot.metrics.vertices.length < 3) continue;
        emitPolyline('TOPO_LOTES', lot.metrics.vertices, true);
        const lc = lot.metrics.centroid;
        emitText('TOPO_LOTES_LBL', lc.e, lc.n + lotTh * 1.1, 0, lotTh, lot.name, 0, 1, 2);
        emitText('TOPO_LOTES_LBL', lc.e, lc.n - lotTh * 0.2, 0, lotTh * 0.82, `${formatNumber(lot.metrics.areaM2, 2)} m2`, 0, 1, 2);
        emitText('TOPO_LOTES_LBL', lc.e, lc.n - lotTh * 1.4, 0, lotTh * 0.72, formatAnatiArea(lot.metrics.areaM2, true), 0, 1, 2);

        if (cadastral.showLotBearings) {
          const subTh = baseScale * 0.6;
          for (const leg of lot.metrics.legs) {
            if (leg.dist < 0.2) continue;
            emitText(
              'TOPO_LOTES_LBL',
              leg.midE - leg.outNx * (subTh * 1.3),
              leg.midN - leg.outNy * (subTh * 1.3),
              0,
              subTh,
              `${leg.bearingText} (${leg.dist.toFixed(2)}m)`,
              leg.textRotationDeg,
              1,
              2
            );
          }
        }
      }

      const cutR = baseScale * 0.38;
      for (const cv of cadastral.lotDivision.cutVertices) {
        emitCircle('TOPO_LOTES', cv.e, cv.n, 0, cutR);
        emitText('TOPO_LOTES_LBL', cv.e + cutR * 1.8, cv.n + cutR * 1.2, 0, baseScale * 0.65, cv.id);
      }
    }

    // 3d. CUADRO DE DATOS DE CAMPO ANATI
    if (cadastral.showTable) {
      let tableMetrics = activeMetrics;
      let tableTitle = projectName;
      if (cadastral.tableTarget !== 'main' && cadastral.lotDivision) {
        const foundLot = cadastral.lotDivision.lots.find((l) => l.id === cadastral.tableTarget);
        if (foundLot) {
          tableMetrics = foundLot.metrics;
          tableTitle = `${projectName} - ${foundLot.name}`;
        }
      }

      const th = baseScale * 0.68;
      const anchorE =
        cadastral.tableAnchor?.e ?? activeMetrics.bounds.maxE + Math.max(span * 0.16, th * 12);
      const anchorN = cadastral.tableAnchor?.n ?? activeMetrics.bounds.maxN;
      const includeAz = cadastral.showAzimuthInTable;

      const cols = includeAz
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
      const yAfterRows = yAfterHdr - tableMetrics.legs.length * rowH;
      const yBottom = yAfterRows - footerH;

      emitPolyline(
        'TOPO_CUADRO_DATOS',
        [
          { e: x0, n: yTop },
          { e: x1, n: yTop },
          { e: x1, n: yBottom },
          { e: x0, n: yBottom }
        ],
        true
      );
      emitLine('TOPO_CUADRO_DATOS', x0, yAfterTitle, 0, x1, yAfterTitle, 0);
      emitLine('TOPO_CUADRO_DATOS', x0, yAfterSub, 0, x1, yAfterSub, 0);
      emitLine('TOPO_CUADRO_DATOS', x0, yAfterHdr, 0, x1, yAfterHdr, 0);
      emitLine('TOPO_CUADRO_DATOS', x0, yAfterRows, 0, x1, yAfterRows, 0);

      const titleStr = `CUADRO DE DATOS - ${tableTitle.toUpperCase()}`;
      const titleTextH = Math.min(th * 1.05, (totalW * 0.9) / Math.max(titleStr.length * 0.72, 1));
      emitText('TOPO_CUADRO_TEXTO', (x0 + x1) / 2, yTop - titleH / 2, 0, titleTextH, titleStr, 0, 1, 2);
      const subStr = `SISTEMA WGS84 UTM ZONA ${utmZone}N  |  UNIDADES: METROS`;
      const subTextH = Math.min(th * 0.78, (totalW * 0.9) / Math.max(subStr.length * 0.72, 1));
      emitText('TOPO_CUADRO_TEXTO', (x0 + x1) / 2, yAfterTitle - subH / 2, 0, subTextH, subStr, 0, 1, 2);

      let colX = x0;
      for (let c = 0; c < cols.length; c++) {
        if (c > 0) emitLine('TOPO_CUADRO_DATOS', colX, yAfterSub, 0, colX, yAfterRows, 0);
        emitText('TOPO_CUADRO_TEXTO', colX + cols[c].w / 2, yAfterSub - hdrH / 2, 0, th * 0.88, cols[c].label, 0, 1, 2);
        colX += cols[c].w;
      }

      for (let i = 0; i < tableMetrics.legs.length; i++) {
        const leg = tableMetrics.legs[i];
        const rowTop = yAfterHdr - i * rowH;
        const rowMid = rowTop - rowH / 2;
        if (i > 0) emitLine('TOPO_CUADRO_DATOS', x0, rowTop, 0, x1, rowTop, 0);

        const cells = includeAz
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
          emitText('TOPO_CUADRO_TEXTO', cx + cols[c].w / 2, rowMid, 0, th * 0.82, cells[c], 0, 1, 2);
          cx += cols[c].w;
        }
      }

      const areaLine = tableMetrics.closed
        ? `AREA: ${formatNumber(tableMetrics.areaM2, 2)} m2 (${formatAnatiArea(tableMetrics.areaM2, true)}) | PERIM: ${formatNumber(tableMetrics.perimeter, 2)} m`
        : `POLIGONAL ABIERTA | LONGITUD TOTAL: ${formatNumber(tableMetrics.perimeter, 2)} m`;
      const footerTextH = Math.min(th * 0.84, (totalW * 0.92) / Math.max(areaLine.length * 0.72, 1));
      emitText('TOPO_CUADRO_TEXTO', (x0 + x1) / 2, yAfterRows - footerH / 2, 0, footerTextH, areaLine, 0, 1, 2);
    }
  }

  // 4. Phase 3: True 3D TIN Surface (3DFACE) & Elevated 3D Contours (LWPOLYLINE code 38)
  if (surface && surfaceSettings && surface.triangles.length > 0) {
    if (surfaceSettings.showTin) {
      for (const tri of surface.triangles) {
        emit3dFace(
          'TOPO_TIN',
          surface.vertices[tri.a],
          surface.vertices[tri.b],
          surface.vertices[tri.c]
        );
      }
    }

    if (surfaceSettings.showContours && surface.contours.length > 0) {
      const hasMajor = surface.contours.some((c) => c.isMajor);
      const lblTh = baseScale * 0.62;
      for (const c of surface.contours) {
        if (c.points.length < 2) continue;
        const layer = c.isMajor ? 'TOPO_CURVAS_MAYOR' : 'TOPO_CURVAS_MENOR';
        emitPolyline(layer, c.points, c.closed, c.elevation);

        if (surfaceSettings.showContourLabels && c.labelAnchor && (c.isMajor || !hasMajor)) {
          const zTxt = Number.isInteger(c.elevation)
            ? c.elevation.toFixed(1)
            : c.elevation.toFixed(2).replace(/0$/, '');
          emitText(
            'TOPO_CURVAS_LBL',
            c.labelAnchor.e,
            c.labelAnchor.n,
            c.elevation,
            c.isMajor ? lblTh * 1.08 : lblTh * 0.9,
            zTxt,
            c.labelAnchor.rotationDeg,
            1,
            2
          );
        }
      }
    }

    if (spotElevations.length > 0) {
      const sr = baseScale * 0.42;
      const sth = baseScale * 0.68;
      for (const sp of spotElevations) {
        emitCircle('TOPO_COTAS_INTERP', sp.e, sp.n, sp.z, sr);
        emitLine('TOPO_COTAS_INTERP', sp.e - sr * 1.6, sp.n, sp.z, sp.e + sr * 1.6, sp.n, sp.z);
        emitLine('TOPO_COTAS_INTERP', sp.e, sp.n - sr * 1.6, sp.z, sp.e, sp.n + sr * 1.6, sp.z);
        emitText(
          'TOPO_COTAS_INTERP',
          sp.e + sr * 2.1,
          sp.n + sth * 0.35,
          sp.z,
          sth,
          `Z=${sp.z.toFixed(2)} (${sp.slopePct.toFixed(1)}%)`
        );
      }
    }

    if (civil?.showVolumeMap && volumeResult?.mode === 'pad' && volumeResult.triangleStates) {
      for (let i = 0; i < surface.triangles.length; i++) {
        const state = volumeResult.triangleStates[i];
        if (!state) continue;
        const tri = surface.triangles[i];
        emitPolyline(
          state === 'cut' ? 'TOPO_VOL_CORTE' : 'TOPO_VOL_RELLENO',
          [surface.vertices[tri.a], surface.vertices[tri.b], surface.vertices[tri.c]],
          true
        );
      }
    }
  }

  // 5. Phase 4: Alignment, Stationing & Longitudinal Profile
  if (alignment && civil?.showAlignment && alignment.vertices.length >= 2) {
    emitPolyline('TOPO_EJE', alignment.vertices, false);

    if (civil.showStations) {
      const tickHalf = baseScale * 1.1;
      const estTh = baseScale * 0.68;
      for (const tk of alignment.ticks) {
        const h = tk.isMajor || tk.isPi ? tickHalf * 1.35 : tickHalf;
        emitLine(
          'TOPO_EJE_EST',
          tk.e - tk.nx * h,
          tk.n - tk.ny * h,
          0,
          tk.e + tk.nx * h,
          tk.n + tk.ny * h,
          0
        );
        emitText(
          'TOPO_EJE_EST',
          tk.e + tk.nx * (h + estTh * 1.6),
          tk.n + tk.ny * (h + estTh * 1.6),
          0,
          tk.isMajor || tk.isPi ? estTh * 1.08 : estTh * 0.92,
          tk.label,
          tk.rotationDeg,
          1,
          2
        );
      }
    }

    if (profile && civil.showProfileInCad && profile.samples.length >= 2) {
      const exag = Math.max(1, civil.profileExaggeration || 5);
      const zMinGrid = Math.floor(profile.minZ - 1);
      const zMaxGrid = Math.ceil(profile.maxZ + 1);
      const zSpan = Math.max(2, zMaxGrid - zMinGrid);
      const len = Math.max(10, alignment.totalLength);
      const chartH = zSpan * exag;
      const x0 = minX;
      const y0 = minY - Math.max(span * 0.45, 35);
      const x1 = x0 + len;
      const y1 = y0 + chartH;
      const pTh = baseScale * 0.64;

      emitPolyline(
        'TOPO_PERFIL',
        [
          { e: x0, n: y0 },
          { e: x1, n: y0 },
          { e: x1, n: y1 },
          { e: x0, n: y1 }
        ],
        true
      );
      emitText(
        'TOPO_PERFIL',
        (x0 + x1) / 2,
        y1 + pTh * 2.2,
        0,
        pTh * 1.15,
        `PERFIL LONGITUDINAL - ${alignment.name.toUpperCase()} (V:H=${exag}:1 | RASANTE ${profile.designGradePct.toFixed(2)}%)`,
        0,
        1,
        2
      );

      const zStep = zSpan <= 6 ? 1 : zSpan <= 16 ? 2 : 5;
      for (let z = zMinGrid; z <= zMaxGrid; z += zStep) {
        const y = y0 + (z - zMinGrid) * exag;
        emitLine('TOPO_PERFIL', x0, y, 0, x1, y, 0);
        emitText('TOPO_PERFIL', x0 - pTh * 1.2, y, 0, pTh * 0.82, z.toFixed(1), 0, 2, 2);
      }
      for (const tk of alignment.ticks) {
        const x = x0 + (tk.station - alignment.startStation);
        emitLine('TOPO_PERFIL', x, y0, 0, x, y1, 0);
        emitText('TOPO_PERFIL', x, y0 - pTh * 1.8, 0, pTh * 0.78, tk.label, 0, 1, 2);
      }

      const tnPts = profile.samples
        .filter((s) => s.terrainZ !== null)
        .map((s) => ({
          e: x0 + (s.station - alignment.startStation),
          n: y0 + ((s.terrainZ as number) - zMinGrid) * exag
        }));
      if (tnPts.length >= 2) emitPolyline('TOPO_PERFIL_TN', tnPts, false);
      emitLine(
        'TOPO_PERFIL_RAS',
        x0,
        y0 + (profile.startDesignZ - zMinGrid) * exag,
        0,
        x1,
        y0 + (profile.endDesignZ - zMinGrid) * exag,
        0
      );
    }
  }

  push(0, 'ENDSEC');
  push(0, 'EOF');

  return lines.join('\r\n') + '\r\n';
}

export function downloadTextFile(filename: string, content: string, mime = 'application/dxf'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
