import type {
  CadastralLeg,
  CadastralVertex,
  LotDivisionMode,
  LotParcel,
  LotSubdivisionResult,
  PolygonMetrics
} from '@/types/survey';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EPS = 1e-9;

export const LOT_COLOR_PALETTE = [
  '#f472b6', // pink
  '#38bdf8', // sky
  '#34d399', // emerald
  '#fbbf24', // amber
  '#a78bfa', // violet
  '#fb923c', // orange
  '#2dd4bf', // teal
  '#f87171', // coral
  '#60a5fa', // blue
  '#a3e635'  // lime
];

/** Normalizes any angle in degrees to [0, 360) */
export function normAzimuth(deg: number): number {
  let a = deg % 360;
  if (a < 0) a += 360;
  if (Math.abs(a - 360) < 1e-10 || Math.abs(a) < 1e-10) a = 0;
  return a;
}

/** Converts decimal degrees to { d, m, s } with safe rollover (never outputs 60" or 60') */
export function degToDms(deg: number, secDecimals: 0 | 1 = 0): { d: number; m: number; s: number } {
  const abs = Math.abs(deg);
  const factor = Math.pow(10, secDecimals);
  const totalSec = Math.round(abs * 3600 * factor) / factor;
  let d = Math.floor(totalSec / 3600);
  const rem = totalSec - d * 3600;
  let m = Math.floor(rem / 60);
  let s = Math.round((rem - m * 60) * factor) / factor;
  if (s >= 60) {
    s = 0;
    m += 1;
  }
  if (m >= 60) {
    m = 0;
    d += 1;
  }
  return { d, m, s };
}

export function formatDms(deg: number, secDecimals: 0 | 1 = 0): string {
  const { d, m, s } = degToDms(deg, secDecimals);
  const mm = String(m).padStart(2, '0');
  const ss =
    secDecimals > 0
      ? s.toFixed(secDecimals).padStart(3 + secDecimals, '0')
      : String(Math.round(s)).padStart(2, '0');
  return `${d}°${mm}'${ss}"`;
}

/** Converts topographic azimuth (0° = North, clockwise) to ANATI Panama quadrant bearing */
export function azimuthToBearing(
  azimuthDeg: number,
  secDecimals: 0 | 1 = 0
): { quadrant: 'NE' | 'SE' | 'SW' | 'NW'; angle: number; text: string } {
  const az = normAzimuth(azimuthDeg);
  let ns: 'N' | 'S' = 'N';
  let ew: 'E' | 'W' = 'E';
  let angle = az;

  if (az >= 0 && az <= 90) {
    ns = 'N';
    ew = 'E';
    angle = az;
  } else if (az > 90 && az <= 180) {
    ns = 'S';
    ew = 'E';
    angle = 180 - az;
  } else if (az > 180 && az <= 270) {
    ns = 'S';
    ew = 'W';
    angle = az - 180;
  } else {
    ns = 'N';
    ew = 'W';
    angle = 360 - az;
  }

  const quadrant = `${ns}${ew}` as 'NE' | 'SE' | 'SW' | 'NW';
  const text = `${ns} ${formatDms(angle, secDecimals)} ${ew}`;
  return { quadrant, angle, text };
}

/** Official ANATI Panama area format: "0 HAS + 4,947.25 m²" (or ASCII-safe "0 HAS + 4947.25 m2") */
export function formatAnatiArea(areaM2: number, asciiSafe = false): string {
  const a = Math.max(0, Number(areaM2) || 0);
  const has = Math.floor(a / 10000);
  const rem = a - has * 10000;
  const remStr = rem.toFixed(2).padStart(7, '0');
  return asciiSafe ? `${has} HAS + ${remStr} m2` : `${has} HAS + ${remStr} m²`;
}

/** Formats numbers with thousands separator for UI display */
export function formatNumber(val: number, dec = 2): string {
  if (!Number.isFinite(val)) return '0.00';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec
  });
}

/** Signed 2*Area via Gauss/Shoelace shifted to first vertex for sub-mm UTM stability */
function signedTwiceArea(vertices: Array<{ e: number; n: number }>): number {
  if (vertices.length < 3) return 0;
  const e0 = vertices[0].e;
  const n0 = vertices[0].n;
  let sum2A = 0;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    sum2A += (a.e - e0) * (b.n - n0) - (b.e - e0) * (a.n - n0);
  }
  return sum2A;
}

/** Computes full ANATI cadastral metrics for a polygon or open traverse */
export function analyzePolygon(
  rawVertices: CadastralVertex[],
  closed = true,
  secDecimals: 0 | 1 = 0
): PolygonMetrics {
  // Remove consecutive duplicate vertices within 1 mm
  const vertices: CadastralVertex[] = [];
  for (let i = 0; i < rawVertices.length; i++) {
    const v = rawVertices[i];
    const prev = vertices[vertices.length - 1];
    if (!prev || Math.hypot(v.e - prev.e, v.n - prev.n) > 1e-3) {
      vertices.push({
        id: v.id || String(i + 1),
        e: Number(v.e) || 0,
        n: Number(v.n) || 0,
        z: v.z ?? 0,
        desc: v.desc || ''
      });
    }
  }
  // If closed and last vertex equals first vertex, drop the duplicate closing vertex
  if (
    closed &&
    vertices.length > 2 &&
    Math.hypot(
      vertices[0].e - vertices[vertices.length - 1].e,
      vertices[0].n - vertices[vertices.length - 1].n
    ) <= 1e-3
  ) {
    vertices.pop();
  }

  let minE = Infinity;
  let minN = Infinity;
  let maxE = -Infinity;
  let maxN = -Infinity;
  for (const v of vertices) {
    if (v.e < minE) minE = v.e;
    if (v.e > maxE) maxE = v.e;
    if (v.n < minN) minN = v.n;
    if (v.n > maxN) maxN = v.n;
  }
  if (!Number.isFinite(minE)) {
    minE = 0;
    minN = 0;
    maxE = 0;
    maxN = 0;
  }

  if (vertices.length < 2) {
    const c = vertices[0] ? { e: vertices[0].e, n: vertices[0].n } : { e: 0, n: 0 };
    return {
      vertices,
      closed,
      legs: [],
      areaM2: 0,
      areaHa: 0,
      areaAcres: 0,
      anatiAreaText: formatAnatiArea(0),
      perimeter: 0,
      centroid: c,
      orientationSign: 1,
      bounds: { minE, minN, maxE, maxN }
    };
  }

  // Area & centroid with origin shift
  let areaM2 = 0;
  let orientationSign: 1 | -1 = 1;
  let centroid = {
    e: vertices.reduce((s, p) => s + p.e, 0) / vertices.length,
    n: vertices.reduce((s, p) => s + p.n, 0) / vertices.length
  };

  if (closed && vertices.length >= 3) {
    const e0 = vertices[0].e;
    const n0 = vertices[0].n;
    let sum2A = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < vertices.length; i++) {
      const a = vertices[i];
      const b = vertices[(i + 1) % vertices.length];
      const x1 = a.e - e0;
      const y1 = a.n - n0;
      const x2 = b.e - e0;
      const y2 = b.n - n0;
      const cross = x1 * y2 - x2 * y1;
      sum2A += cross;
      cx += (x1 + x2) * cross;
      cy += (y1 + y2) * cross;
    }
    areaM2 = Math.abs(sum2A) / 2;
    orientationSign = sum2A >= 0 ? 1 : -1;
    if (Math.abs(sum2A) > 1e-6) {
      centroid = {
        e: e0 + cx / (3 * sum2A),
        n: n0 + cy / (3 * sum2A)
      };
    }
  }

  // Legs with outward normals and upright CAD text rotation
  const legs: CadastralLeg[] = [];
  let perimeter = 0;
  const legCount = closed && vertices.length >= 3 ? vertices.length : vertices.length - 1;

  for (let i = 0; i < legCount; i++) {
    const from = vertices[i];
    const to = vertices[(i + 1) % vertices.length];
    const dE = to.e - from.e;
    const dN = to.n - from.n;
    const dist = Math.hypot(dE, dN);
    perimeter += dist;

    // Topographic azimuth: 0° = North (+N), clockwise towards East (+E)
    const azimuthDeg = dist > EPS ? normAzimuth(Math.atan2(dE, dN) * RAD2DEG) : 0;
    const bearing = azimuthToBearing(azimuthDeg, secDecimals);
    const azimuthText = formatDms(azimuthDeg, secDecimals);

    // Outward unit normal vector
    const invLen = dist > EPS ? 1 / dist : 1;
    const outNx = orientationSign >= 0 ? dN * invLen : -dN * invLen;
    const outNy = orientationSign >= 0 ? -dE * invLen : dE * invLen;

    // CAD angle (0 rad = +X East, CCW) kept upright in (-PI/2, PI/2]
    let rotRad = Math.atan2(dN, dE);
    if (rotRad > Math.PI / 2) rotRad -= Math.PI;
    if (rotRad <= -Math.PI / 2) rotRad += Math.PI;
    let rotDeg = rotRad * RAD2DEG;
    if (rotDeg < 0) rotDeg += 360;

    legs.push({
      index: i + 1,
      fromId: from.id,
      toId: to.id,
      from,
      to,
      dE,
      dN,
      dist,
      azimuthDeg,
      azimuthText,
      bearingText: bearing.text,
      quadrant: bearing.quadrant,
      midE: (from.e + to.e) / 2,
      midN: (from.n + to.n) / 2,
      outNx,
      outNy,
      textRotationRad: rotRad,
      textRotationDeg: rotDeg
    });
  }

  return {
    vertices,
    closed,
    legs,
    areaM2,
    areaHa: areaM2 / 10000,
    areaAcres: areaM2 / 4046.8564224,
    anatiAreaText: formatAnatiArea(areaM2),
    perimeter,
    centroid,
    orientationSign,
    bounds: { minE, minN, maxE, maxN }
  };
}

/**
 * Sutherland-Hodgman half-plane clip along perpendicular axis (vx, vy).
 * Keeps vertices where proj(p) <= sCut (if keepLessOrEqual) or >= sCut.
 */
function clipPolygonHalfPlane(
  poly: CadastralVertex[],
  sCut: number,
  keepLessOrEqual: boolean,
  originE: number,
  originN: number,
  vx: number,
  vy: number
): CadastralVertex[] {
  if (poly.length < 3) return [];
  const proj = (p: CadastralVertex) => (p.e - originE) * vx + (p.n - originN) * vy;
  const inside = (s: number) => (keepLessOrEqual ? s <= sCut + 1e-9 : s >= sCut - 1e-9);

  const out: CadastralVertex[] = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const next = poly[(i + 1) % poly.length];
    const sCur = proj(cur);
    const sNext = proj(next);
    const inCur = inside(sCur);
    const inNext = inside(sNext);

    const makeCutVertex = (): CadastralVertex => {
      const denom = sNext - sCur;
      const t = Math.abs(denom) > 1e-12 ? (sCut - sCur) / denom : 0;
      return {
        id: '',
        e: cur.e + t * (next.e - cur.e),
        n: cur.n + t * (next.n - cur.n),
        z: (cur.z ?? 0) + t * ((next.z ?? 0) - (cur.z ?? 0)),
        desc: 'CORTE'
      };
    };

    if (inCur && inNext) {
      out.push(next);
    } else if (inCur && !inNext) {
      out.push(makeCutVertex());
    } else if (!inCur && inNext) {
      out.push(makeCutVertex());
      out.push(next);
    }
  }

  // Deduplicate vertices within 1 mm
  const clean: CadastralVertex[] = [];
  for (const p of out) {
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(p.e - prev.e, p.n - prev.n) > 1e-3) {
      clean.push(p);
    }
  }
  if (
    clean.length > 1 &&
    Math.hypot(clean[0].e - clean[clean.length - 1].e, clean[0].n - clean[clean.length - 1].n) <=
      1e-3
  ) {
    clean.pop();
  }
  return clean;
}

/** Finds all intersection points between the polygon boundary and the cut line proj(p) = sCut */
function findCutSegment(
  poly: CadastralVertex[],
  sCut: number,
  originE: number,
  originN: number,
  ux: number,
  uy: number,
  vx: number,
  vy: number
): { from: { e: number; n: number }; to: { e: number; n: number } } | null {
  const projV = (p: { e: number; n: number }) => (p.e - originE) * vx + (p.n - originN) * vy;
  const projU = (p: { e: number; n: number }) => (p.e - originE) * ux + (p.n - originN) * uy;

  const hits: Array<{ e: number; n: number; u: number }> = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const sa = projV(a) - sCut;
    const sb = projV(b) - sCut;
    if ((sa <= 0 && sb >= 0) || (sa >= 0 && sb <= 0)) {
      const denom = sb - sa;
      if (Math.abs(denom) > 1e-12) {
        const t = -sa / denom;
        if (t >= -1e-6 && t <= 1 + 1e-6) {
          const ct = Math.max(0, Math.min(1, t));
          const e = a.e + ct * (b.e - a.e);
          const n = a.n + ct * (b.n - a.n);
          if (!hits.some((h) => Math.hypot(h.e - e, h.n - n) < 1e-3)) {
            hits.push({ e, n, u: projU({ e, n }) });
          }
        }
      }
    }
  }
  if (hits.length < 2) return null;
  hits.sort((a, b) => a.u - b.u);
  return {
    from: { e: hits[0].e, n: hits[0].n },
    to: { e: hits[hits.length - 1].e, n: hits[hits.length - 1].n }
  };
}

/**
 * Subdivides a closed parcel polygon either into N equal-area lots OR segregates an exact target
 * area in m² (leaving Segregación + Resto Libre), matching Panamanian ANATI lotification workflows.
 */
export function subdividePolygon(params: {
  vertices: CadastralVertex[];
  mode: LotDivisionMode;
  numLots?: number;
  targetAreaM2?: number;
  cutAzimuthDeg: number;
  namePrefix?: string;
  secDecimals?: 0 | 1;
}): { ok: true; result: LotSubdivisionResult } | { ok: false; error: string } {
  const {
    vertices,
    mode,
    numLots = 2,
    targetAreaM2 = 0,
    cutAzimuthDeg,
    namePrefix = 'LOTE',
    secDecimals = 0
  } = params;

  const base = analyzePolygon(vertices, true, secDecimals);
  if (base.vertices.length < 3 || base.areaM2 < 1e-3) {
    return { ok: false, error: 'Se necesita un polígono cerrado válido de al menos 3 vértices.' };
  }

  const az = normAzimuth(cutAzimuthDeg);
  const rad = az * DEG2RAD;
  // u = direction along the cut line; v = sweep direction perpendicular to cut line
  const ux = Math.sin(rad);
  const uy = Math.cos(rad);
  const vx = Math.cos(rad);
  const vy = -Math.sin(rad);

  const originE = base.vertices[0].e;
  const originN = base.vertices[0].n;

  let sMin = Infinity;
  let sMax = -Infinity;
  for (const p of base.vertices) {
    const s = (p.e - originE) * vx + (p.n - originN) * vy;
    if (s < sMin) sMin = s;
    if (s > sMax) sMax = s;
  }
  if (sMax - sMin < 1e-5) {
    return { ok: false, error: 'No se puede dividir el polígono en esa dirección.' };
  }

  // Determine target cumulative areas for each cut
  const cumulativeTargets: number[] = [];
  if (mode === 'equal-count') {
    const n = Math.floor(numLots);
    if (n < 2 || n > 20) {
      return { ok: false, error: 'La cantidad de lotes debe estar entre 2 y 20.' };
    }
    for (let k = 1; k < n; k++) {
      cumulativeTargets.push((base.areaM2 * k) / n);
    }
  } else {
    if (!Number.isFinite(targetAreaM2) || targetAreaM2 <= 1) {
      return { ok: false, error: 'El área a segregar debe ser mayor a 1 m².' };
    }
    if (targetAreaM2 >= base.areaM2 - 1) {
      return {
        ok: false,
        error: `El área a segregar (${targetAreaM2.toFixed(2)} m²) debe ser menor al área total (${base.areaM2.toFixed(2)} m²).`
      };
    }
    cumulativeTargets.push(targetAreaM2);
  }

  // Binary search each cut line sCut to sub-millimeter precision
  const sCuts: number[] = [];
  for (const targetArea of cumulativeTargets) {
    let lo = sMin;
    let hi = sMax;
    for (let iter = 0; iter < 55; iter++) {
      const mid = (lo + hi) / 2;
      const clipped = clipPolygonHalfPlane(base.vertices, mid, true, originE, originN, vx, vy);
      const area = Math.abs(signedTwiceArea(clipped)) / 2;
      if (area < targetArea) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    sCuts.push((lo + hi) / 2);
  }

  // Extract cut segments and unique cut vertices (C1, C2, ...)
  const cutSegments: Array<{ from: { e: number; n: number }; to: { e: number; n: number } }> = [];
  const cutVertices: CadastralVertex[] = [];
  let cutCounter = 1;

  for (const sCut of sCuts) {
    const seg = findCutSegment(base.vertices, sCut, originE, originN, ux, uy, vx, vy);
    if (seg) {
      cutSegments.push(seg);
      for (const endPt of [seg.from, seg.to]) {
        if (!cutVertices.some((v) => Math.hypot(v.e - endPt.e, v.n - endPt.n) < 1e-2)) {
          cutVertices.push({
            id: `C${cutCounter}`,
            e: endPt.e,
            n: endPt.n,
            z: 0,
            desc: `MOJ CORTE C${cutCounter}`
          });
          cutCounter++;
        }
      }
    }
  }

  // Slice original polygon sequentially into lots
  const lots: LotParcel[] = [];
  const boundsS = [sMin - 1, ...sCuts, sMax + 1];

  for (let i = 0; i < boundsS.length - 1; i++) {
    let slice = base.vertices;
    if (i > 0) {
      slice = clipPolygonHalfPlane(slice, boundsS[i], false, originE, originN, vx, vy);
    }
    if (i < boundsS.length - 2) {
      slice = clipPolygonHalfPlane(slice, boundsS[i + 1], true, originE, originN, vx, vy);
    }
    if (slice.length < 3) continue;

    // Assign clean vertex IDs (keep original vertex ID if matching, or C# if cut vertex)
    const labeled: CadastralVertex[] = slice.map((v, vIdx) => {
      if (v.id) return v;
      const matchCut = cutVertices.find((c) => Math.hypot(c.e - v.e, c.n - v.n) < 1e-2);
      if (matchCut) return { ...v, id: matchCut.id };
      return { ...v, id: `V${vIdx + 1}` };
    });

    const metrics = analyzePolygon(labeled, true, secDecimals);
    let lotName: string;
    if (mode === 'segregate-area') {
      lotName = i === 0 ? 'LOTE SEGREGADO' : 'RESTO LIBRE';
    } else {
      const letter = i < 26 ? String.fromCharCode(65 + i) : String(i + 1);
      lotName = `${namePrefix.trim() || 'LOTE'} ${letter}`;
    }

    lots.push({
      id: `lot-${i + 1}`,
      name: lotName,
      color: LOT_COLOR_PALETTE[i % LOT_COLOR_PALETTE.length],
      metrics
    });
  }

  return {
    ok: true,
    result: {
      mode,
      cutAzimuthDeg: az,
      lots,
      cutSegments,
      cutVertices
    }
  };
}

/** Builds a tab-separated / CSV ANATI Field Data Table string ready to paste into Excel */
export function buildAnatiTableCsv(
  metrics: PolygonMetrics,
  projectName: string,
  utmZone: 17 | 18,
  includeAzimuth = false
): string {
  const header = includeAzimuth
    ? ['EST.', 'P.V.', 'RUMBO', 'AZIMUT', 'DISTANCIA (m)', 'NORTE (Y)', 'ESTE (X)']
    : ['EST.', 'P.V.', 'RUMBO', 'DISTANCIA (m)', 'NORTE (Y)', 'ESTE (X)'];

  const rows: string[] = [
    `# CUADRO DE DATOS DE CAMPO ANATI - ${projectName} (WGS84 UTM ZONA ${utmZone}N)`,
    `# AREA: ${metrics.areaM2.toFixed(2)} m2 (${metrics.anatiAreaText}) | PERIMETRO: ${metrics.perimeter.toFixed(2)} m`,
    header.join(',')
  ];

  for (const leg of metrics.legs) {
    const cols = includeAzimuth
      ? [
          leg.fromId,
          leg.toId,
          `"${leg.bearingText}"`,
          `"${leg.azimuthText}"`,
          leg.dist.toFixed(2),
          leg.from.n.toFixed(3),
          leg.from.e.toFixed(3)
        ]
      : [
          leg.fromId,
          leg.toId,
          `"${leg.bearingText}"`,
          leg.dist.toFixed(2),
          leg.from.n.toFixed(3),
          leg.from.e.toFixed(3)
        ];
    rows.push(cols.join(','));
  }

  return rows.join('\r\n');
}
