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
