import type { CogoPoint, PointGroup } from '@/types/survey';

export const DEFAULT_ALL_GROUP_ID = 'grp-all';

export const GROUP_COLOR_PALETTE = [
  '#38bdf8', // Sky
  '#f59e0b', // Amber (Mojones)
  '#22c55e', // Emerald (Terreno Natural)
  '#ef4444', // Red (BMs / Control)
  '#a855f7', // Purple (Infraestructura)
  '#ec4899', // Pink (Edificaciones)
  '#14b8a6', // Teal (Drenaje / Quebradas)
  '#eab308', // Yellow (Vialidad / Eje)
  '#f97316', // Orange (Postes / Servicios)
  '#94a3b8'  // Slate
];

export function sanitizeLayerSuffix(name: string): string {
  const clean = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  return clean || 'GRUPO';
}

export function buildGroupLayerName(name: string, isDefaultAll = false): string {
  if (isDefaultAll) return 'TOPO_PTS_TODOS';
  return `TOPO_PTS_${sanitizeLayerSuffix(name)}`;
}

export function createDefaultAllGroup(): PointGroup {
  return {
    id: DEFAULT_ALL_GROUP_ID,
    name: '_Todos los Puntos',
    layerName: 'TOPO_PTS_TODOS',
    visible: true,
    color: '#38bdf8',
    filterType: 'all',
    codes: [],
    rangeSpec: '',
    selectedUids: [],
    showLabels: true,
    markerScale: 1,
    priority: 9999,
    isDefaultAll: true
  };
}

/**
 * Parses a range specification like "1-10, 15, 22-30" into [min, max] intervals.
 */
export function parseRangeSpec(spec: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  const tokens = String(spec || '')
    .split(/[,;\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  for (const token of tokens) {
    const dash = token.match(/^(-?\d+)\s*[-:]\s*(-?\d+)$/);
    if (dash) {
      const a = Number(dash[1]);
      const b = Number(dash[2]);
      if (Number.isFinite(a) && Number.isFinite(b)) {
        ranges.push([Math.min(a, b), Math.max(a, b)]);
      }
      continue;
    }
    const single = Number(token);
    if (Number.isFinite(single)) {
      ranges.push([single, single]);
    }
  }
  return ranges;
}

/**
 * Matches a single code pattern against a point description.
 * Supports wildcards (*), exact match, or space-delimited leading code token
 * (e.g., pattern "MOJ" matches "MOJ", "MOJ-1", "MOJ HIERRO", "MOJON").
 */
export function matchesCodePattern(desc: string, pattern: string): boolean {
  const d = String(desc || '').trim().toUpperCase();
  const p = String(pattern || '').trim().toUpperCase();
  if (!p) return false;
  if (p === '*') return true;
  if (!d) return false;

  if (p.includes('*') || p.includes('?')) {
    const escaped = p
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*')
      .replace(/\?/g, '.');
    return new RegExp(`^${escaped}$`, 'i').test(d);
  }

  // Exact match, leading token match (e.g. "MOJ 1" or "MOJ-01"), or prefix match
  if (d === p) return true;
  const firstToken = d.split(/[\s\-_\/]+/)[0];
  if (firstToken === p) return true;
  if (d.startsWith(p + ' ') || d.startsWith(p + '-') || d.startsWith(p + '_')) return true;
  return false;
}

/**
 * Evaluates whether a point matches a group's filter criteria.
 */
export function pointMatchesGroup(pt: CogoPoint, group: PointGroup): boolean {
  switch (group.filterType) {
    case 'all':
      return true;
    case 'code': {
      if (!group.codes || group.codes.length === 0) return false;
      return group.codes.some((code) => matchesCodePattern(pt.desc, code));
    }
    case 'range': {
      const intervals = parseRangeSpec(group.rangeSpec);
      if (intervals.length === 0) return false;
      return intervals.some(([min, max]) => pt.num >= min && pt.num <= max);
    }
    case 'selection': {
      if (!group.selectedUids || group.selectedUids.length === 0) return false;
      return group.selectedUids.includes(pt.uid);
    }
    default:
      return false;
  }
}

export interface PointAssignment {
  point: CogoPoint;
  ownerGroup: PointGroup;
  matchedGroupIds: string[];
  isVisible: boolean;
}

/**
 * Civil 3D Point Group Priority Engine:
 * - Groups are sorted by ascending `priority` (custom groups override `_Todos los Puntos`).
 * - Each point is owned by the highest-priority group whose filter matches it.
 * - A point's layer, color, and visibility come directly from its owner group!
 *   That way, turning OFF a custom group (e.g. "Terreno Natural") immediately hides
 *   all TN points even while "_Todos los Puntos" remains ON.
 */
export function evaluatePointAssignments(
  points: CogoPoint[],
  groups: PointGroup[]
): {
  assignments: PointAssignment[];
  countsByGroupId: Record<string, number>;
  ownedCountsByGroupId: Record<string, number>;
  visibleCount: number;
} {
  const ordered = [...groups].sort((a, b) => a.priority - b.priority);
  const fallback =
    ordered.find((g) => g.isDefaultAll) || ordered[ordered.length - 1] || createDefaultAllGroup();

  const countsByGroupId: Record<string, number> = {};
  const ownedCountsByGroupId: Record<string, number> = {};
  for (const g of ordered) {
    countsByGroupId[g.id] = 0;
    ownedCountsByGroupId[g.id] = 0;
  }

  let visibleCount = 0;
  const assignments: PointAssignment[] = [];

  for (const pt of points) {
    const matchedGroupIds: string[] = [];
    let ownerGroup: PointGroup | null = null;

    for (const g of ordered) {
      if (pointMatchesGroup(pt, g)) {
        matchedGroupIds.push(g.id);
        countsByGroupId[g.id] = (countsByGroupId[g.id] || 0) + 1;
        if (!ownerGroup) {
          ownerGroup = g;
        }
      }
    }

    const finalOwner = ownerGroup || fallback;
    ownedCountsByGroupId[finalOwner.id] = (ownedCountsByGroupId[finalOwner.id] || 0) + 1;

    const isVisible = finalOwner.visible;
    if (isVisible) visibleCount++;

    assignments.push({
      point: pt,
      ownerGroup: finalOwner,
      matchedGroupIds,
      isVisible
    });
  }

  return { assignments, countsByGroupId, ownedCountsByGroupId, visibleCount };
}

/**
 * Extracts unique normalized description codes (first token) from points, sorted by frequency.
 */
export function extractUniqueCodes(points: CogoPoint[]): Array<{ code: string; count: number }> {
  const map = new Map<string, number>();
  for (const pt of points) {
    const raw = String(pt.desc || '').trim().toUpperCase();
    if (!raw) continue;
    const token = raw.split(/[\s\-_\/]+/)[0];
    if (!token) continue;
    map.set(token, (map.get(token) || 0) + 1);
  }
  return Array.from(map.entries())
    .map(([code, count]) => ({ code, count }))
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

export function describeGroupFilter(group: PointGroup): string {
  switch (group.filterType) {
    case 'all':
      return 'Todos los puntos';
    case 'code':
      return group.codes.length > 0 ? `Códigos: ${group.codes.join(', ')}` : 'Sin códigos';
    case 'range':
      return group.rangeSpec.trim() ? `Rango: ${group.rangeSpec.trim()}` : 'Sin rango';
    case 'selection':
      return `Selección: ${group.selectedUids.length} pts`;
    default:
      return '';
  }
}
