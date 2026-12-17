/**
 * Wrap the site's 64px RGBA PNG in a single-image ICO. Both the local
 * workbench server and Vercel serve this file at the browser's default path.
 */
export function workbenchFavicon(png: Buffer): Buffer {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2); // Icon, not cursor.
  header.writeUInt16LE(1, 4); // One directory entry.
  header.writeUInt8(png.readUInt32BE(16), 6);
  header.writeUInt8(png.readUInt32BE(20), 7);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(header.length, 18);
  return Buffer.concat([header, png]);
}
