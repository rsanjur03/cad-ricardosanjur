export type CsvFormat = 'PNEZD' | 'PENZD' | 'NEZ' | 'ENZ' | 'NE' | 'EN';

export type PointGroupFilterType = 'all' | 'code' | 'range' | 'selection';

export interface CogoPoint {
  uid: string;
  num: number;
  idLabel: string;
  e: number;
  n: number;
  z: number;
  desc: string;
}

export interface PointGroup {
  id: string;
  name: string;
  layerName: string;
  visible: boolean;
  color: string;
  filterType: PointGroupFilterType;
  /** List of code tokens / prefixes (e.g. ["MOJ", "BM", "LIND*"]) */
  codes: string[];
  /** Number range expression (e.g. "1-15, 20, 25-30") */
  rangeSpec: string;
  /** Explicit point UIDs for manual selection groups */
  selectedUids: string[];
  showLabels: boolean;
  markerScale: number;
  /** Lower number = higher priority (evaluated first). Default "_Todos" has priority 9999. */
  priority: number;
  isDefaultAll?: boolean;
}

export interface CadLayerRow {
  name: string;
  cssColor: string;
  isOn: boolean;
  isFrozen: boolean;
  isLocked: boolean;
  isSurveyLayer: boolean;
}

export interface BoundaryLink {
  name: string;
  closed: boolean;
  color: string;
  points: Array<{ e: number; n: number; z?: number; id?: string }>;
}

export interface SharedProjectPayload {
  version: number;
  projectName: string;
  crsMode: 'utm' | 'local';
  utmZone: 17 | 18;
  utmHemi: 'N';
  closed: boolean;
  basemap?: string;
  points: Array<{
    id: string;
    e: number;
    n: number;
    z: number;
    desc: string;
  }>;
  ign?: { codes: string[]; opacity: number } | null;
  lotDivision?: { numLots: number; cutAzimuth: number } | null;
  boundaries?: Record<string, unknown>;
  anati?: Record<string, unknown> | null;
  tiePoints?: Array<{ e: number; n: number }>;
}

export interface SurveyDisplayOptions {
  showPointNumber: boolean;
  showElevation: boolean;
  showDescription: boolean;
  globalTextScale: number;
  showBoundary: boolean;
}

export interface CadastralVertex {
  id: string;
  e: number;
  n: number;
  z?: number;
  desc?: string;
}

export interface CadastralLeg {
  index: number;
  fromId: string;
  toId: string;
  from: CadastralVertex;
  to: CadastralVertex;
  dE: number;
  dN: number;
  dist: number;
  azimuthDeg: number;
  azimuthText: string;
  bearingText: string;
  quadrant: 'NE' | 'SE' | 'SW' | 'NW';
  midE: number;
  midN: number;
  /** Outward unit normal vector (pointing outside the closed polygon) */
  outNx: number;
  outNy: number;
  /** CAD text rotation in radians, guaranteed upright (readable left-to-right) */
  textRotationRad: number;
  /** CAD text rotation in degrees [0, 360), guaranteed upright */
  textRotationDeg: number;
}

export interface PolygonMetrics {
  vertices: CadastralVertex[];
  closed: boolean;
  legs: CadastralLeg[];
  areaM2: number;
  areaHa: number;
  areaAcres: number;
  anatiAreaText: string;
  perimeter: number;
  centroid: { e: number; n: number };
  orientationSign: 1 | -1;
  bounds: { minE: number; minN: number; maxE: number; maxN: number };
}

export type LotDivisionMode = 'equal-count' | 'segregate-area';

export interface LotParcel {
  id: string;
  name: string;
  color: string;
  metrics: PolygonMetrics;
}

export interface LotSubdivisionResult {
  mode: LotDivisionMode;
  cutAzimuthDeg: number;
  lots: LotParcel[];
  cutSegments: Array<{ from: { e: number; n: number }; to: { e: number; n: number } }>;
  cutVertices: CadastralVertex[];
}

export interface CadastralState {
  showBearings: boolean;
  showAreaLabel: boolean;
  showTable: boolean;
  showLots: boolean;
  showLotBearings: boolean;
  secDecimals: 0 | 1;
  showAzimuthInTable: boolean;
  /** Optional custom insertion point for the ANATI Field Data Table (top-left in WCS) */
  tableAnchor: { e: number; n: number } | null;
  /** Which parcel the Field Data Table summarizes: 'main' or a lot id */
  tableTarget: 'main' | string;
  lotDivision: LotSubdivisionResult | null;
}

export interface CadPolylineInfo {
  objectId: string;
  layer: string;
  closed: boolean;
  vertexCount: number;
  areaM2: number;
  perimeter: number;
  vertices: CadastralVertex[];
}

/* ================= PHASE 3: TIN SURFACE & CONTOURS ================= */

export interface TinVertex {
  e: number;
  n: number;
  z: number;
  id?: string;
}

export interface TinTriangle {
  /** Vertex indices into SurfaceModel.vertices */
  a: number;
  b: number;
  c: number;
  slopePct: number;
  area2d: number;
  area3d: number;
}

export interface ContourPolyline {
  elevation: number;
  isMajor: boolean;
  closed: boolean;
  points: Array<{ e: number; n: number }>;
  length: number;
  labelAnchor: { e: number; n: number; rotationRad: number; rotationDeg: number } | null;
}

export interface SpotElevationMarker {
  id: string;
  e: number;
  n: number;
  z: number;
  slopePct: number;
}

export interface SurfaceStats {
  pointCount: number;
  triangleCount: number;
  edgeCount: number;
  minZ: number;
  maxZ: number;
  meanZ: number;
  area2dM2: number;
  area3dM2: number;
  minSlopePct: number;
  maxSlopePct: number;
  meanSlopePct: number;
  minorContourCount: number;
  majorContourCount: number;
}

export interface SurfaceModel {
  name: string;
  sourceLabel: string;
  vertices: TinVertex[];
  triangles: TinTriangle[];
  /** Unique undirected TIN wireframe edges as [idxA, idxB] for fast WebGL rendering */
  edges: Array<[number, number]>;
  contours: ContourPolyline[];
  stats: SurfaceStats;
  bounds: { minE: number; minN: number; maxE: number; maxN: number };
}

export interface SurfaceSettings {
  /** 'visible' | 'all' | specific PointGroup id */
  sourceMode: 'visible' | 'all' | string;
  showTin: boolean;
  showContours: boolean;
  showContourLabels: boolean;
  smoothContours: boolean;
  minorInterval: number;
  majorEvery: number;
  /** Maximum triangle edge length in meters (0 = disabled) */
  maxEdgeLength: number;
  clipToBoundary: boolean;
}

/* ================= PHASE 4: ALIGNMENTS, PROFILES, VOLUMES & PROJECTS ================= */

export interface AlignmentVertex {
  id: string;
  e: number;
  n: number;
  z?: number;
  station: number;
}

export interface AlignmentStationTick {
  station: number;
  label: string;
  e: number;
  n: number;
  /** Unit tangent along alignment */
  tx: number;
  ty: number;
  /** Unit right normal perpendicular to alignment */
  nx: number;
  ny: number;
  rotationRad: number;
  rotationDeg: number;
  isMajor: boolean;
  isPi: boolean;
}

export interface AlignmentModel {
  name: string;
  sourceLabel: string;
  startStation: number;
  stationInterval: number;
  totalLength: number;
  vertices: AlignmentVertex[];
  ticks: AlignmentStationTick[];
  bounds: { minE: number; minN: number; maxE: number; maxN: number };
}

export interface ProfileSamplePoint {
  station: number;
  stationLabel: string;
  e: number;
  n: number;
  terrainZ: number | null;
  designZ: number;
  cutFill: number | null; // positive = fill (relleno), negative = cut (corte)
  slopePct: number | null;
}

export interface LongitudinalProfile {
  alignmentName: string;
  samples: ProfileSamplePoint[];
  minZ: number;
  maxZ: number;
  startDesignZ: number;
  endDesignZ: number;
  designGradePct: number;
  maxCut: number;
  maxFill: number;
}

export type VolumeMode = 'pad' | 'corridor';

export interface VolumeResult {
  mode: VolumeMode;
  cutM3: number;
  fillM3: number;
  netM3: number; // fill - cut (or cut - fill clearly labeled)
  cutAreaM2: number;
  fillAreaM2: number;
  totalAreaM2: number;
  designZ: number;
  balanceZ: number | null;
  /** Per-triangle classification for CAD cut/fill shading */
  triangleStates?: Array<'cut' | 'fill' | 'mixed'>;
  /** Corridor station-by-station cross-section summary */
  corridorSections?: Array<{
    station: number;
    stationLabel: string;
    terrainZ: number;
    designZ: number;
    cutAreaM2: number;
    fillAreaM2: number;
    cumCutM3: number;
    cumFillM3: number;
  }>;
}

export interface CivilState {
  alignmentSource: 'auto-eje' | 'cad-polyline' | string;
  startStation: number;
  stationInterval: number;
  showAlignment: boolean;
  showStations: boolean;
  showProfileInCad: boolean;
  profileExaggeration: number;
  designStartZ: number | null;
  designEndZ: number | null;
  volumeMode: VolumeMode;
  padDesignZ: number;
  padSlopePct: number;
  padSlopeAzimuth: number;
  corridorWidth: number;
  cutSlopeH: number; // e.g. 1.0 means 1H:1V
  fillSlopeH: number; // e.g. 1.5 means 1.5H:1V
  showVolumeMap: boolean;
}

export interface SavedProjectRecord {
  id: string;
  name: string;
  updatedAt: string;
  utmZone: 17 | 18;
  pointCount: number;
  storage: 'local' | 'cloud';
  snapshot: {
    version: number;
    projectName: string;
    utmZone: 17 | 18;
    points: CogoPoint[];
    groups: PointGroup[];
    boundary: BoundaryLink | null;
    display: SurveyDisplayOptions;
    cadastral: Omit<CadastralState, 'lotDivision'>;
    surfaceSettings: SurfaceSettings;
    civil: CivilState;
    hasSurface: boolean;
    hasAlignment: boolean;
  };
}
