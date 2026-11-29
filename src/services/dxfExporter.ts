import type {
  BoundaryLink,
  CogoPoint,
  PointGroup,
  SurveyDisplayOptions
} from '@/types/survey';
import { evaluatePointAssignments } from '@/services/pointGroupEngine';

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

function sanitizeDxfText(str: string): string {
  return String(str || '')
    .replace(/[\r\n]+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '');
}

/**
 * Exports COGO points (grouped into their Civil 3D Point Group layers) and optional
 * boundary polyline to an AutoCAD AC1015 (R2000) DXF string.
 */
export function buildSurveyDxf(params: {
  points: CogoPoint[];
  groups: PointGroup[];
  boundary: BoundaryLink | null;
  display: SurveyDisplayOptions;
  onlyVisible?: boolean;
}): string {
  const { points, groups, boundary, display, onlyVisible = true } = params;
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
  const baseScale = Math.max(0.25, Math.min(span * 0.0085, 4.0)) * (display.globalTextScale || 1);

  // Collect unique layers
  const layerMap = new Map<string, { color: string; isOff: boolean }>();
  layerMap.set('0', { color: '#ffffff', isOff: false });
  for (const g of groups) {
    layerMap.set(g.layerName, { color: g.color, isOff: !g.visible });
    layerMap.set(`${g.layerName}_LBL`, { color: g.color, isOff: !g.visible });
  }
  if (boundary && boundary.points.length >= 2) {
    layerMap.set('TOPO_LINDERO', { color: boundary.color || '#f59e0b', isOff: false });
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
  push(10, (minX - span * 0.05).toFixed(4));
  push(20, (minY - span * 0.05).toFixed(4));
  push(30, 0);
  push(9, '$EXTMAX');
  push(10, (maxX + span * 0.05).toFixed(4));
  push(20, (maxY + span * 0.05).toFixed(4));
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

  const emitText = (layer: string, x: number, y: number, z: number, height: number, text: string) => {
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
    push(7, 'STANDARD');
    push(100, 'AcDbText');
  };

  const emitLine = (layer: string, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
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

  for (const a of filtered) {
    const pt = a.point;
    const grp = a.ownerGroup;
    const layer = grp.layerName;
    const lblLayer = `${grp.layerName}_LBL`;
    const r = baseScale * 0.45 * (grp.markerScale || 1);
    const th = baseScale * 0.72 * (grp.markerScale || 1);

    // Real 3D POINT entity (for AutoCAD / Civil 3D NODE snap & TIN import)
    push(0, 'POINT');
    push(5, nextHandle());
    push(100, 'AcDbEntity');
    push(8, layer);
    push(100, 'AcDbPoint');
    push(10, pt.e.toFixed(4));
    push(20, pt.n.toFixed(4));
    push(30, pt.z.toFixed(4));

    // Circle + X marker
    push(0, 'CIRCLE');
    push(5, nextHandle());
    push(100, 'AcDbEntity');
    push(8, layer);
    push(100, 'AcDbCircle');
    push(10, pt.e.toFixed(4));
    push(20, pt.n.toFixed(4));
    push(30, pt.z.toFixed(4));
    push(40, r.toFixed(4));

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

  // Optional Boundary LWPOLYLINE
  if (display.showBoundary && boundary && boundary.points.length >= 2) {
    push(0, 'LWPOLYLINE');
    push(5, nextHandle());
    push(100, 'AcDbEntity');
    push(8, 'TOPO_LINDERO');
    push(100, 'AcDbPolyline');
    push(90, boundary.points.length);
    push(70, boundary.closed ? 1 : 0);
    for (const bp of boundary.points) {
      push(10, bp.e.toFixed(4));
      push(20, bp.n.toFixed(4));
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
