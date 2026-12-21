/**
 * Patches the EBML Info -> Duration element in a MediaRecorder-produced WebM Blob
 * so desktop players (Windows Media Player, VLC, QuickTime), browsers, and messaging
 * apps immediately show the true full video duration instead of 00:00 or ~00:04.
 *
 * Pure TypeScript, zero external dependencies.
 */

interface EbmlSection {
  name: string;
  id: number;
  data?: Uint8Array;
  sections?: EbmlSection[];
}

const SECTION_DEFS: Record<number, { name: string; type: 'Container' | 'Uint' | 'Float' | 'Binary' }> = {
  0x1a45dfa3: { name: 'EBML', type: 'Container' },
  0x18538067: { name: 'Segment', type: 'Container' },
  0x1549a966: { name: 'Info', type: 'Container' },
  0x2ad7b1: { name: 'TimecodeScale', type: 'Uint' },
  0x4489: { name: 'Duration', type: 'Float' },
};

function readVintLength(bytes: Uint8Array, offset: number): number {
  const first = bytes[offset];
  let mask = 0x80;
  let len = 1;
  while (len <= 8 && (first & mask) === 0) {
    mask >>= 1;
    len++;
  }
  return len;
}

function readEbmlId(bytes: Uint8Array, offset: number): { id: number; len: number } | null {
  if (offset >= bytes.length) return null;
  const len = readVintLength(bytes, offset);
  if (len > 4 || offset + len > bytes.length) return null;
  let id = 0;
  for (let i = 0; i < len; i++) {
    id = id * 256 + bytes[offset + i];
  }
  return { id, len };
}

function readEbmlSize(bytes: Uint8Array, offset: number): { size: number; len: number; unknown: boolean } | null {
  if (offset >= bytes.length) return null;
  const len = readVintLength(bytes, offset);
  if (offset + len > bytes.length) return null;
  const firstMask = (0xff >> len);
  let val = bytes[offset] & firstMask;
  let allOnes = val === firstMask;
  for (let i = 1; i < len; i++) {
    val = val * 256 + bytes[offset + i];
    if (bytes[offset + i] !== 0xff) allOnes = false;
  }
  return { size: val, len, unknown: allOnes };
}

function writeIdBytes(id: number): number[] {
  const out: number[] = [];
  let v = id;
  while (v > 0) {
    out.unshift(v & 0xff);
    v = Math.floor(v / 256);
  }
  return out;
}

function writeSizeBytes(size: number, fixedLen?: number): number[] {
  let len = fixedLen || 1;
  while (!fixedLen && size >= Math.pow(2, 7 * len) - 1 && len < 8) {
    len++;
  }
  const out = new Array(len).fill(0);
  let v = size;
  for (let i = len - 1; i >= 0; i--) {
    out[i] = v & 0xff;
    v = Math.floor(v / 256);
  }
  out[0] |= 1 << (8 - len);
  return out;
}

function encodeFloat64(num: number): Uint8Array {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, num, false);
  return new Uint8Array(buf);
}

function decodeUint(bytes: Uint8Array): number {
  let val = 0;
  for (let i = 0; i < bytes.length; i++) {
    val = val * 256 + bytes[i];
  }
  return val;
}

function buildDurationElement(durationTicks: number): Uint8Array {
  const idBytes = writeIdBytes(0x4489); // Duration
  const data = encodeFloat64(durationTicks);
  const sizeBytes = writeSizeBytes(data.length, 1); // 0x88
  const out = new Uint8Array(idBytes.length + sizeBytes.length + data.length);
  out.set(idBytes, 0);
  out.set(sizeBytes, idBytes.length);
  out.set(data, idBytes.length + sizeBytes.length);
  return out;
}

/**
 * Safely updates or injects the WebM Segment -> Info -> Duration metadata header.
 * For non-WebM blobs (e.g., MP4) or if the header cannot be parsed safely,
 * returns the original blob unchanged.
 */
export async function fixWebmDuration(blob: Blob, durationMs: number): Promise<Blob> {
  if (!blob || durationMs <= 0) return blob;
  const type = (blob.type || '').toLowerCase();
  if (type && !type.includes('webm')) return blob;

  try {
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 32) return blob;

    // Must start with EBML header ID (0x1A45DFA3)
    if (bytes[0] !== 0x1a || bytes[1] !== 0x45 || bytes[2] !== 0xdf || bytes[3] !== 0xa3) {
      return blob;
    }

    // Locate Segment container right after EBML header
    const ebmlSizeInfo = readEbmlSize(bytes, 4);
    if (!ebmlSizeInfo) return blob;
    const segOffset = 4 + ebmlSizeInfo.len + ebmlSizeInfo.size;
    const segIdInfo = readEbmlId(bytes, segOffset);
    if (!segIdInfo || segIdInfo.id !== 0x18538067) return blob;
    const segSizeInfo = readEbmlSize(bytes, segOffset + segIdInfo.len);
    if (!segSizeInfo) return blob;

    const segDataStart = segOffset + segIdInfo.len + segSizeInfo.len;
    const segSearchEnd = Math.min(bytes.length, segDataStart + 65536);

    // Find Info container (0x1549A966) near start of Segment
    let pos = segDataStart;
    while (pos < segSearchEnd) {
      const idInfo = readEbmlId(bytes, pos);
      if (!idInfo) break;
      const sizeInfo = readEbmlSize(bytes, pos + idInfo.len);
      if (!sizeInfo || sizeInfo.unknown) break;
      const childStart = pos + idInfo.len + sizeInfo.len;
      const childEnd = childStart + sizeInfo.size;

      if (idInfo.id === 0x1549a966 && childEnd <= bytes.length) {
        // Parse Info children to read TimecodeScale and look for existing Duration
        let ip = childStart;
        let timecodeScale = 1_000_000; // WebM default: 1ms per tick
        let durationOffset = -1;
        let durationSize = 0;
        let durationDataStart = -1;

        while (ip < childEnd) {
          const cid = readEbmlId(bytes, ip);
          if (!cid) break;
          const csize = readEbmlSize(bytes, ip + cid.len);
          if (!csize) break;
          const cdataStart = ip + cid.len + csize.len;
          const cend = cdataStart + csize.size;
          if (cend > childEnd) break;

          if (cid.id === 0x2ad7b1) {
            const parsed = decodeUint(bytes.subarray(cdataStart, cend));
            if (parsed > 0) timecodeScale = parsed;
          } else if (cid.id === 0x4489) {
            durationOffset = ip;
            durationSize = csize.size;
            durationDataStart = cdataStart;
          }
          ip = cend;
        }

        const durationTicks = (durationMs * 1_000_000) / timecodeScale;

        // Case A: Duration element already exists -> overwrite in-place if 4 or 8 bytes
        if (durationOffset !== -1 && (durationSize === 4 || durationSize === 8)) {
          const copy = new Uint8Array(buffer.slice(0));
          const view = new DataView(copy.buffer);
          if (durationSize === 8) {
            view.setFloat64(durationDataStart, durationTicks, false);
          } else {
            view.setFloat32(durationDataStart, durationTicks, false);
          }
          return new Blob([copy], { type: blob.type || 'video/webm' });
        }

        // Case B: Inject Duration element right at end of Info container
        // Only if Segment size is unknown (streaming WebM from MediaRecorder) OR we safely adjust Segment size
        if (segSizeInfo.unknown) {
          const durEl = buildDurationElement(durationTicks);
          const newInfoDataLen = sizeInfo.size + durEl.length;
          const infoHeaderLen = idInfo.len + sizeInfo.len;
          const newInfoSizeBytes = writeSizeBytes(newInfoDataLen);
          const newInfoIdBytes = writeIdBytes(0x1549a966);

          const beforeInfo = bytes.subarray(0, pos);
          const infoPayload = bytes.subarray(childStart, childEnd);
          const afterInfo = bytes.subarray(childEnd);

          const merged = new Uint8Array(
            beforeInfo.length +
              newInfoIdBytes.length +
              newInfoSizeBytes.length +
              infoPayload.length +
              durEl.length +
              afterInfo.length
          );
          let cursor = 0;
          merged.set(beforeInfo, cursor);
          cursor += beforeInfo.length;
          merged.set(newInfoIdBytes, cursor);
          cursor += newInfoIdBytes.length;
          merged.set(newInfoSizeBytes, cursor);
          cursor += newInfoSizeBytes.length;
          merged.set(infoPayload, cursor);
          cursor += infoPayload.length;
          merged.set(durEl, cursor);
          cursor += durEl.length;
          merged.set(afterInfo, cursor);

          void infoHeaderLen;
          return new Blob([merged], { type: blob.type || 'video/webm' });
        }

        // Fallback if known Segment size and no Duration slot: avoid corrupting Cluster offsets
        return blob;
      }

      pos = childEnd;
    }
  } catch {
    return blob;
  }

  void SECTION_DEFS;
  return blob;
}
