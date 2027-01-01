import { RenderTarget } from 'three/webgpu';

// The headset receives the final, already tone-mapped picture. The scene, its four looks,
// smoothing, snow in the air and glare stay on the game's own WebGPU device throughout.
export function display(renderer, session, gpu) {
  if (gpu && globalThis.XRGPUBinding && (!session.enabledFeatures || session.enabledFeatures.includes('webgpu'))) {
    try { return native(renderer, session); }
    catch (error) {
      if (session.enabledFeatures?.includes('webgpu')) throw error;
    }
  }
  return copied(renderer, session);
}

function native(renderer, session) {
  const { backend } = renderer, binding = new XRGPUBinding(session, backend.device);
  const layer = binding.createProjectionLayer({ colorFormat: binding.getPreferredColorFormat() });
  session.updateRenderState({ layers: [layer] });
  const target = new RenderTarget(1, 1, { depthBuffer: false });
  return {
    layer,
    view(view) { return binding.getViewSubImage(layer, view); },
    draw(image, paint) {
      const { viewport, colorTexture } = image;
      target.setSize(colorTexture.width, colorTexture.height);
      target.viewport.set(viewport.x, viewport.y, viewport.width, viewport.height);
      backend.setXRRenderTargetTextures(target, colorTexture);
      renderer.setRenderTarget(target, image.getViewDescriptor().baseArrayLayer);
      try { paint(); }
      finally { renderer.setRenderTarget(null); }
    },
    dispose() { target.dispose(); },
  };
}

// A WebGL session owns its framebuffer. Take the canvas while it still holds this eye,
// after the one submission of the game's drawing commands, before the other eye starts.
function copied(renderer, session) {
  const screen = document.createElement('canvas');
  const gl = screen.getContext('webgl2', { xrCompatible: true, antialias: false, depth: false, alpha: false });
  if (!gl) throw Error('WebGL 2 is needed to show the game in this headset');
  const layer = new XRWebGLLayer(session, gl, { antialias: false, alpha: false, depth: false, stencil: false });
  session.updateRenderState({ baseLayer: layer });
  const buffer = gl.createFramebuffer(), image = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0);
  let w = 0, h = 0;
  return {
    layer,
    view(view) { return { viewport: layer.getViewport(view) }; },
    draw({ viewport: { x, y, width, height } }, paint) {
      paint();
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
