// The browser keeps a second copy of everything that is on its way to the graphics chip. Sent in one go, the mountain (some 700 MB) stays there twice, and
// that room is never given back. Sent in pieces of 4 MB, the same small room is used again and again: some 300 MB less for the page, 230 MB less on the chip.
const PIECE = 4 << 20,
  LARGE = 1 << 20;

/** From now on this device takes large maps and buffers in pieces. What arrives is the same, byte for byte. */
export function inSlices(device) {
  const { queue } = device,
    texture = queue.writeTexture.bind(queue),
    buffer = queue.writeBuffer.bind(queue),
    create = device.createBuffer.bind(device);
  queue.writeTexture = (to, data, layout, size) => {
    const [w, h = 1, d = 1] = size.width === undefined ? size : [size.width, size.height, size.depthOrArrayLayers],
      per = layout.bytesPerRow,
      bytes = ArrayBuffer.isView(data) ? data : new Uint8Array(data),
      start = bytes.byteOffset + (layout.offset ?? 0),
      end = bytes.byteOffset + bytes.byteLength;
    // Only plain pictures: a row of a packed format holds four lines.
    if (bytes.byteLength <= PIECE || d > 1 || !per || /^(bc|etc|eac|astc)/.test(to.texture.format)) return texture(to, data, layout, size);
    const [x = 0, y = 0, z = 0] = Array.isArray(to.origin) ? to.origin : [to.origin?.x, to.origin?.y, to.origin?.z],
      rows = Math.max(1, Math.floor(PIECE / per));
    for (let k = 0; k < h; k += rows) {
      const n = Math.min(rows, h - k),
        from = start + k * per;
      texture({ ...to, origin: [x, y + k, z] }, new Uint8Array(bytes.buffer, from, Math.min(n * per, end - from)), { bytesPerRow: per, rowsPerImage: n }, [w, n, 1]);
      queue.submit([]); // now it may let the piece go
    }
  };
  // three.js fills a new buffer through a window as large as the buffer. It gets a plain array instead, which is sent when it closes the window.
  device.createBuffer = o => {
    if (!o.mappedAtCreation || o.size < LARGE) return create(o);
    const b = create({ ...o, mappedAtCreation: false, usage: o.usage | GPUBufferUsage.COPY_DST });
    let room = new ArrayBuffer(o.size);
    b.getMappedRange = (offset = 0, size = o.size - offset) => {
      if (offset || size !== o.size) throw Error('slices.js hands out whole buffers only');
      return room;
    };
    b.unmap = () => {
      // A new buffer is all zeros already
      const words = new Uint32Array(room);
      if (words.some(v => v))
        for (let i = 0; i < o.size; i += PIECE) {
          buffer(b, i, room, i, Math.min(PIECE, o.size - i));
          queue.submit([]);
        }
      room = null;
      delete b.getMappedRange;
      delete b.unmap;
    };
    return b;
  };
}
