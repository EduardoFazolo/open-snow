// One picture is some twenty pieces of work for the graphics chip (snow maps, shadows, the scene, smoothing, what flies ...), and each used to be sent by itself. On Windows every
// sending costs Chrome's graphics process about 0.4 ms, 10 of the 13 ms it had for a picture: it was what held the whole game up, not the chip (GTX 1070, tools/wobble/chrome.mjs).
// So the pieces wait here and go together, at the latest when the running piece of script ends (before that the browser never shows a picture),
// or when somebody says `queue.submit([])`: a finished picture does, so whoever reads it right afterwards finds it.
//
// The order must stay the same to the letter. Numbers written while pieces wait would overtake them: instead they are gathered and laid in between as copies on the chip itself.
// Whatever cannot wait (maps, large lists, throwing something away) first sends what is there. Reading back waits until the piece of work it asks about has gone.
const LARGE = 1 << 18,
  { COPY_SRC, COPY_DST } = globalThis.GPUBufferUsage ?? { COPY_SRC: 4, COPY_DST: 8 };

/** From now on this device is sent to as seldom as possible. most: so many pieces at a time and no more. A phone gives a sending about two seconds; whoever takes longer counts as hung, and the chip is taken
    away for good. The pictures of all trees from every side, 400 pieces at the start, take an M3 Pro a second and a half. */
export function oneSend(device, most = Infinity) {
  const { queue } = device,
    submit = queue.submit.bind(queue),
    write = queue.writeBuffer.bind(queue),
    lay = queue.writeTexture.bind(queue);
  let waiting = [], // pieces of work, in their order
    copies = null, // the piece that is being filled with copies
    room = new Uint8Array(1 << 20), // what is to be copied, and the same on the chip
    room4 = new Uint32Array(room.buffer),
    used = 0,
    store = null,
    asked = false,
    after = []; // who waits until it is sent
  const close = () => {
    if (copies) waiting.push(copies.finish());
    copies = null;
  };
  const send = () => {
    if (!waiting.length && !copies) return;
    close();
    const work = waiting;
    waiting = [];
    if (used) write(store, 0, room, 0, used);
    used = 0;
    submit(work);
    for (const go of after.splice(0)) go();
  };
  queue.submit = work => {
    if (!work.length) return waiting.length || copies ? send() : submit(work); // an empty sending says: now
    close();
    waiting.push(...work);
    if (waiting.length >= most) return send();
    if (asked) return;
    asked = true;
    queueMicrotask(() => {
      asked = false;
      send();
    });
  };
  queue.writeBuffer = (to, at, data, from = 0, size) => {
    const view = ArrayBuffer.isView(data),
      unit = view ? (data.BYTES_PER_ELEMENT ?? 1) : 1,
      bytes = size === undefined ? data.byteLength - from * unit : size * unit;
    if (!waiting.length || bytes > LARGE) {
      send();
      return write(to, at, data, from, size);
    }
    if (!bytes) return;
    if (!fits(bytes)) return write(to, at, data, from, size);
    room.set(new Uint8Array(view ? data.buffer : data, (view ? data.byteOffset : 0) + from * unit, bytes), used);
    copies.copyBufferToBuffer(store, used, to, at, bytes);
    used += bytes;
  };
  const fits = bytes => {
    if (used + bytes > room.length) send();
    if (!waiting.length) return false;
    store ??= device.createBuffer({ label: 'one send', size: room.length, usage: COPY_SRC | COPY_DST });
    copies ??= device.createCommandEncoder({ label: 'one send' });
    return true;
  };
  // Small pictures too: where the bones and all things that stand in rows are, written six times a picture. Each one was a sending of its own.
  queue.writeTexture = (to, data, layout, size) => {
    const [, h = 1, d = 1] = size.width === undefined ? size : [size.width, size.height, size.depthOrArrayLayers],
      per = layout.bytesPerRow,
      wide = Math.ceil(per / 256) * 256; // as long as a row has to be for such a copy
    if (!waiting.length || !per || d > 1 || wide * h > LARGE || /^(bc|etc|eac|astc|depth|stencil)/.test(to.texture.format)) {
      send();
      return lay(to, data, layout, size);
    }
    if (used % 16) used += 16 - (used % 16);
    if (!fits(wide * h)) return lay(to, data, layout, size);
    const view = ArrayBuffer.isView(data),
      from = (view ? data.byteOffset : 0) + (layout.offset ?? 0),
      bytes = Math.min(per * h, data.byteLength - (layout.offset ?? 0)),
      four = (from | per | bytes) % 4 ? 1 : 4; // four bytes at once where they lie so, and no window for each row: that was 25 KB of rubbish a picture
    const [into, all] = four > 1 ? [room4, new Uint32Array(view ? data.buffer : data, from, bytes / 4)] : [room, new Uint8Array(view ? data.buffer : data, from, bytes)],
      row = per / four;
    for (let y = 0, k = 0; y < h; y++) for (let o = (used + y * wide) / four, end = Math.min(k + row, all.length); k < end; ) into[o++] = all[k++];
    copies.copyBufferToTexture({ buffer: store, offset: used, bytesPerRow: wide }, to, size);
    used += wide * h;
  };
  const first = (o, name) => {
    const was = o[name];
    if (was) o[name] = function (...a) {
      send();
      return was.apply(this, a);
    };
  };
  for (const name of ['copyExternalImageToTexture', 'onSubmittedWorkDone']) first(queue, name);
  for (const [kind, ...names] of [['GPUBuffer', 'destroy'], ['GPUTexture', 'destroy'], ['GPUQuerySet', 'destroy'], ['GPUDevice', 'destroy']])
    if (globalThis[kind]) for (const name of names) first(globalThis[kind].prototype, name);
  const asks = globalThis.GPUBuffer?.prototype,
    map = asks?.mapAsync;
  if (map) asks.mapAsync = function (...a) {
    return waiting.length || copies ? new Promise(go => after.push(go)).then(() => map.apply(this, a)) : map.apply(this, a);
  };
}
