import type { BoundaryLink, CogoPoint, CsvFormat, PointGroup } from '@/types/survey';
import { buildGroupLayerName, createDefaultAllGroup } from '@/services/pointGroupEngine';

export interface ParsePointsResult {
  points: CogoPoint[];
  skippedLines: number;
  detectedDelimiter: string;
}

let uidCounter = 1;
export function nextPointUid(): string {
  return `pt-${Date.now().toString(36)}-${(uidCounter++).toString(36)}`;
}

function detectDelimiter(sampleLines: string[]): string {
  const candidates = [',', ';', '\t'];
  let best = ',';
  let bestScore = 0;
  for (const delim of candidates) {
    let score = 0;
    for (const line of sampleLines.slice(0, 10)) {
      const parts = line.split(delim);
      if (parts.length >= 2) score += parts.length;
    }
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }
  return bestScore > 0 ? best : 'whitespace';
}

function splitLine(line: string, delim: string): string[] {
  if (delim === 'whitespace') {
    return line.trim().split(/\s+/);
  }
  return line.split(delim).map((s) => s.trim().replace(/^["']|["']$/g, ''));
}

function toFiniteNumber(val: string | undefined): number | null {
  if (val === undefined || val === null) return null;
  const cleaned = val.trim().replace(/,/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function parseSurveyText(
  rawText: string,
  format: CsvFormat = 'PENZD',
  startingNum = 1
): ParsePointsResult {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'));

  if (lines.length === 0) {
    return { points: [], skippedLines: 0, detectedDelimiter: ',' };
  }

  const delim = detectDelimiter(lines);
  const points: CogoPoint[] = [];
  let skippedLines = 0;
  let autoNum = startingNum;

  for (const line of lines) {
    const cols = splitLine(line, delim);
    if (cols.length < 2) {
      skippedLines++;
      continue;
    }

    let idLabel = '';
    let num = autoNum;
    let e: number | null = null;
    let n: number | null = null;
    let z = 0;
    let desc = '';

    if (format === 'PNEZD') {
      if (cols.length < 3) {
        skippedLines++;
        continue;
      }
      idLabel = cols[0];
      n = toFiniteNumber(cols[1]);
      e = toFiniteNumber(cols[2]);
      z = toFiniteNumber(cols[3]) ?? 0;
      desc = cols.slice(4).join(' ').trim();
    } else if (format === 'PENZD') {
      if (cols.length < 3) {
        skippedLines++;
        continue;
      }
      idLabel = cols[0];
      e = toFiniteNumber(cols[1]);
      n = toFiniteNumber(cols[2]);
      z = toFiniteNumber(cols[3]) ?? 0;
      desc = cols.slice(4).join(' ').trim();
    } else if (format === 'NEZ') {
      n = toFiniteNumber(cols[0]);
      e = toFiniteNumber(cols[1]);
      z = toFiniteNumber(cols[2]) ?? 0;
      desc = cols.slice(3).join(' ').trim();
      idLabel = String(autoNum);
    } else if (format === 'ENZ') {
      e = toFiniteNumber(cols[0]);
      n = toFiniteNumber(cols[1]);
      z = toFiniteNumber(cols[2]) ?? 0;
      desc = cols.slice(3).join(' ').trim();
      idLabel = String(autoNum);
    } else if (format === 'NE') {
      n = toFiniteNumber(cols[0]);
      e = toFiniteNumber(cols[1]);
      desc = cols.slice(2).join(' ').trim();
      idLabel = String(autoNum);
    } else if (format === 'EN') {
      e = toFiniteNumber(cols[0]);
      n = toFiniteNumber(cols[1]);
      desc = cols.slice(2).join(' ').trim();
      idLabel = String(autoNum);
    }

    if (e === null || n === null) {
      // Probably header row or invalid coordinates
      skippedLines++;
      continue;
    }

    const parsedNum = Number(String(idLabel).replace(/[^\d-]/g, ''));
    if (idLabel && Number.isFinite(parsedNum) && parsedNum > 0) {
      num = parsedNum;
      autoNum = Math.max(autoNum, parsedNum + 1);
    } else {
      num = autoNum++;
      if (!idLabel) idLabel = String(num);
    }

    points.push({
      uid: nextPointUid(),
      num,
      idLabel: idLabel || String(num),
      e,
      n,
      z,
      desc
    });
  }

  return { points, skippedLines, detectedDelimiter: delim };
}

/**
 * Generates a realistic Chiriquí, Panamá (UTM WGS84 Zona 17N) survey dataset
 * with 36 points across multiple field codes so users can immediately test
 * Civil 3D Point Groups, filters, UTM precision, and DXF export.
 */
export function buildChiriquiDemoDataset(): {
  projectName: string;
  utmZone: 17 | 18;
  points: CogoPoint[];
  groups: PointGroup[];
  boundary: BoundaryLink;
} {
  const rawRows: Array<[number, number, number, number, string]> = [
    // Control / Bench Marks (BM)
    [1, 342492.450, 932548.120, 44.825, 'BM BASE-01'],
    [2, 342574.910, 932624.640, 46.110, 'BM AUX-02'],

    // Mojones de lindero (MOJ) - Finca ~85m x 72m
    [3, 342500.000, 932560.000, 44.520, 'MOJ HIERRO'],
    [4, 342542.650, 932556.840, 44.910, 'MOJ HIERRO'],
    [5, 342584.200, 932564.150, 45.480, 'MOJ CONCRETO'],
    [6, 342588.900, 932605.400, 46.230, 'MOJ CONCRETO'],
    [7, 342576.100, 932631.850, 46.790, 'MOJ HIERRO'],
    [8, 342528.450, 932634.200, 46.350, 'MOJ HIERRO'],
    [9, 342496.800, 932612.750, 45.640, 'MOJ CONCRETO'],

    // Eje de servidumbre / camino frontal (EJE)
    [10, 342488.500, 932552.100, 44.210, 'EJE CALLE'],
    [11, 342518.200, 932549.400, 44.480, 'EJE CALLE'],
    [12, 342548.800, 932547.900, 44.790, 'EJE CALLE'],
    [13, 342578.600, 932552.800, 45.150, 'EJE CALLE'],
    [14, 342602.400, 932559.100, 45.420, 'EJE CALLE'],

    // Postes eléctricos (POSTE)
    [15, 342497.200, 932556.400, 44.450, 'POSTE ELEC'],
    [16, 342543.100, 932553.200, 44.840, 'POSTE ELEC'],
    [17, 342586.500, 932560.700, 45.390, 'POSTE ELEC'],

    // Casa / estructura existente (CASA)
    [18, 342525.000, 932582.000, 45.600, 'CASA ESQ'],
    [19, 342544.500, 932581.200, 45.620, 'CASA ESQ'],
    [20, 342545.100, 932596.400, 45.650, 'CASA ESQ'],
    [21, 342525.600, 932597.200, 45.610, 'CASA ESQ'],

    // Árboles relevantes (ARB)
    [22, 342510.800, 932604.300, 45.490, 'ARB MANGO'],
    [23, 342562.400, 932616.500, 46.410, 'ARB CEDRO'],
    [24, 342571.900, 932584.200, 45.820, 'ARB LAUREL'],
    [25, 342512.300, 932571.600, 44.950, 'ARB PALMA'],

    // Terreno Natural / Relleno altimétrico (TN)
    [26, 342512.000, 932588.000, 45.180, 'TN'],
    [27, 342518.500, 932615.000, 45.890, 'TN'],
    [28, 342536.000, 932614.500, 46.080, 'TN'],
    [29, 342554.000, 932618.000, 46.320, 'TN'],
    [30, 342564.500, 932598.500, 45.960, 'TN'],
    [31, 342558.000, 932574.000, 45.340, 'TN'],
    [32, 342535.000, 932568.500, 45.050, 'TN'],
    [33, 342575.500, 932612.000, 46.440, 'TN'],
    [34, 342546.000, 932626.000, 46.510, 'TN'],
    [35, 342505.000, 932596.000, 45.270, 'TN'],
    [36, 342568.000, 932568.500, 45.410, 'TN']
  ];

  const points: CogoPoint[] = rawRows.map(([num, e, n, z, desc]) => ({
    uid: nextPointUid(),
    num,
    idLabel: String(num),
    e,
    n,
    z,
    desc
  }));

  const groups: PointGroup[] = [
    {
      id: 'grp-mojones',
      name: 'Mojones y Control',
      layerName: buildGroupLayerName('Mojones y Control'),
      visible: true,
      color: '#f59e0b',
      filterType: 'code',
      codes: ['MOJ', 'BM'],
      rangeSpec: '',
      selectedUids: [],
      showLabels: true,
      markerScale: 1.25,
      priority: 10
    },
    {
      id: 'grp-infra',
      name: 'Infraestructura y Vial',
      layerName: buildGroupLayerName('Infraestructura y Vial'),
      visible: true,
      color: '#a855f7',
      filterType: 'code',
      codes: ['EJE', 'POSTE', 'CASA'],
      rangeSpec: '',
      selectedUids: [],
      showLabels: true,
      markerScale: 1.0,
      priority: 20
    },
    {
      id: 'grp-veg',
      name: 'Vegetación',
      layerName: buildGroupLayerName('Vegetación'),
      visible: true,
      color: '#14b8a6',
      filterType: 'code',
      codes: ['ARB'],
      rangeSpec: '',
      selectedUids: [],
      showLabels: true,
      markerScale: 1.0,
      priority: 30
    },
    {
      id: 'grp-tn',
      name: 'Terreno Natural (TN)',
      layerName: buildGroupLayerName('Terreno Natural (TN)'),
      visible: true,
      color: '#22c55e',
      filterType: 'code',
      codes: ['TN'],
      rangeSpec: '',
      selectedUids: [],
      showLabels: true,
      markerScale: 0.85,
      priority: 40
    },
    createDefaultAllGroup()
  ];

  const mojones = points.filter((p) => p.desc.startsWith('MOJ'));
  const boundary: BoundaryLink = {
    name: 'LINDERO_MOJONES',
    closed: true,
    color: '#f59e0b',
    points: mojones.map((p) => ({ e: p.e, n: p.n, z: p.z, id: p.idLabel }))
  };

  return {
    projectName: 'Demo_Chiriqui_UTM17N',
    utmZone: 17,
    points,
    groups,
    boundary
  };
}
