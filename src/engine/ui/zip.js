// ZIP and gzip both wrap a raw DEFLATE stream and use the same CRC-32.
export async function zip(entries, type) {
  const files = [], directory = [];
  let offset = 0, size = 0;
  for await (const { name: filename, file } of entries) {
    const name = new TextEncoder().encode(filename);
    const gzip = await new Response(file.stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
    const view = new DataView(gzip);
    if (view.getUint8(3) !== 0) throw new Error("Unsupported gzip header");
    const compressed = new Uint8Array(gzip, 10, gzip.byteLength - 18);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(10, 8, true);
    entry.setUint16(14, 33, true);
    entry.setUint32(16, view.getUint32(gzip.byteLength - 8, true), true);
    entry.setUint32(20, compressed.length, true);
    entry.setUint32(24, file.size, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    directory.push(entry, name);
    size += 46 + name.length;
    files.push(new Uint8Array([80, 75, 3, 4]), new Uint8Array(entry.buffer, 6, 26), name, compressed);
    offset += 30 + name.length + compressed.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, directory.length / 2, true);
  end.setUint16(10, directory.length / 2, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...files, ...directory, end], { type });
}
