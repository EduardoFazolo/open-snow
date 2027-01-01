import { RenderTarget } from 'three/webgpu';

// The headset receives the final, already tone-mapped picture. The scene, its four looks,
// smoothing, snow in the air and glare stay on the game's own WebGPU device throughout.
// scale: dots of the glass, of those the headset would like to have.
export function display(renderer, session, gpu, scale = 1) {
  if (gpu && globalThis.XRGPUBinding && (!session.enabledFeatures || session.enabledFeatures.includes('webgpu'))) {
    try { return native(renderer, session, scale); }
    catch (error) {
      if (session.enabledFeatures?.includes('webgpu')) throw error;
    }
  }
  return copied(renderer, session, scale);
}

function native(renderer, session, scaleFactor) {
  const { backend } = renderer;
  let binding, layer, missed = 0;
  const open = () => {
    binding = new XRGPUBinding(session, backend.device);
    layer = binding.createProjectionLayer({ colorFormat: binding.getPreferredColorFormat(), scaleFactor });
    session.updateRenderState({ layers: [layer] });
  };
  open();
  const target = new RenderTarget(1, 1, { depthBuffer: false });
  return {
    name: 'WebGPU',
    // A Quest that has slept, or whose owner stepped out of his room and back, may have no surface to give for a while, and then only a new layer helps.
    view(view) {
      try {
        const image = binding.getViewSubImage(layer, view);
        missed = 0;
        return image;
      } catch (error) {
        if (++missed > 90) throw error;
        if (missed % 30 === 2) open();
      }
    },
    draw(image, paint, over) {
      const { viewport, colorTexture } = image;
      target.setSize(colorTexture.width, colorTexture.height);
      target.viewport.set(viewport.x, viewport.y, viewport.width, viewport.height);
      backend.setXRRenderTargetTextures(target, colorTexture);
      const layer = image.getViewDescriptor().baseArrayLayer;
      try {
        for (const part of [paint, over]) {
          renderer.setRenderTarget(target, layer); // again for what lies over it: the passes of the game put the target back, but not which of its two layers
          part?.();
        }
      }
      finally { renderer.setRenderTarget(null); }
    },
    dispose() { target.dispose(); },
  };
}

// A WebGL session owns its framebuffer. Take the canvas while it still holds this eye,
// after the one submission of the game's drawing commands, before the other eye starts.
function copied(renderer, session, framebufferScaleFactor) {
  const screen = document.createElement('canvas');
  const gl = screen.getContext('webgl2', { xrCompatible: true, antialias: false, depth: false, alpha: false });
  if (!gl) throw Error('WebGL 2 is needed to show the game in this headset');
  const layer = new XRWebGLLayer(session, gl, { antialias: false, alpha: false, depth: false, stencil: false, framebufferScaleFactor });
  session.updateRenderState({ baseLayer: layer });
  const buffer = gl.createFramebuffer(), image = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0);
  let w = 0, h = 0;
  return {
    name: 'WebGL',
    view(view) { return { viewport: layer.getViewport(view) }; },
    draw({ viewport: { x, y, width, height } }, paint, over, dry) {
      paint();
      over?.();
      if (dry) return; // only asked for its programs: the canvas has no picture to copy
      renderer.backend.device.queue.submit([]);
      const canvas = renderer.domElement;
      if (w !== canvas.width || h !== canvas.height) {
        w = canvas.width; h = canvas.height;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, buffer);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, layer.framebuffer);
      gl.blitFramebuffer(0, h, w, 0, x, y, x + width, y + height, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    },
    dispose() {
      gl.deleteFramebuffer(buffer);
      gl.deleteTexture(image);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
