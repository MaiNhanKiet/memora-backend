const MAGIC = 0x46546c67; // "glTF"
const HEADER_BYTES = 12;

/** A complete binary glTF 2.0 file, by its header. */
export function isGlb(file: Buffer): boolean {
  return (
    file.length > HEADER_BYTES &&
    file.readUInt32LE(0) === MAGIC &&
    file.readUInt32LE(4) === 2 &&
    file.readUInt32LE(8) === file.length
  );
}
