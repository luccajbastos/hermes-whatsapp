// Generates the extension icons: green circle with a white speech dot.
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };

function png(size) {
  const rows = [];
  const r = size / 2, cx = r, cy = r;
  for (let y = 0; y < size; y++) {
    const row = [0];
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const a = Math.max(0, Math.min(1, r - d));
      const inner = Math.hypot(x + 0.5 - cx, y + 0.5 - cy * 0.95) < r * 0.42;
      const hBar = Math.abs(y + 0.5 - cy) < size * 0.06 && Math.abs(x + 0.5 - cx) < r * 0.28;
      const vBar = (Math.abs(x + 0.5 - (cx - r * 0.22)) < size * 0.06 || Math.abs(x + 0.5 - (cx + r * 0.22)) < size * 0.06) && Math.abs(y + 0.5 - cy) < r * 0.36;
      const white = inner && (hBar || vBar);
      const [R, G, B] = white ? [255, 255, 255] : [0, 168, 132];
      row.push(R, G, B, Math.round(a * 255));
    }
    rows.push(Buffer.from(row));
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]);
}
for (const [dir, sizes] of [["ext/icons", [16, 48, 128]], ["pwa/icons", [192, 512]]]) {
  for (const s of sizes) writeFileSync(`${dir}/${s}.png`, png(s));
}
console.log("icons ok");
