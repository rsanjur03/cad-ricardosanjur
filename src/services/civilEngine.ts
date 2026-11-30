import type {
  AlignmentModel,
  AlignmentStationTick,
  AlignmentVertex,
  CadastralVertex,
  LongitudinalProfile,
  ProfileSamplePoint,
  SurfaceModel,
  VolumeResult
} from '@/types/survey';
import { sampleElevationAt } from '@/services/surfaceEngine';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EPS = 1e-9;

/** Formats station chainage in MOP Panama / Civil 3D standard: e.g. 125.4 -> "0+125.40" */
export function formatStation(meters: number, decimals = 2): string {
  const neg = meters < 0;
  const abs = Math.abs(meters);
  const km = Math.floor(abs / 1000);
  const rem = abs - km * 1000;
  const remInt = Math.floor(rem);
  const remStr =
    decimals > 0
      ? rem.toFixed(decimals).padStart(4 + decimals, '0')
      : String(remInt).padStart(3, '0');
  return `${neg ? '-' : ''}${km}+${remStr}`;
}

/**
 * Builds a horizontal alignment with automatic stationing (0+000, 0+020...) and perpendicular ticks.
 */
export function buildAlignment(params: {
  rawVertices: CadastralVertex[];
  name: string;
  sourceLabel: string;
  startStation?: number;
  stationInterval?: number;
}): { ok: true; alignment: AlignmentModel } | { ok: false; error: string } {
  const {
    rawVertices,
    name,
    sourceLabel,
    startStation = 0,
    stationInterval = 20
  } = params;

  // Deduplicate consecutive points closer than 1 cm
  const clean: CadastralVertex[] = [];
  for (const v of rawVertices) {
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(v.e - prev.e, v.n - prev.n) > 0.01) {
      clean.push(v);
    }
  }
  if (clean.length < 2) {
    return { ok: false, error: 'Se necesitan al menos 2 puntos distintos para generar un alineamiento.' };
  }

  let minE = Infinity;
  let minN = Infinity;
  let maxE = -Infinity;
  let maxN = -Infinity;

  const vertices: AlignmentVertex[] = [];
  let cum = startStation;
  for (let i = 0; i < clean.length; i++) {
    const v = clean[i];
    if (i > 0) {
      cum += Math.hypot(v.e - clean[i - 1].e, v.n - clean[i - 1].n);
    }
    if (v.e < minE) minE = v.e;
    if (v.e > maxE) maxE = v.e;
    if (v.n < minN) minN = v.n;
    if (v.n > maxN) maxN = v.n;
    vertices.push({
      id: v.id || `PI-${i + 1}`,
      e: v.e,
      n: v.n,
      z: v.z,
      station: cum
    });
  }

  const totalLength = cum - startStation;
  if (totalLength < 0.1) {
    return { ok: false, error: 'La longitud del alineamiento es demasiado pequeña.' };
  }

  const interval = Math.max(1, Number(stationInterval) || 20);
  const ticks: AlignmentStationTick[] = [];

  const makeTick = (station: number, isMajor: boolean, isPi: boolean): AlignmentStationTick | null => {
    const pos = pointAtStation(vertices, station);
    if (!pos) return null;
    // Label perpendicular to alignment, kept upright in (-PI/2, PI/2]
    let rotRad = Math.atan2(pos.ny, pos.nx);
    if (rotRad > Math.PI / 2) rotRad -= Math.PI;
    if (rotRad <= -Math.PI / 2) rotRad += Math.PI;
    let rotDeg = rotRad * RAD2DEG;
    if (rotDeg < 0) rotDeg += 360;

    return {
      station,
      label: formatStation(station, isPi ? 2 : 0),
      e: pos.e,
      n: pos.n,
      tx: pos.tx,
      ty: pos.ty,
      nx: pos.nx,
      ny: pos.ny,
      rotationRad: rotRad,
      rotationDeg: rotDeg,
      isMajor,
      isPi
    };
  };

  // Start station
  const tStart = makeTick(startStation, true, true);
  if (tStart) ticks.push(tStart);

  // Regular interval ticks
  const firstReg = Math.ceil((startStation + 1e-4) / interval) * interval;
  const endStation = startStation + totalLength;
  for (let s = firstReg; s < endStation - 1e-3; s += interval) {
    const isMajor = Math.abs(s % (interval * 5)) < 1e-4 || Math.abs(s % 100) < 1e-4;
    const t = makeTick(s, isMajor, false);
    if (t) ticks.push(t);
  }

  // End station
  const tEnd = makeTick(endStation, true, true);
  if (tEnd) ticks.push(tEnd);

  return {
    ok: true,
    alignment: {
      name,
      sourceLabel,
      startStation,
      stationInterval: interval,
      totalLength,
      vertices,
      ticks,
      bounds: { minE, minN, maxE, maxN }
    }
  };
}

/** Evaluates (E, N), unit tangent (tx, ty) and unit right normal (nx, ny) at any station */
export function pointAtStation(
  vertices: AlignmentVertex[],
  station: number
): { e: number; n: number; tx: number; ty: number; nx: number; ny: number } | null {
  if (vertices.length < 2) return null;

  for (let i = 0; i < vertices.length - 1; i++) {
    const a = vertices[i];
    const b = vertices[i + 1];
    if (station <= b.station + 1e-6 || i === vertices.length - 2) {
      const segLen = Math.max(b.station - a.station, EPS);
      const t = Math.max(0, Math.min(1, (station - a.station) / segLen));
      const dE = b.e - a.e;
      const dN = b.n - a.n;
      const len = Math.hypot(dE, dN) || 1;
      const tx = dE / len;
      const ty = dN / len;
      // Right-hand perpendicular vector
      const nx = ty;
      const ny = -tx;
      return {
        e: a.e + t * dE,
        n: a.n + t * dN,
        tx,
        ty,
        nx,
        ny
      };
    }
  }
  return null;
}

/**
 * Samples a TIN Surface along an Alignment to build an engineering Longitudinal Profile
 * (Terreno Natural TN vs Design Grade Rasante).
 */
export function buildLongitudinalProfile(params: {
  alignment: AlignmentModel;
  surface: SurfaceModel | null;
  designStartZ?: number | null;
  designEndZ?: number | null;
  sampleStep?: number;
}): LongitudinalProfile {
  const { alignment, surface, sampleStep = 2.5 } = params;
  const startS = alignment.startStation;
  const endS = startS + alignment.totalLength;

  // Build unique sorted station list (fine samples + regular ticks + PI vertices)
  const rawStations: number[] = [];
  for (let s = startS; s < endS; s += Math.max(0.5, sampleStep)) {
    rawStations.push(s);
  }
  for (const t of alignment.ticks) rawStations.push(t.station);
  for (const v of alignment.vertices) rawStations.push(v.station);
  rawStations.push(endS);

  rawStations.sort((a, b) => a - b);
  const stations: number[] = [];
  for (const s of rawStations) {
    if (stations.length === 0 || s - stations[stations.length - 1] > 0.05) {
      stations.push(s);
    }
  }

  // First pass: sample terrain Z from TIN (or fall back to linear vertex Z if no TIN)
  const terrainSamples = stations.map((s) => {
    const pos = pointAtStation(alignment.vertices, s)!;
    let z: number | null = null;
    let slopePct: number | null = null;

    if (surface) {
      const hit = sampleElevationAt(surface, pos.e, pos.n);
      if (hit) {
        z = hit.z;
        slopePct = hit.slopePct;
      }
    }

    // Fallback: interpolate vertex elevations if vertex Z values exist and point is outside TIN
    if (z === null) {
      for (let i = 0; i < alignment.vertices.length - 1; i++) {
        const a = alignment.vertices[i];
        const b = alignment.vertices[i + 1];
        if (s <= b.station + 1e-5 || i === alignment.vertices.length - 2) {
          if (Number.isFinite(a.z) && Number.isFinite(b.z)) {
            const frac = (s - a.station) / Math.max(b.station - a.station, EPS);
            z = (a.z as number) + Math.max(0, Math.min(1, frac)) * ((b.z as number) - (a.z as number));
          }
          break;
        }
      }
    }

    return { s, pos, z, slopePct };
  });

  const validZs = terrainSamples.map((x) => x.z).filter((z): z is number => z !== null);
  const firstValidZ = validZs.length > 0 ? validZs[0] : 0;
  const lastValidZ = validZs.length > 0 ? validZs[validZs.length - 1] : 0;

  const startDesignZ =
    params.designStartZ !== null && params.designStartZ !== undefined && Number.isFinite(params.designStartZ)
      ? params.designStartZ
      : Number(firstValidZ.toFixed(2));
  const endDesignZ =
    params.designEndZ !== null && params.designEndZ !== undefined && Number.isFinite(params.designEndZ)
      ? params.designEndZ
      : Number(lastValidZ.toFixed(2));

  const designGradePct =
    alignment.totalLength > EPS ? ((endDesignZ - startDesignZ) / alignment.totalLength) * 100 : 0;

  let minZ = Math.min(startDesignZ, endDesignZ);
  let maxZ = Math.max(startDesignZ, endDesignZ);
  let maxCut = 0;
  let maxFill = 0;

  const samples: ProfileSamplePoint[] = terrainSamples.map(({ s, pos, z, slopePct }) => {
    const frac = (s - startS) / Math.max(alignment.totalLength, EPS);
    const designZ = startDesignZ + frac * (endDesignZ - startDesignZ);
    const cutFill = z !== null ? designZ - z : null;
    if (z !== null) {
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    if (cutFill !== null) {
      if (cutFill < 0 && Math.abs(cutFill) > maxCut) maxCut = Math.abs(cutFill);
      if (cutFill > 0 && cutFill > maxFill) maxFill = cutFill;
    }
    return {
      station: s,
      stationLabel: formatStation(s, 2),
      e: pos.e,
      n: pos.n,
      terrainZ: z,
      designZ,
      cutFill,
      slopePct
    };
  });

  return {
    alignmentName: alignment.name,
    samples,
    minZ,
    maxZ,
    startDesignZ,
    endDesignZ,
    designGradePct,
    maxCut,
    maxFill
  };
}

/**
 * Exact analytical prismoidal cut/fill integration for a single triangle whose signed heights
 * h = (designZ - terrainZ) at vertices are h0, h1, h2.
 * Positive h => FILL (relleno), negative h => CUT (corte).
 */
function integrateTriangleCutFill(
  area2d: number,
  h0: number,
  h1: number,
  h2: number
): { cutM3: number; fillM3: number; cutArea: number; fillArea: number; state: 'cut' | 'fill' | 'mixed' } {
  // All fill (>= 0)
  if (h0 >= 0 && h1 >= 0 && h2 >= 0) {
    return {
      cutM3: 0,
      fillM3: area2d * ((h0 + h1 + h2) / 3),
      cutArea: 0,
      fillArea: area2d,
      state: 'fill'
    };
  }
  // All cut (<= 0)
  if (h0 <= 0 && h1 <= 0 && h2 <= 0) {
    return {
      cutM3: area2d * (-(h0 + h1 + h2) / 3),
      fillM3: 0,
      cutArea: area2d,
      fillArea: 0,
      state: 'cut'
    };
  }

  // Mixed triangle: split into 1 apex triangle (on isolated sign side) + 1 quad (on opposite side)
  const vals = [h0, h1, h2];
  const pos = vals.filter((v) => v >= 0);
  const neg = vals.filter((v) => v < 0);

  // Isolate the single vertex with unique sign
  let solo: number;
  let o1: number;
  let o2: number;
  if (pos.length === 1) {
    solo = pos[0];
    o1 = neg[0];
    o2 = neg[1];
  } else {
    solo = neg[0];
    o1 = pos[0];
    o2 = pos[1];
  }

  // Edge fractions where h = 0 from solo to o1 and o2
  const t1 = solo / (solo - o1);
  const t2 = solo / (solo - o2);
  const soloArea = area2d * t1 * t2;
  const quadArea = area2d - soloArea;

  const soloVol = (soloArea * Math.abs(solo)) / 3;
  // Exact total signed volume of full triangle = area2d * (h0 + h1 + h2) / 3
  const netSignedVol = (area2d * (h0 + h1 + h2)) / 3;

  if (solo > 0) {
    // Solo side is FILL; quad side is CUT
    const fillM3 = soloVol;
    const cutM3 = Math.max(0, fillM3 - netSignedVol);
    return { cutM3, fillM3, cutArea: quadArea, fillArea: soloArea, state: 'mixed' };
  } else {
    // Solo side is CUT; quad side is FILL
    const cutM3 = soloVol;
    const fillM3 = Math.max(0, netSignedVol + cutM3);
    return { cutM3, fillM3, cutArea: soloArea, fillArea: quadArea, state: 'mixed' };
  }
}

/**
 * Computes exact Cut/Fill Earthworks Volumes over the TIN Surface against a horizontal or sloped
 * grading pad, PLUS solves the exact Zero-Net Balance Elevation (Cota de Balance) via binary search!
 */
export function computePadVolume(params: {
  surface: SurfaceModel;
  designZ: number;
  slopePct?: number;
  slopeAzimuthDeg?: number;
}): VolumeResult {
  const { surface, designZ, slopePct = 0, slopeAzimuthDeg = 0 } = params;
  const { vertices, triangles, bounds } = surface;
  const refE = (bounds.minE + bounds.maxE) / 2;
  const refN = (bounds.minN + bounds.maxN) / 2;

  const slopeRatio = (Number(slopePct) || 0) / 100;
  const rad = (Number(slopeAzimuthDeg) || 0) * DEG2RAD;
  const sx = Math.sin(rad) * slopeRatio;
  const sy = Math.cos(rad) * slopeRatio;

  const evalAtBaseZ = (baseZ: number, collectStates: boolean) => {
    let cutM3 = 0;
    let fillM3 = 0;
    let cutAreaM2 = 0;
    let fillAreaM2 = 0;
    const states: Array<'cut' | 'fill' | 'mixed'> = [];

    for (const tri of triangles) {
      const va = vertices[tri.a];
      const vb = vertices[tri.b];
      const vc = vertices[tri.c];

      const h0 = baseZ + (va.e - refE) * sx + (va.n - refN) * sy - va.z;
      const h1 = baseZ + (vb.e - refE) * sx + (vb.n - refN) * sy - vb.z;
      const h2 = baseZ + (vc.e - refE) * sx + (vc.n - refN) * sy - vc.z;

      const r = integrateTriangleCutFill(tri.area2d, h0, h1, h2);
      cutM3 += r.cutM3;
      fillM3 += r.fillM3;
      cutAreaM2 += r.cutArea;
      fillAreaM2 += r.fillArea;
      if (collectStates) states.push(r.state);
    }
    return { cutM3, fillM3, cutAreaM2, fillAreaM2, states };
  };

  const main = evalAtBaseZ(designZ, true);

  // Solve exact Zero-Net Balance Elevation (fillM3 == cutM3) via binary search
  let lo = surface.stats.minZ - 20;
  let hi = surface.stats.maxZ + 20;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const probe = evalAtBaseZ(mid, false);
    if (probe.fillM3 < probe.cutM3) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const balanceZ = (lo + hi) / 2;

  return {
    mode: 'pad',
    cutM3: main.cutM3,
    fillM3: main.fillM3,
    netM3: main.fillM3 - main.cutM3,
    cutAreaM2: main.cutAreaM2,
    fillAreaM2: main.fillAreaM2,
    totalAreaM2: main.cutAreaM2 + main.fillAreaM2,
    designZ,
    balanceZ,
    triangleStates: main.states
  };
}

/**
 * Computes roadway earthworks Cut/Fill volume along an Alignment using Average End Areas
 * (Método de Áreas Medias) with trapezoidal cross-section sampling across the TIN Surface.
 */
export function computeCorridorVolume(params: {
  alignment: AlignmentModel;
  profile: LongitudinalProfile;
  surface: SurfaceModel;
  roadWidth: number;
  cutSlopeH: number;
  fillSlopeH: number;
}): VolumeResult {
  const { alignment, profile, surface, roadWidth, cutSlopeH, fillSlopeH } = params;
  const halfW = Math.max(1, roadWidth / 2);
  const cSlope = Math.max(0.1, cutSlopeH);
  const fSlope = Math.max(0.1, fillSlopeH);

  // Evaluate cross-sections every station interval (plus start/end)
  const step = Math.max(2, alignment.stationInterval / 2);
  const startS = alignment.startStation;
  const endS = startS + alignment.totalLength;
  const evalStations: number[] = [];
  for (let s = startS; s < endS - 0.1; s += step) evalStations.push(s);
  evalStations.push(endS);

  let totalCutM3 = 0;
  let totalFillM3 = 0;
  let cutAreaSum = 0;
  let fillAreaSum = 0;

  const sections: NonNullable<VolumeResult['corridorSections']> = [];
  let prevS: number | null = null;
  let prevCutA = 0;
  let prevFillA = 0;

  for (const s of evalStations) {
    const pos = pointAtStation(alignment.vertices, s);
    if (!pos) continue;

    const frac = (s - startS) / Math.max(alignment.totalLength, EPS);
    const designZ = profile.startDesignZ + frac * (profile.endDesignZ - profile.startDesignZ);
    const centerHit = sampleElevationAt(surface, pos.e, pos.n);
    const centerZ = centerHit ? centerHit.z : designZ;

    // Sample 9 points across the road template (-halfW..+halfW) to capture transverse terrain slope
    const numSub = 8;
    const dx = roadWidth / numSub;
    let secCutA = 0;
    let secFillA = 0;
    let leftDiff = designZ - centerZ;
    let rightDiff = designZ - centerZ;

    for (let k = 0; k < numSub; k++) {
      const offMid = -halfW + (k + 0.5) * dx;
      const hit = sampleElevationAt(surface, pos.e + pos.nx * offMid, pos.n + pos.ny * offMid);
      const tz = hit ? hit.z : centerZ;
      const diff = designZ - tz; // >0 fill, <0 cut
      if (k === 0) leftDiff = diff;
      if (k === numSub - 1) rightDiff = diff;
      if (diff >= 0) secFillA += diff * dx;
      else secCutA += Math.abs(diff) * dx;
    }

    // Add triangular side-slope wings (taludes de corte / relleno) on both shoulders
    for (const d of [leftDiff, rightDiff]) {
      if (d > 0) secFillA += 0.5 * fSlope * d * d;
      else if (d < 0) secCutA += 0.5 * cSlope * d * d;
    }

    if (prevS !== null) {
      const ds = s - prevS;
      totalCutM3 += ((prevCutA + secCutA) * 0.5) * ds;
      totalFillM3 += ((prevFillA + secFillA) * 0.5) * ds;
      if (secCutA > 0) cutAreaSum += roadWidth * ds;
      if (secFillA > 0) fillAreaSum += roadWidth * ds;
    }

    sections.push({
      station: s,
      stationLabel: formatStation(s, 2),
      terrainZ: centerZ,
      designZ,
      cutAreaM2: secCutA,
      fillAreaM2: secFillA,
      cumCutM3: totalCutM3,
      cumFillM3: totalFillM3
    });

    prevS = s;
    prevCutA = secCutA;
    prevFillA = secFillA;
  }

  return {
    mode: 'corridor',
    cutM3: totalCutM3,
    fillM3: totalFillM3,
    netM3: totalFillM3 - totalCutM3,
    cutAreaM2: cutAreaSum,
    fillAreaM2: fillAreaSum,
    totalAreaM2: alignment.totalLength * roadWidth,
    designZ: (profile.startDesignZ + profile.endDesignZ) / 2,
    balanceZ: null,
    corridorSections: sections
  };
}

/** Builds a CSV table of the Longitudinal Profile ready for Excel */
export function buildProfileCsv(profile: LongitudinalProfile): string {
  const rows: string[] = [
    `# PERFIL LONGITUDINAL - ${profile.alignmentName} | RASANTE: ${profile.designGradePct.toFixed(2)}%`,
    'ESTACION,ABSCISA (m),ESTE (X),NORTE (Y),COTA TERRENO (m),COTA RASANTE (m),CORTE (-) / RELLENO (+) (m),PENDIENTE TN (%)'
  ];
  for (const s of profile.samples) {
    rows.push(
      [
        s.stationLabel,
        s.station.toFixed(2),
        s.e.toFixed(3),
        s.n.toFixed(3),
        s.terrainZ !== null ? s.terrainZ.toFixed(3) : '',
        s.designZ.toFixed(3),
        s.cutFill !== null ? s.cutFill.toFixed(3) : '',
        s.slopePct !== null ? s.slopePct.toFixed(2) : ''
      ].join(',')
    );
  }
  return rows.join('\r\n');
}
