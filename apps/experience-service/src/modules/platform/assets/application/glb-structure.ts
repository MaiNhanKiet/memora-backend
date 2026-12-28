import type { ReadGlbStructureResponse } from '@app/contracts';
import type { StoredRange } from './asset-storage.port';

const MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a; // "JSON"
/** File header (12 bytes) and the header of the first chunk (8 bytes). */
const PREFIX_BYTES = 20;
/** Enough for the whole JSON chunk of a normal ring, so one request is the usual case. */
const FIRST_READ_BYTES = 64 * 1024;
const JSON_MAX_BYTES = 2 * 1024 * 1024;

/**
 * Node names of a GLB: only its header and JSON chunk are read, never the meshes.
 * Undefined: the object does not exist.
 */
export async function readGlbNodeNames(
  read: (start: number, end: number) => Promise<StoredRange | undefined>,
): Promise<ReadGlbStructureResponse | undefined> {
  const first = await read(0, FIRST_READ_BYTES - 1);
  if (first === undefined) return undefined;
  const { bytes, objectSize } = first;
  if (bytes.length < PREFIX_BYTES) return { problem: 'NOT_GLB' };

  const header = new DataView(bytes.buffer, bytes.byteOffset, PREFIX_BYTES);
  if (header.getUint32(0, true) !== MAGIC || header.getUint32(4, true) !== 2) {
    return { problem: 'NOT_GLB' };
  }
  const jsonEnd = PREFIX_BYTES + header.getUint32(12, true);
  if (
    header.getUint32(8, true) !== objectSize ||
    header.getUint32(16, true) !== CHUNK_JSON ||
    jsonEnd > objectSize
  ) {
    return { problem: 'CORRUPT' };
  }
  if (jsonEnd > JSON_MAX_BYTES) return { problem: 'TOO_LARGE' };

  let json = bytes.subarray(PREFIX_BYTES, jsonEnd);
  if (jsonEnd > bytes.length) {
    const rest = await read(bytes.length, jsonEnd - 1);
    if (rest === undefined) return undefined;
    json = Buffer.concat([json, rest.bytes]);
  }
  const nodeNames = parseNodeNames(json);
  return nodeNames === undefined ? { problem: 'CORRUPT' } : { nodeNames };
}

function parseNodeNames(json: Uint8Array): string[] | undefined {
  try {
    const { nodes = [] } = JSON.parse(new TextDecoder().decode(json)) as {
      nodes?: { name?: unknown }[];
    };
    return nodes.flatMap(({ name }) => (typeof name === 'string' ? name : []));
  } catch {
    return undefined;
  }
}
