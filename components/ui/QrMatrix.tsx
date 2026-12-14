import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

interface QrMatrixProps {
  value: string;
  size?: number;
}

/**
 * Pure TypeScript ISO/IEC 18004 QR Code encoder (Byte mode, Error Correction Level L,
 * Versions 1–10, supports up to 271 UTF-8 bytes) — 100% offline, zero dependencies.
 * Readable by Android/iOS cameras, Google Lens, and Peak's built-in QR scanner.
 */
interface BlockGroup {
  count: number;
  dataCodewords: number;
}

interface VersionSpec {
  version: number;
  size: number;
  ecPerBlock: number;
  groups: BlockGroup[];
  alignCenters: number[];
}

const VERSIONS_L: VersionSpec[] = [
  { version: 1, size: 21, ecPerBlock: 7, groups: [{ count: 1, dataCodewords: 19 }], alignCenters: [] },
  { version: 2, size: 25, ecPerBlock: 10, groups: [{ count: 1, dataCodewords: 34 }], alignCenters: [6, 18] },
  { version: 3, size: 29, ecPerBlock: 15, groups: [{ count: 1, dataCodewords: 55 }], alignCenters: [6, 22] },
  { version: 4, size: 33, ecPerBlock: 20, groups: [{ count: 1, dataCodewords: 80 }], alignCenters: [6, 26] },
  { version: 5, size: 37, ecPerBlock: 26, groups: [{ count: 1, dataCodewords: 108 }], alignCenters: [6, 30] },
  { version: 6, size: 41, ecPerBlock: 18, groups: [{ count: 2, dataCodewords: 68 }], alignCenters: [6, 34] },
  { version: 7, size: 45, ecPerBlock: 20, groups: [{ count: 2, dataCodewords: 78 }], alignCenters: [6, 22, 38] },
  { version: 8, size: 49, ecPerBlock: 24, groups: [{ count: 2, dataCodewords: 97 }], alignCenters: [6, 24, 42] },
  { version: 9, size: 53, ecPerBlock: 30, groups: [{ count: 2, dataCodewords: 116 }], alignCenters: [6, 26, 46] },
  {
    version: 10,
    size: 57,
    ecPerBlock: 18,
    groups: [
      { count: 2, dataCodewords: 68 },
      { count: 2, dataCodewords: 69 },
    ],
    alignCenters: [6, 28, 50],
  },
];

// GF(256) log/exp tables with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

function utf8Bytes(str: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c < 0x80) {
      out.push(c);
    } else if (c < 0x800) {
      out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return out;
}

function totalDataCapacity(spec: VersionSpec): number {
  return spec.groups.reduce((sum, g) => sum + g.count * g.dataCodewords, 0);
}

function encodeDataAndInterleave(bytes: number[], spec: VersionSpec): Uint8Array {
  const totalData = totalDataCapacity(spec);
  // Versions 1–9 use 8-bit count indicator in Byte mode; Version 10+ uses 16-bit
  const countBits = spec.version >= 10 ? 16 : 8;
  const headerBytes = Math.ceil((4 + countBits) / 8);
  const maxPayload = totalData - headerBytes;
  const payload = bytes.length > maxPayload ? bytes.slice(0, maxPayload) : bytes;

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  pushBits(0b0100, 4);
  pushBits(payload.length, countBits);
  for (const b of payload) pushBits(b, 8);

  const maxBits = totalData * 8;
  const term = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = new Uint8Array(totalData);
  let idx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    codewords[idx++] = byte;
  }
  let padToggle = true;
  while (idx < totalData) {
    codewords[idx++] = padToggle ? 0xec : 0x11;
    padToggle = !padToggle;
  }

  // Split into RS blocks & interleave data + ECC codewords per ISO/IEC 18004
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  let offset = 0;
  let maxDataLen = 0;
  for (const g of spec.groups) {
    for (let i = 0; i < g.count; i++) {
      const blk = codewords.slice(offset, offset + g.dataCodewords);
      offset += g.dataCodewords;
      dataBlocks.push(blk);
      eccBlocks.push(rsComputeEcc(blk, spec.ecPerBlock));
      if (g.dataCodewords > maxDataLen) maxDataLen = g.dataCodewords;
    }
  }

  const interleaved: number[] = [];
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) interleaved.push(blk[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const blk of eccBlocks) {
      interleaved.push(blk[i]);
    }
  }
  return new Uint8Array(interleaved);
}

function formatInfoBits(ecLevelBits: number, mask: number): number {
  const data = (ecLevelBits << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function versionInfoBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | rem;
}

function maskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function penaltyScore(m: boolean[][], size: number): number {
  let score = 0;
  for (let r = 0; r < size; r++) {
    let run = 1;
    for (let c = 1; c < size; c++) {
      if (m[r][c] === m[r][c - 1]) run++;
      else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  }
  for (let c = 0; c < size; c++) {
    let run = 1;
    for (let r = 1; r < size; r++) {
      if (m[r][c] === m[r - 1][c]) run++;
      else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  }
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = m[r][c];
      if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
    }
  }
  return score;
}

export function buildQrMatrix(input: string): boolean[][] {
  const bytes = utf8Bytes(input || 'PEAK');
  const spec =
    VERSIONS_L.find((v) => {
      const header = v.version >= 10 ? 3 : 2;
      return bytes.length <= totalDataCapacity(v) - header;
    }) ?? VERSIONS_L[VERSIONS_L.length - 1];

  const allCodewords = encodeDataAndInterleave(bytes, spec);
  const n = spec.size;
  const base: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
  const reserved: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));

  const setModule = (r: number, c: number, val: boolean) => {
    if (r < 0 || r >= n || c < 0 || c >= n) return;
    base[r][c] = val;
    reserved[r][c] = true;
  };

  // Finder patterns + separators
  const placeFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const inFinder = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const edge = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setModule(r, c, inFinder && (edge || inner));
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Alignment patterns (versions >= 2)
  if (spec.alignCenters.length > 0) {
    for (const r0 of spec.alignCenters) {
      for (const c0 of spec.alignCenters) {
        if (reserved[r0][c0]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setModule(r0 + dr, c0 + dc, dist !== 1);
          }
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    if (!reserved[6][i]) setModule(6, i, i % 2 === 0);
    if (!reserved[i][6]) setModule(i, 6, i % 2 === 0);
  }

  // Dark module
  setModule(n - 8, 8, true);

  // Version info blocks (versions >= 7)
  if (spec.version >= 7) {
    const vBits = versionInfoBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = (i % 3) + n - 11;
      setModule(a, b, bit);
      setModule(b, a, bit);
    }
  }

  // Reserve format info slots
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) reserved[8][i] = true;
    if (!reserved[i][8]) reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][n - 1 - i] = true;
    reserved[n - 1 - i][8] = true;
  }

  // Place interleaved data + ECC bits in standard zigzag order
  const totalBits = allCodewords.length * 8;
  let bitIdx = 0;
  let upward = true;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (const dc of [0, -1]) {
        const c = col + dc;
        if (!reserved[r][c]) {
          let bit = false;
          if (bitIdx < totalBits) {
            const byte = allCodewords[bitIdx >>> 3];
            bit = ((byte >>> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx++;
          }
          base[r][c] = bit;
        }
      }
    }
    upward = !upward;
  }

  const applyFormat = (m: boolean[][], mask: number) => {
    const info = formatInfoBits(0b01, mask); // EC Level L = 01
    const getBit = (i: number) => ((info >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) m[8][i] = getBit(14 - i);
    m[8][7] = getBit(8);
    m[8][8] = getBit(7);
    m[7][8] = getBit(6);
    for (let i = 0; i <= 5; i++) m[5 - i][8] = getBit(5 - i);
    for (let i = 0; i < 8; i++) m[8][n - 1 - i] = getBit(i);
    for (let i = 0; i < 7; i++) m[n - 1 - i][8] = getBit(14 - i);
  };

  let bestMatrix = base;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = base.map((row, r) =>
      row.map((val, c) => (!reserved[r][c] && maskBit(mask, r, c) ? !val : val))
    );
    applyFormat(candidate, mask);
    const s = penaltyScore(candidate, n);
    if (s < bestScore) {
      bestScore = s;
      bestMatrix = candidate;
    }
  }
  return bestMatrix;
}

/**
 * Converts a QR boolean matrix into a single run-length-encoded SVG path string.
 * Reduces native SVG node count from ~400–1,600 <Rect> nodes down to exactly 1 <Path>.
 */
function matrixToSvgPath(matrix: boolean[][], size: number, quiet = 2): string {
  const n = matrix.length;
  const total = n + quiet * 2;
  const cell = size / total;
  const parts: string[] = [];
  for (let r = 0; r < n; r++) {
    const row = matrix[r];
    let c = 0;
    while (c < n) {
      if (!row[c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < n && row[c]) c++;
      const x = ((start + quiet) * cell).toFixed(2);
      const y = ((r + quiet) * cell).toFixed(2);
      const w = ((c - start) * cell + 0.06).toFixed(2);
      const h = (cell + 0.06).toFixed(2);
      parts.push(`M${x} ${y}h${w}v${h}h-${w}Z`);
    }
  }
  return parts.join('');
}

/** Generates a standalone inline SVG string of the real QR code for printable PDF receipts. */
export function buildQrSvgString(value: string, size = 96): string {
  const matrix = buildQrMatrix(value || 'PEAK');
  const d = matrixToSvgPath(matrix, size, 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="#FFFFFF"/><path d="${d}" fill="#09090B"/></svg>`;
}

export const QrMatrix: React.FC<QrMatrixProps> = React.memo(function QrMatrix({ value, size = 148 }) {
  const pathData = useMemo(() => matrixToSvgPath(buildQrMatrix(value || 'PEAK'), size, 2), [value, size]);

  return (
    <View style={[styles.frame, { width: size + 12, height: size + 12 }]}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Rect x={0} y={0} width={size} height={size} fill="#FFFFFF" />
        <Path d={pathData} fill="#000000" />
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  frame: {
    backgroundColor: '#FFFFFF',
    padding: 6,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
