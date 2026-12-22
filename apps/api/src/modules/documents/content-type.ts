/** Accepted uploads by their first bytes, never by the name or the browser's claim (prompt 9.4). */
const SIGNATURES: readonly { mime: string; magic: readonly number[] }[] = [
  { mime: 'application/pdf', magic: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { mime: 'image/png', magic: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: 'image/jpeg', magic: [0xff, 0xd8, 0xff] },
];

export function sniffMime(content: Buffer): string | undefined {
  return SIGNATURES.find(({ magic }) => magic.every((byte, index) => content[index] === byte))
    ?.mime;
}
