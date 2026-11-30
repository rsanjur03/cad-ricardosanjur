import type {
  BoundaryLink,
  CogoPoint,
  ContourPolyline,
  SurfaceModel,
  SurfaceSettings,
  TinTriangle,
  TinVertex
} from '@/types/survey';

const RAD2DEG = 180 / Math.PI;
const EPS = 1e-10;

interface LocalPt {
  x: number;
  y: number;
  z: number;
  e: number;
  n: number;
  id?: string;
}

interface RawTri {
  a: number;
  b: number;
  c: number;
  cx: number;
  cy: number;
  r2: number;
}

/** Suggests an ergonomic minor contour interval (in meters) based on elevation relief ΔZ */
export function suggestContourInterval(minZ: number, maxZ: number): number {
  const dz = Math.abs(maxZ - minZ);
  if (dz <= 0.5) return 0.1;
  if (dz <= 4.0) return 0.25;
  if (dz <= 10.0) return 0.5;
  if (dz <= 25.0) return 1.0;
  if (dz <= 60.0) return 2.0;
  if (dz <= 150.0) return 5.0;
  return 10.0;
}

/** Ray-casting point-in-polygon test (for Civil 3D Outer Boundary clipping) */
function isPointInPolygon(e: number, n: number, poly: Array<{ e: number; n: number }>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].e;
    const yi = poly[i].n;
    const xj = poly[j].e;
    const yj = poly[j].n;
    const intersect = yi > n !== yj > n && e < ((xj - xi) * (n - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Computes circumcircle (cx, cy, r^2) of triangle (p1, p2, p3) in shifted local coordinates */
function makeCircumcircle(pts: LocalPt[], a: number, b: number, c: number): RawTri | null {
  const p1 = pts[a];
  const p2 = pts[b];
  const p3 = pts[c];

  const ax = p1.x;
  const ay = p1.y;
  const bx = p2.x;
  const by = p2.y;
  const cx = p3.x;
  const cy = p3.y;

  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-12) return null;

  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const c2 = cx * cx + cy * cy;

  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
  const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  const dx = ux - ax;
  const dy = uy - ay;

  return { a, b, c, cx: ux, cy: uy, r2: dx * dx + dy * dy };
}

/**
 * Bowyer-Watson Delaunay Triangulation in origin-shifted coordinates for sub-millimeter
 * numerical stability even at large UTM coordinates (E ~ 342,500, N ~ 932,590).
 */
function triangulateDelaunay(localPts: LocalPt[]): Array<[number, number, number]> {
  const n = localPts.length;
  if (n < 3) return [];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of localPts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const dx = Math.max(maxX - minX, 1);
  const dy = Math.max(maxY - minY, 1);
  const deltaMax = Math.max(dx, dy);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  // Append 3 super-triangle vertices
  const workPts: LocalPt[] = [
    ...localPts,
    { x: midX - 20 * deltaMax, y: midY - deltaMax, z: 0, e: 0, n: 0 },
    { x: midX, y: midY + 20 * deltaMax, z: 0, e: 0, n: 0 },
    { x: midX + 20 * deltaMax, y: midY - deltaMax, z: 0, e: 0, n: 0 }
  ];
  const st0 = n;
  const st1 = n + 1;
  const st2 = n + 2;

  const superTri = makeCircumcircle(workPts, st0, st1, st2);
  if (!superTri) return [];

  let triangles: RawTri[] = [superTri];

  // Process vertices in X-sorted order for cleaner cavity performance
  const order = Array.from({ length: n }, (_, i) => i).sort((i, j) =>
    localPts[i].x !== localPts[j].x ? localPts[i].x - localPts[j].x : localPts[i].y - localPts[j].y
  );

  for (const idx of order) {
    const p = workPts[idx];
    const bad: RawTri[] = [];
    const good: RawTri[] = [];

    for (const tri of triangles) {
      const dist2 = (p.x - tri.cx) * (p.x - tri.cx) + (p.y - tri.cy) * (p.y - tri.cy);
      if (dist2 <= tri.r2 + 1e-9) {
        bad.push(tri);
      } else {
        good.push(tri);
      }
    }

    // Collect boundary edges of polygonal cavity (edges that appear only once among bad triangles)
    const edgeCount = new Map<string, { u: number; v: number; count: number }>();
    const addEdge = (u: number, v: number) => {
      const key = u < v ? `${u}_${v}` : `${v}_${u}`;
      const existing = edgeCount.get(key);
      if (existing) {
        existing.count++;
      } else {
        edgeCount.set(key, { u, v, count: 1 });
      }
    };

    for (const tri of bad) {
      addEdge(tri.a, tri.b);
      addEdge(tri.b, tri.c);
      addEdge(tri.c, tri.a);
    }

    for (const edge of edgeCount.values()) {
      if (edge.count === 1) {
        const nt = makeCircumcircle(workPts, edge.u, edge.v, idx);
        if (nt) good.push(nt);
      }
    }

    triangles = good;
  }

  // Filter out any triangle connected to the super-triangle vertices
  const result: Array<[number, number, number]> = [];
  for (const t of triangles) {
    if (t.a >= n || t.b >= n || t.c >= n) continue;
    // Enforce CCW winding in XY
    const pa = localPts[t.a];
    const pb = localPts[t.b];
    const pc = localPts[t.c];
    const cross = (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x);
    if (Math.abs(cross) < 1e-8) continue;
    if (cross > 0) {
      result.push([t.a, t.b, t.c]);
    } else {
      result.push([t.a, t.c, t.b]);
    }
  }
  return result;
}

/**
 * Chaikin corner-cutting smoothing for natural topographic contour curves.
 * Preserves open polyline endpoints cleanly.
 */
function smoothPolylineChaikin(
  pts: Array<{ e: number; n: number }>,
  closed: boolean,
  iterations = 1
): Array<{ e: number; n: number }> {
  if (pts.length < 3) return pts;
  let cur = pts;

  for (let it = 0; it < iterations; it++) {
    const next: Array<{ e: number; n: number }> = [];
    if (closed) {
      for (let i = 0; i < cur.length; i++) {
        const p0 = cur[i];
        const p1 = cur[(i + 1) % cur.length];
        next.push({ e: 0.75 * p0.e + 0.25 * p1.e, n: 0.75 * p0.n + 0.25 * p1.n });
        next.push({ e: 0.25 * p0.e + 0.75 * p1.e, n: 0.25 * p0.n + 0.75 * p1.n });
      }
    } else {
      next.push(cur[0]);
      for (let i = 0; i < cur.length - 1; i++) {
        const p0 = cur[i];
        const p1 = cur[i + 1];
        if (i > 0) {
          next.push({ e: 0.75 * p0.e + 0.25 * p1.e, n: 0.75 * p0.n + 0.25 * p1.n });
        }
        if (i < cur.length - 2) {
          next.push({ e: 0.25 * p0.e + 0.75 * p1.e, n: 0.25 * p0.n + 0.75 * p1.n });
        }
      }
      next.push(cur[cur.length - 1]);
    }
    cur = next;
  }
  return cur;
}

/** Computes midpoint label anchor & upright CAD rotation along a contour polyline */
function computeContourLabelAnchor(
  pts: Array<{ e: number; n: number }>,
  closed: boolean
): { length: number; anchor: { e: number; n: number; rotationRad: number; rotationDeg: number } | null } {
  if (pts.length < 2) return { length: 0, anchor: null };
  const segCount = closed ? pts.length : pts.length - 1;
  const cumLen: number[] = [0];
  let total = 0;

  for (let i = 0; i < segCount; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    total += Math.hypot(b.e - a.e, b.n - a.n);
    cumLen.push(total);
  }

  if (total < 1.5) return { length: total, anchor: null };

  const target = total * 0.5;
  for (let i = 0; i < segCount; i++) {
    if (cumLen[i + 1] >= target) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const segLen = cumLen[i + 1] - cumLen[i];
      const t = segLen > EPS ? (target - cumLen[i]) / segLen : 0.5;
      const e = a.e + t * (b.e - a.e);
      const n = a.n + t * (b.n - a.n);

      // Upright tangent angle in (-PI/2, PI/2]
      let rotRad = Math.atan2(b.n - a.n, b.e - a.e);
      if (rotRad > Math.PI / 2) rotRad -= Math.PI;
      if (rotRad <= -Math.PI / 2) rotRad += Math.PI;
      let rotDeg = rotRad * RAD2DEG;
      if (rotDeg < 0) rotDeg += 360;

      return { length: total, anchor: { e, n, rotationRad: rotRad, rotationDeg: rotDeg } };
    }
  }
  return { length: total, anchor: null };
}

/**
 * Stitches unordered triangle contour segments at a given elevation into clean continuous
 * open or closed polylines (Civil 3D / AutoCAD ready).
 */
function chainContourSegments(
  segments: Array<{ e1: number; n1: number; e2: number; n2: number }>,
  elevation: number,
  isMajor: boolean,
  smooth: boolean
): ContourPolyline[] {
  if (segments.length === 0) return [];

  // Quantize endpoints to 1 mm grid keys for fast O(N) stitching
  const qKey = (e: number, n: number) => `${Math.round(e * 1000)}_${Math.round(n * 1000)}`;
  const adj = new Map<string, number[]>();

  const addAdj = (k: string, segIdx: number) => {
    const arr = adj.get(k);
    if (arr) arr.push(segIdx);
    else adj.set(k, [segIdx]);
  };

  segments.forEach((s, i) => {
    addAdj(qKey(s.e1, s.n1), i);
    addAdj(qKey(s.e2, s.n2), i);
  });

  const used = new Uint8Array(segments.length);
  const contours: ContourPolyline[] = [];

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;

    const first = segments[i];
    const chain: Array<{ e: number; n: number }> = [
      { e: first.e1, n: first.n1 },
      { e: first.e2, n: first.n2 }
    ];

    // Extend forward from tail
    while (true) {
      const tail = chain[chain.length - 1];
      const candidates = adj.get(qKey(tail.e, tail.n));
      if (!candidates) break;
      let foundNext = false;
      for (const sIdx of candidates) {
        if (used[sIdx]) continue;
        const seg = segments[sIdx];
        const kTail = qKey(tail.e, tail.n);
        if (qKey(seg.e1, seg.n1) === kTail) {
          used[sIdx] = 1;
          chain.push({ e: seg.e2, n: seg.n2 });
          foundNext = true;
          break;
        } else if (qKey(seg.e2, seg.n2) === kTail) {
          used[sIdx] = 1;
          chain.push({ e: seg.e1, n: seg.n1 });
          foundNext = true;
          break;
        }
      }
      if (!foundNext) break;
    }

    // Extend backward from head
    while (true) {
      const head = chain[0];
      const candidates = adj.get(qKey(head.e, head.n));
      if (!candidates) break;
      let foundPrev = false;
      for (const sIdx of candidates) {
        if (used[sIdx]) continue;
        const seg = segments[sIdx];
        const kHead = qKey(head.e, head.n);
        if (qKey(seg.e2, seg.n2) === kHead) {
          used[sIdx] = 1;
          chain.unshift({ e: seg.e1, n: seg.n1 });
          foundPrev = true;
          break;
        } else if (qKey(seg.e1, seg.n1) === kHead) {
          used[sIdx] = 1;
          chain.unshift({ e: seg.e2, n: seg.n2 });
          foundPrev = true;
          break;
        }
      }
      if (!foundPrev) break;
    }

    // Detect closed loop
    let closed = false;
    if (chain.length >= 4) {
      const h = chain[0];
      const t = chain[chain.length - 1];
      if (Math.hypot(h.e - t.e, h.n - t.n) < 0.02) {
        closed = true;
        chain.pop();
      }
    }

    const finalPts = smooth && chain.length >= 3 ? smoothPolylineChaikin(chain, closed, 1) : chain;
    const { length, anchor } = computeContourLabelAnchor(finalPts, closed);

    contours.push({
      elevation,
      isMajor,
      closed,
      points: finalPts,
      length,
      labelAnchor: anchor
    });
  }

  return contours;
}

/** Extracts contour polylines across all TIN triangles via Marching Triangles */
function generateContours(
  vertices: TinVertex[],
  triangles: TinTriangle[],
  minZ: number,
  maxZ: number,
  minorInterval: number,
  majorEvery: number,
  smooth: boolean
): ContourPolyline[] {
  const interval = Math.max(0.05, Number(minorInterval) || 0.5);
  const majorStep = Math.max(2, Math.round(Number(majorEvery) || 5));

  const firstIdx = Math.ceil((minZ + 1e-6) / interval);
  const lastIdx = Math.floor((maxZ - 1e-6) / interval);
  if (lastIdx < firstIdx) return [];

  // Safety cap against pathological inputs (e.g. 0.05m interval on 500m cliff)
  const levelCount = lastIdx - firstIdx + 1;
  const stepStride = levelCount > 350 ? Math.ceil(levelCount / 350) : 1;

  const allContours: ContourPolyline[] = [];

  for (let idx = firstIdx; idx <= lastIdx; idx += stepStride) {
    const level = Number((idx * interval).toFixed(4));
    const isMajor = idx % majorStep === 0;
    const rawSegments: Array<{ e1: number; n1: number; e2: number; n2: number }> = [];

    for (const tri of triangles) {
      const va = vertices[tri.a];
      const vb = vertices[tri.b];
      const vc = vertices[tri.c];

      // Tiny deterministic perturbation avoids exact-vertex ambiguity
      const za = Math.abs(va.z - level) < 1e-7 ? va.z + 1e-6 : va.z;
      const zb = Math.abs(vb.z - level) < 1e-7 ? vb.z + 1e-6 : vb.z;
      const zc = Math.abs(vc.z - level) < 1e-7 ? vc.z + 1e-6 : vc.z;

      const tMin = Math.min(za, zb, zc);
      const tMax = Math.max(za, zb, zc);
      if (level <= tMin || level >= tMax) continue;

      const crossings: Array<{ e: number; n: number }> = [];
      const testEdge = (p1: TinVertex, z1: number, p2: TinVertex, z2: number) => {
        if ((z1 < level && z2 > level) || (z1 > level && z2 < level)) {
          const t = (level - z1) / (z2 - z1);
          crossings.push({
            e: p1.e + t * (p2.e - p1.e),
            n: p1.n + t * (p2.n - p1.n)
          });
        }
      };

      testEdge(va, za, vb, zb);
      testEdge(vb, zb, vc, zc);
      testEdge(vc, zc, va, za);

      if (crossings.length === 2) {
        const d = Math.hypot(crossings[1].e - crossings[0].e, crossings[1].n - crossings[0].n);
        if (d > 1e-4) {
          rawSegments.push({
            e1: crossings[0].e,
            n1: crossings[0].n,
            e2: crossings[1].e,
            n2: crossings[1].n
          });
        }
      }
    }

    if (rawSegments.length > 0) {
      const chained = chainContourSegments(rawSegments, level, isMajor, smooth);
      allContours.push(...chained);
    }
  }

  return allContours;
}

/**
 * Builds a complete Civil 3D-style TIN Surface + Contours from COGO points.
 */
export function buildTinSurface(params: {
  points: CogoPoint[];
  name: string;
  sourceLabel: string;
  settings: SurfaceSettings;
  boundary?: BoundaryLink | null;
}): { ok: true; surface: SurfaceModel } | { ok: false; error: string } {
  const { points, name, sourceLabel, settings, boundary } = params;

  // 1. Filter valid finite XYZ points and deduplicate coincident XY (< 1 cm)
  const valid = points.filter(
    (p) => Number.isFinite(p.e) && Number.isFinite(p.n) && Number.isFinite(p.z)
  );
  if (valid.length < 3) {
    return {
      ok: false,
      error: 'Se necesitan al menos 3 puntos COGO con coordenadas E, N y cota Z para generar una superficie TIN.'
    };
  }

  const dedup: TinVertex[] = [];
  const xySeen = new Map<string, number>();
  for (const p of valid) {
    const key = `${Math.round(p.e * 100)}_${Math.round(p.n * 100)}`;
    if (xySeen.has(key)) continue;
    xySeen.set(key, dedup.length);
    dedup.push({ e: p.e, n: p.n, z: p.z, id: p.idLabel });
  }

  if (dedup.length < 3) {
    return { ok: false, error: 'Se necesitan al menos 3 puntos con ubicaciones XY distintas.' };
  }

  // 2. Origin shift to centroid for UTM numerical stability
  let minE = Infinity;
  let minN = Infinity;
  let maxE = -Infinity;
  let maxN = -Infinity;
  let sumE = 0;
  let sumN = 0;
  for (const v of dedup) {
    if (v.e < minE) minE = v.e;
    if (v.e > maxE) maxE = v.e;
    if (v.n < minN) minN = v.n;
    if (v.n > maxN) maxN = v.n;
    sumE += v.e;
    sumN += v.n;
  }
  const origE = sumE / dedup.length;
  const origN = sumN / dedup.length;

  const localPts: LocalPt[] = dedup.map((v) => ({
    x: v.e - origE,
    y: v.n - origN,
    z: v.z,
    e: v.e,
    n: v.n,
    id: v.id
  }));

  // 3. Delaunay triangulation
  const rawTris = triangulateDelaunay(localPts);
  if (rawTris.length === 0) {
    return { ok: false, error: 'Los puntos son colineales y no forman una superficie válida.' };
  }

  // 4. Filter triangles (max edge length + optional outer boundary clip) & compute 3D metrics
  const maxEdge = settings.maxEdgeLength > 0 ? settings.maxEdgeLength : Infinity;
  const useClip = Boolean(
    settings.clipToBoundary && boundary && boundary.closed && boundary.points.length >= 3
  );

  const triangles: TinTriangle[] = [];
  const edgeMap = new Map<string, [number, number]>();
  const usedVertexSet = new Set<number>();

  let area2dTotal = 0;
  let area3dTotal = 0;
  let minSlope = Infinity;
  let maxSlope = 0;
  let slopeWeightedSum = 0;

  for (const [a, b, c] of rawTris) {
    const va = dedup[a];
    const vb = dedup[b];
    const vc = dedup[c];

    const lab = Math.hypot(vb.e - va.e, vb.n - va.n);
    const lbc = Math.hypot(vc.e - vb.e, vc.n - vb.n);
    const lca = Math.hypot(va.e - vc.e, va.n - vc.n);
    if (lab > maxEdge || lbc > maxEdge || lca > maxEdge) continue;

    if (useClip) {
      const centE = (va.e + vb.e + vc.e) / 3;
      const centN = (va.n + vb.n + vc.n) / 3;
      if (!isPointInPolygon(centE, centN, boundary!.points)) continue;
    }

    // 3D normal vector via cross product (vb - va) x (vc - va)
    const ux = vb.e - va.e;
    const uy = vb.n - va.n;
    const uz = vb.z - va.z;
    const vx = vc.e - va.e;
    const vy = vc.n - va.n;
    const vz = vc.z - va.z;

    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;

    const area2d = Math.abs(nz) * 0.5;
    if (area2d < 1e-6) continue;
    const area3d = Math.hypot(nx, ny, nz) * 0.5;
    const slopePct = (Math.hypot(nx, ny) / Math.abs(nz)) * 100;

    triangles.push({ a, b, c, slopePct, area2d, area3d });
    area2dTotal += area2d;
    area3dTotal += area3d;
    if (slopePct < minSlope) minSlope = slopePct;
    if (slopePct > maxSlope) maxSlope = slopePct;
    slopeWeightedSum += slopePct * area2d;

    usedVertexSet.add(a);
    usedVertexSet.add(b);
    usedVertexSet.add(c);

    const regEdge = (u: number, v: number) => {
      const k = u < v ? `${u}_${v}` : `${v}_${u}`;
      if (!edgeMap.has(k)) edgeMap.set(k, u < v ? [u, v] : [v, u]);
    };
    regEdge(a, b);
    regEdge(b, c);
    regEdge(c, a);
  }

  if (triangles.length === 0) {
    return {
      ok: false,
      error:
        'Todos los triángulos fueron descartados por el filtro de longitud máxima o recorte de lindero. Aumenta el límite de lado máximo o desactiva el recorte.'
    };
  }

  // Elevation stats across vertices participating in the final TIN
  let minZ = Infinity;
  let maxZ = -Infinity;
  let sumZ = 0;
  for (const idx of usedVertexSet) {
    const z = dedup[idx].z;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    sumZ += z;
  }

  // 5. Generate contour polylines
  const contours = generateContours(
    dedup,
    triangles,
    minZ,
    maxZ,
    settings.minorInterval,
    settings.majorEvery,
    settings.smoothContours
  );

  let minorContourCount = 0;
  let majorContourCount = 0;
  for (const c of contours) {
    if (c.isMajor) majorContourCount++;
    else minorContourCount++;
  }

  return {
    ok: true,
    surface: {
      name,
      sourceLabel,
      vertices: dedup,
      triangles,
      edges: Array.from(edgeMap.values()),
      contours,
      stats: {
        pointCount: usedVertexSet.size,
        triangleCount: triangles.length,
        edgeCount: edgeMap.size,
        minZ,
        maxZ,
        meanZ: sumZ / Math.max(1, usedVertexSet.size),
        area2dM2: area2dTotal,
        area3dM2: area3dTotal,
        minSlopePct: Number.isFinite(minSlope) ? minSlope : 0,
        maxSlopePct: maxSlope,
        meanSlopePct: area2dTotal > 0 ? slopeWeightedSum / area2dTotal : 0,
        minorContourCount,
        majorContourCount
      },
      bounds: { minE, minN, maxE, maxN }
    }
  };
}

/**
 * Interpolates exact ground elevation Z and local slope (%) at any (E, N) point on the TIN
 * using barycentric coordinates (Civil 3D Spot Elevation / COTA).
 */
export function sampleElevationAt(
  surface: SurfaceModel,
  e: number,
  n: number
): { z: number; slopePct: number } | null {
  const { vertices, triangles, bounds } = surface;
  if (e < bounds.minE - 1e-4 || e > bounds.maxE + 1e-4 || n < bounds.minN - 1e-4 || n > bounds.maxN + 1e-4) {
    return null;
  }

  for (const tri of triangles) {
    const a = vertices[tri.a];
    const b = vertices[tri.b];
    const c = vertices[tri.c];

    const denom = (b.n - c.n) * (a.e - c.e) + (c.e - b.e) * (a.n - c.n);
    if (Math.abs(denom) < 1e-12) continue;

    const w1 = ((b.n - c.n) * (e - c.e) + (c.e - b.e) * (n - c.n)) / denom;
    if (w1 < -1e-6) continue;
    const w2 = ((c.n - a.n) * (e - c.e) + (a.e - c.e) * (n - c.n)) / denom;
    if (w2 < -1e-6) continue;
    const w3 = 1 - w1 - w2;
    if (w3 < -1e-6) continue;

    const z = w1 * a.z + w2 * b.z + w3 * c.z;
    return { z, slopePct: tri.slopePct };
  }
  return null;
}
