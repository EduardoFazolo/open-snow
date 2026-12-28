// three.js asks every thing it draws, in every drawing step, whether anything about it has changed: 150 things with some 25 maps and numbers each, about 5000 questions a picture, and nearly
// every answer is no. Here the same questions are asked in a shorter way. What is drawn stays the same to the letter, and whatever has changed goes the way three.js wrote it.
// It leans on the inside of version 188. With any other version nothing is touched: then look at each part again.
import { DynamicDrawUsage, REVISION, TextureNode } from 'three/webgpu';

export const plainMaps = REVISION === '188';
// A map can be shifted, turned and repeated, so every thing gets a matrix for each of its maps, worked out anew and compared for every picture: 1500 of them, all "leave it as it is".
// Nothing in the game shifts a map (tests/lean.test.js watches that), so no program asks for them. Must stand before the first program is written.
if (plainMaps) Object.defineProperty(TextureNode.prototype, 'updateMatrix', { get: () => false, configurable: true });

/** The bind groups: which maps, samplers and numbers belong to a thing. */
export function leanBindings(bindings) {
  const whole = bindings._update.bind(bindings),
    { backend, attributes } = bindings,
    /** Has this map or its sampler changed since the last look? Looks without marking it as seen. A map the chip writes itself may also wait for its smaller copies. */
    changed = b => {
      const t = b.texture;
      return t !== b.textureNode?.value || b.version !== t.version || (b.isSampledTexture && t.isStorageTexture && t.mipmapsAutoUpdate && (b.store || (bindings.get(t).needsMipmap === true && bindings.textures.needsMipmaps(t))));
    },
    /** The same for a list on the chip. `looked`: its version when it last went the long way. */
    listChanged = b => {
      const a = b.attribute;
      return a !== b.looked?.a || a.version !== b.looked.version || a.usage === DynamicDrawUsage || attributes.get(a).generation !== b.looked.generation;
    },
    long = (group, all) => {
      whole(group, all);
      for (const b of group.bindings) if (b.isStorageBuffer) b.looked = { a: b.attribute, version: b.attribute.version, generation: attributes.get(b.attribute).generation };
    };
  bindings._update = (group, all) => {
    const list = group.bindings,
      one = (group.one ??= list.length && list.every(b => b.groupNode === list[0].groupNode) ? list[0].groupNode : false);
    if (!one) return whole(group, all);
    if (one.updateType !== 'object') {
      // What a whole step shares is looked at once in that step.
      if (group.seen === one.version) return;
      group.seen = one.version;
      return whole(group, all);
    }
    for (const b of list) {
      if (b.isUniformBuffer) continue;
      if (b.isSampler ? changed(b) : b.isStorageBuffer ? listChanged(b) : true) return long(group, all); // a map counts as a sampler too
    }
    for (const b of list)
      if (b.isUniformBuffer) {
        if (b.update()) backend.updateBinding(b);
        if (b.updateRanges.length > 0) b.clearUpdateRanges();
      }
  };
}

/** Numbers that are set once a step or once a picture remember themselves when that was, instead of being looked up in a list for every thing. */
export function leanNumbers(frame) {
  const whole = frame.updateNode.bind(frame);
  frame.updateNode = node => {
    const type = node.getUpdateType(frame);
    if (type === 'object') return void node.update(frame);
    if ((type !== 'render' && type !== 'frame') || node.updateReference(frame) !== node) return whole(node);
    const now = type === 'render' ? frame.renderId : frame.frameId;
    if (node.setAt === now) return;
    if (node.update(frame) !== false) node.setAt = now;
  };
}

/** Where each of many like things stood a picture ago: three.js copies that list in every picture (thousands of poles). Only one that has changed needs it. */
export function leanCopies(nodes) {
  nodes.updateAfter = thing => {
    const { object } = thing,
      m = object.isInstancedMesh && object.instanceMatrix;
    for (const node of thing.getNodeBuilderState().updateAfterNodes) {
      if (m && node.eventType === 'afterObject') {
        const was = (node.copied ??= new WeakMap()).get(object);
        if (was?.m === m && was.version === m.version) continue;
        node.copied.set(object, { m, version: m.version });
      }
      nodes.getNodeFrameForRender(thing).updateAfterNode(node);
    }
  };
}

export function lean(renderer) {
  if (!plainMaps) return;
  leanBindings(renderer._bindings);
  leanNumbers(renderer._nodes.nodeFrame);
  leanCopies(renderer._nodes);
}
