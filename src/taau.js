// Adapted from three.js r188 examples/jsm/tsl/display/TAAUNode.js (MIT, three.js authors).
// Changed: what it does with the past is our own (src/smooth.js). Here stands what is round it: the shaking of the lens, the two pictures that change places, and the depth of the last picture.
import {
  HalfFloatType,
  Vector2,
  RenderTarget,
  RendererUtils,
  QuadMesh,
  NodeMaterial,
  Node,
  NodeUpdateType,
  Matrix4,
} from 'three/webgpu';
import { uniform, uv, texture, context, velocity, convertToTexture, passTexture, OnBeforeRenderPipeline, OnAfterRenderPipeline } from 'three/tsl';
import { haltonSequence } from 'three/addons/math/Halton.js';
import { Reprojection } from 'three/addons/utils/Reprojection.js';
import { Squares } from './smooth.js';
import { Plain } from './smooth-plain.js';

const _quadMesh = /*@__PURE__*/ new QuadMesh();
const _size = /*@__PURE__*/ new Vector2();
const _jitterMatrix = /*@__PURE__*/ new Matrix4();

let _rendererState;

/** How much the light changed from one picture to the next, 0..1: the sky's by itself, for in the shade there is no other, the sun's beside both. */
export const changed = ([sunWas, skyWas], [sun, sky]) => {
  const most = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i]))), shade = Math.max(...skyWas, ...sky, 1e-9);
  return Math.max(most(skyWas, sky) / shade, most(sunWas, sun) / (shade + Math.max(...sunWas, ...sun)));
};

/**
 * A special node that performs Temporal Anti-Aliasing Upscaling (TAAU).
 *
 * Like TRAA, the node accumulates jittered samples over multiple frames and
 * reprojects history with motion vectors. Unlike TRAA, the input buffers
 * (beauty, depth, velocity) are expected to be rendered at a lower resolution
 * than the renderer's drawing buffer — typically by lowering the upstream
 * pass's resolution via {@link PassNode#setResolutionScale} — and the resolve
 * pass (src/smooth.js) puts the past right by them.
 *
 * References:
 * - Karis, "High Quality Temporal Supersampling", SIGGRAPH 2014, {@link https://advances.realtimerendering.com/s2014/}
 * - Riley/Arcila, FidelityFX Super Resolution 2, GDC 2022, {@link https://gpuopen.com/download/GDC_FidelityFX_Super_Resolution_2_0.pdf}
 *
 * Note: the scene is painted with four samples a point, and they are never averaged: see src/looks.js.
 *
 * @augments Node
 * @three_import import { taau } from 'three/addons/tsl/display/TAAUNode.js';
 */
class TAAUNode extends Node {
  static get type() {
    return 'TAAUNode';
  }

  /**
   * Constructs a new TAAU node.
   *
   * @param {TextureNode} beautyNode - The texture node that represents the input of the effect.
   * @param {TextureNode} depthNode - A node that represents the scene's depth.
   * @param {TextureNode} velocityNode - A node that represents the scene's velocity.
   * @param {Camera} camera - The camera the scene is rendered with.
   */
  grow = 1;
  /** Points of the ground that rest: they are not painted again in every picture (`resting` in src/terrain-view.js); what they showed before is still known here. */
  rests = { on: uniform(0), beat: uniform(0, 'int'), calm: uniform(0.12), smooth: uniform(0.04) }; // how uneven a place may be to be painted in every second picture, and in every fourth
  mayRest = true;
  plain = null; // { draw, six }: the smoothing as a phone's chip likes it (src/smooth-plain.js); set before the first picture
  shades = null; // the shade on the ground, as a texture (src/shades.js)
  looks = null; // the four looks a point has (src/looks.js); not needed where `plain`
  tune = [-0.5, 2, 4, 1]; // how steep the past is read; how narrow a point counts; how much is known at most; how far beyond its neighbours a place may lie, in spreads
  fades = 6; // how quickly what was seen of a place is forgotten while it grows, coming nearer
  young = 12; // four times the pictures that must be known of a dot before the curve that keeps everything reads it: over an edge just laid bare it draws combs
  lit = null; // () => the light of the sun and of the sky, two colours
  gone = 0; // how much of what was known is let go in this picture, 0..1
  edges = [0.5, 2.5]; // how far, in dots, two things must move apart before their border is treated as one, and from where on nothing beyond the neighbours is believed there
  doubt = [3, 5, 0.7, 0.004]; // from where to where a common error counts as a change, how much is forgotten then, and what is nothing

  constructor(beautyNode, depthNode, velocityNode, camera) {
    super('vec4');

    /**
     * This flag can be used for type testing.
     *
     * @type {boolean}
     * @readonly
     * @default true
     */
    this.isTAAUNode = true;

    /**
     * The `updateBeforeType` is set to `NodeUpdateType.FRAME` since the node renders
     * its effect once per frame in `updateBefore()`.
     *
     * @type {string}
     * @default 'frame'
     */
    this.updateBeforeType = NodeUpdateType.FRAME;

    /**
     * The texture node that represents the input of the effect.
     *
     * @type {TextureNode}
     */
    this.beautyNode = beautyNode;

    /**
     * A node that represents the scene's depth.
     *
     * @type {TextureNode}
     */
    this.depthNode = depthNode;

    /**
     * A node that represents the scene's velocity.
     *
     * @type {TextureNode}
     */
    this.velocityNode = velocityNode;

    /**
     * The camera the scene is rendered with.
     *
     * @type {Camera}
     */
    this.camera = camera;

    /**
     * When the difference between the current and previous depth goes above this threshold,
     * the history is considered invalid.
     *
     * @type {number}
     * @default 0.0005
     */
    this.depthThreshold = 0.0005;

    /**
     * The depth difference within the 3×3 neighborhood to consider a pixel as an edge.
     *
     * @type {number}
     * @default 0.001
     */
    this.edgeDepthDiff = 0.001;

    /**
     * The jitter index selects the current camera offset value.
     *
     * @private
     * @type {number}
     * @default 0
     */
    this._jitterIndex = 0;

    /**
     * A uniform node holding the current jitter offset in input-pixel
     * units. The shader needs this to know where each input sample was
     * actually rendered when computing per-tap reconstruction weights.
     *
     * @private
     * @type {UniformNode<vec2>}
     */
    this._jitterOffset = uniform(new Vector2());

    /**
     * The render target that represents the history of frame data.
     * Sized to the renderer's drawing buffer (the output resolution).
     *
     * @private
     * @type {?RenderTarget}
     */
    this._historyRenderTarget = new RenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType });
    this._historyRenderTarget.texture.name = 'TAAU / History';

    /**
     * The render target for the resolve. Sized to the renderer's drawing
     * buffer (the output resolution).
     *
     * @private
     * @type {?RenderTarget}
     */
    this._resolveRenderTarget = new RenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType });
    this._resolveRenderTarget.texture.name = 'TAAU / Resolve';
    this._historyRenderTarget.texture.isStorageTexture = this._resolveRenderTarget.texture.isStorageTexture = true; // it writes to them

    /**
     * Material used to seed the history render target on resize. It
     * performs a bilinear upscale of the current beauty buffer into the
     * output-sized history target so that the first frames after a
     * resize do not fade in from black.
     *
     * @private
     * @type {NodeMaterial}
     */
    this._seedMaterial = new NodeMaterial();
    this._seedMaterial.name = 'TAAU.seed';

    /**
     * The result of the effect is represented as a separate texture node.
     *
     * @private
     * @type {PassTextureNode}
     */
    this._textureNode = passTexture(this, this._resolveRenderTarget.texture);

    /**
     * Used to save the original/unjittered projection matrix.
     *
     * @private
     * @type {Matrix4}
     */
    this._originalProjectionMatrix = new Matrix4();

    /**
     * Whether the jitter is currently applied to the camera.
     *
     * @private
     * @type {boolean}
     * @default false
     */
    this._viewOffsetEnabled = false;

    /**
     * A uniform node holding the camera's near and far.
     *
     * @private
     * @type {UniformNode<vec2>}
     */
    this._cameraNearFar = uniform(new Vector2());

    /**
     * A texture node for the history.
     *
     * @private
     * @type {TextureNode}
     */
    this._historyTextureNode = texture(this._historyRenderTarget.texture);

    /**
     * Maps the current frame to the previous one.
     *
     * @private
     * @type {Reprojection}
     */
    this._reprojection = new Reprojection(depthNode, velocityNode, camera);
    this._reprojection.previousDepthNode.value.name = 'TAAU / Previous Depth';
  }

  /**
   * Returns the result of the effect as a texture node.
   *
   * @return {PassTextureNode} A texture node that represents the result of the effect.
   */
  getTextureNode() {
    return this._textureNode;
  }

  /**
   * Sets the output size of the effect (history and resolve targets). The
   * previous-depth texture is sized independently in `updateBefore()` to
   * track the scene's current depth texture.
   *
   * @param {number} outputWidth - The output width (drawing buffer width).
   * @param {number} outputHeight - The output height (drawing buffer height).
   */
  setSize(outputWidth, outputHeight) {
    this._historyRenderTarget.setSize(outputWidth, outputHeight);
    this._resolveRenderTarget.setSize(outputWidth, outputHeight);
  }

  /**
   * Applies the TAAU's current jitter to the projection matrix of the
   * scene's camera. The jitter is shrunk to one *output* pixel (rather than one
   * input pixel) so that the halton sequence gradually fills the output
   * sub-pixel grid over multiple frames.
   *
   * @param {number} inputWidth - The width of the input buffers the camera renders into.
   * @param {number} inputHeight - The height of the input buffers the camera renders into.
   */
  setViewOffset(inputWidth, inputHeight) {
    // save original/unjittered projection matrix for velocity pass

    this._originalProjectionMatrix.copy(this.camera.projectionMatrix);
    this._viewOffsetEnabled = true;

    velocity.setProjectionMatrix(this._originalProjectionMatrix);

    // The jitter range must span one output pixel (not one input pixel),
    // so we shrink the input-pixel-unit offset by the ratio of input to
    // output resolution.

    // Each quarter of the resting points has to see all 32 places of the jitter, so each walks through the row for itself; 13 apart, four pictures in a row still look at four quite different places.
    const beat = this._jitterIndex & 3, haltonOffset = _haltonOffsets[((this._jitterIndex >> 2) + beat * 13) % 32];
    this.rests.beat.value = beat;
    if (this._was !== inputWidth * 1e5 + inputHeight) (this._was = inputWidth * 1e5 + inputHeight), (this._awake = 3); // a new size: nothing is known yet
    // The light itself changed (another weather, a long picture while it glides, somebody set down elsewhere): a point that rested, or lay at an edge, kept the old one for some pictures, and a
    // far slope stood full of little squares. So nobody rests then, and the more it changed the more of what was known is let go.
    const lit = this.lit?.().map(c => c.toArray()), step = lit && this._lit ? changed(this._lit, lit) : 0;
    this._lit = lit;
    if (step > 0.01) this._awake = 3;
    this.gone = Math.min(1, Math.max(0, (step - 0.02) / 0.06));
    this.rests.on.value = this.mayRest && this._awake <= 0 ? 1 : 0;
    this._awake--;
    const jitterX = haltonOffset[0] - 0.5;
    const jitterY = haltonOffset[1] - 0.5;

    this._jitterOffset.value.set(jitterX, jitterY);

    this.camera.projectionMatrix.premultiply(
      _jitterMatrix.makeTranslation((-2 * jitterX) / inputWidth, (2 * jitterY) / inputHeight, 0),
    );

    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }

  /**
   * Restores the original projection matrix of the scene's camera.
   */
  clearViewOffset() {
    if (this._viewOffsetEnabled === false) return;

    this._viewOffsetEnabled = false;

    this.camera.projectionMatrix.copy(this._originalProjectionMatrix);
    this.camera.projectionMatrixInverse.copy(this._originalProjectionMatrix).invert();

    velocity.setProjectionMatrix(null);

    // update jitter index

    this._jitterIndex++;
    this._jitterIndex = this._jitterIndex % 128;
  }

  /**
   * This method is used to render the effect once per frame.
   *
   * @param {NodeFrame} frame - The current node frame.
   */
  updateBefore(frame) {
    const { renderer } = frame;

    this._cameraNearFar.value.set(this.camera.near, this.camera.far);

    // the output dimensions are derived from the renderer's drawing buffer

    const drawingBufferSize = renderer.getDrawingBufferSize(_size);
    // grow: a lens that enlarges the middle of the picture afterwards needs more pixels than the screen has (src/replay/lens.js)
    const outputWidth = Math.round(drawingBufferSize.width * this.grow);
    const outputHeight = Math.round(drawingBufferSize.height * this.grow);

    //

    _rendererState = RendererUtils.resetRendererState(renderer, _rendererState);

    //

    // Another sharpness of the scene is no new beginning: the past is kept in dots of the screen, and only those count here.
    const needsRestart = this._historyRenderTarget.width !== outputWidth || this._historyRenderTarget.height !== outputHeight;

    this.setSize(outputWidth, outputHeight);

    // swap history and resolve

    const historyRenderTarget = this._historyRenderTarget;
    this._historyRenderTarget = this._resolveRenderTarget;
    this._resolveRenderTarget = historyRenderTarget;

    this._historyTextureNode.value = this._historyRenderTarget.texture;
    this._textureNode.value = this._resolveRenderTarget.texture;

    // every time the dimensions change we need fresh history data

    if (needsRestart === true) {
      // Seed the history with a bilinear upscale of the current beauty
      // buffer. Without this the first frames after a resize fade in
      // from black because the history target was cleared. The seed
      // material is a quad pass that samples beauty at output UVs, so
      // it produces an output-sized image regardless of the input size.

      renderer.setRenderTarget(this._historyRenderTarget);
      _quadMesh.material = this._seedMaterial;
      _quadMesh.name = 'TAAU / Seed';
      _quadMesh.render(renderer);
      renderer.setRenderTarget(null);
    }

    // resolve

    (this._squares ??= Object.assign(new Squares(renderer), { plain: this.plain && new Plain(renderer.backend.device, this.plain) })).run(this);

    // store the depth and camera matrices for the next frame

    this._reprojection.update(renderer);

    // restore

    RendererUtils.restoreRendererState(renderer, _rendererState);
    this.then?.(); // the picture and its depth are done
  }

  /**
   * This method is used to setup the effect's render targets and TSL code.
   *
   * @param {NodeBuilder} builder - The current node builder.
   * @return {PassTextureNode}
   */
  setup(builder) {
    this.depthNode.build(builder);
    this.velocityNode.build(builder);
    this.beautyNode.build(builder);

    if (builder.renderPipeline && !builder.context.renderPipelineState.viewOffsetOwner) {
      builder.context.renderPipelineState.viewOffsetOwner = this;

      OnBeforeRenderPipeline(() => {
        const beautyRenderTarget = this.beautyNode.isRTTNode
          ? this.beautyNode.renderTarget
          : this.beautyNode.passNode.renderTarget;

        const inputWidth = beautyRenderTarget.texture.width;
        const inputHeight = beautyRenderTarget.texture.height;

        this.setViewOffset(inputWidth, inputHeight);
      });

      OnAfterRenderPipeline(() => {
        this.clearViewOffset();
      });
    }

    // materials

    const sharedContext = context(builder.getSharedContext());

    this._seedMaterial.contextNode = sharedContext;
    this._seedMaterial.fragmentNode = this.beautyNode.sample(uv());

    return this._textureNode;
  }

  /**
   * Frees internal resources. This method should be called
   * when the effect is no longer required.
   */
  dispose() {
    super.dispose();

    this._historyRenderTarget.dispose();
    this._resolveRenderTarget.dispose();

    this._reprojection.dispose();

    this._seedMaterial.dispose();
  }
}

export default TAAUNode;

const _haltonOffsets = /*@__PURE__*/ haltonSequence(2, 3, 32);

/**
 * TSL function for creating a TAAU node for Temporal Anti-Aliasing Upscaling.
 *
 * @tsl
 * @function
 * @param {TextureNode} beautyNode - The texture node that represents the input of the effect.
 * @param {TextureNode} depthNode - A node that represents the scene's depth.
 * @param {TextureNode} velocityNode - A node that represents the scene's velocity.
 * @param {Camera} camera - The camera the scene is rendered with.
 * @returns {TAAUNode}
 */
export const taau = (beautyNode, depthNode, velocityNode, camera) =>
  new TAAUNode(convertToTexture(beautyNode), depthNode, velocityNode, camera);
