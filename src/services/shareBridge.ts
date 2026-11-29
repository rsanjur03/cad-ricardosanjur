import type { CogoPoint, SharedProjectPayload } from '@/types/survey';

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str: string): Uint8Array {
  let b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function compressBytes(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    writer.write(new Uint8Array(bytes));
    writer.close();
    const buf = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function decompressBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('El navegador no soporta DecompressionStream.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(new Uint8Array(bytes));
  writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

export async function decodeProjectFromHash(
  hashStr: string = window.location.hash
): Promise<SharedProjectPayload | null> {
  const h = String(hashStr || '').trim();
  const m = h.match(/[#&?]p=([zj]\.[A-Za-z0-9_-]+)/);
  if (!m) return null;

  const token = m[1];
  const kind = token[0];
  const b64 = token.slice(2);
  const bytes = base64UrlToBytes(b64);

  const utf8Bytes = kind === 'z' ? await decompressBytes(bytes) : bytes;
  const jsonStr = new TextDecoder().decode(utf8Bytes);
  const raw = JSON.parse(jsonStr);
  if (!raw || typeof raw !== 'object') return null;

  if (Array.isArray(raw.points) && !raw.p) {
    return raw as SharedProjectPayload;
  }
  if (!Array.isArray(raw.p)) return null;

  const crs = raw.c || 'utm17N';
  const crsMode = crs === 'local' ? 'local' : 'utm';
  const utmZone: 17 | 18 = crs === 'utm18N' ? 18 : 17;

  return {
    version: raw.v || 1,
    projectName: raw.n || 'Plano_Compartido',
    crsMode,
    utmZone,
    utmHemi: 'N',
    closed: raw.cl !== 0,
    basemap: raw.bm || 'satellite',
    points: raw.p.map((row: unknown[], idx: number) => ({
      id: String(row[0] || idx + 1),
      e: Number(row[1]) || 0,
      n: Number(row[2]) || 0,
      z: row[3] !== undefined ? Number(row[3]) || 0 : 0,
      desc: row[4] !== undefined ? String(row[4]) : ''
    })),
    ign: raw.ign ? { codes: raw.ign.c || [], opacity: raw.ign.o ?? 0.85 } : null,
    lotDivision: raw.lt
      ? { numLots: Number(raw.lt.n) || 2, cutAzimuth: Number(raw.lt.a) || 0 }
      : null,
    boundaries: raw.b || {},
    anati: raw.a || null,
    tiePoints: Array.isArray(raw.t)
      ? raw.t.map((pair: unknown[]) => ({ e: Number(pair[0]), n: Number(pair[1]) }))
      : []
  };
}

export async function encodePointsForCalculos(opts: {
  projectName: string;
  utmZone: 17 | 18;
  crsMode?: 'utm' | 'local';
  closed?: boolean;
  points: CogoPoint[];
}): Promise<string> {
  const compact = {
    v: 1,
    n: opts.projectName || 'Desde_CAD_Pro',
    c: opts.crsMode === 'local' ? 'local' : opts.utmZone === 18 ? 'utm18N' : 'utm17N',
    cl: opts.closed === false ? 0 : 1,
    bm: 'satellite',
    p: opts.points.map((pt) => {
      const row: Array<string | number> = [
        String(pt.idLabel || pt.num),
        Number(pt.e.toFixed(4)),
        Number(pt.n.toFixed(4))
      ];
      const z = Number(pt.z) || 0;
      const d = (pt.desc || '').trim();
      if (z !== 0 || d) row.push(Number(z.toFixed(3)));
      if (d) row.push(d);
      return row;
    })
  };

  const jsonStr = JSON.stringify(compact);
  const utf8 = new TextEncoder().encode(jsonStr);
  const compressed = await compressBytes(utf8);
  const token =
    compressed && compressed.length < utf8.length
      ? 'z.' + bytesToBase64Url(compressed)
      : 'j.' + bytesToBase64Url(utf8);

  const isLocal =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  const baseUrl = isLocal
    ? 'http://localhost:8765/'
    : 'https://calculos.ricardosanjur.com/';

  return `${baseUrl}#p=${token}`;
}
