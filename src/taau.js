// Adapted from three.js r188 examples/jsm/tsl/display/TAAUNode.js (MIT, three.js authors).
// Changed: the thin-feature lock is partial, so history that no longer matches fades within a few frames; what travels with the camera keeps its history.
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
import {
  float,
  Fn,
  If,
  texture,
  uniform,
  uv,
  vec2,
  vec4,
  luminance,
  convertToTexture,
  passTexture,
  velocity,
  ivec2,
  mix,
  context,
  OnBeforeRenderPipeline,
  OnAfterRenderPipeline,
  safeHalfFloat,
  projectionDepth,
  getViewPosition,
} from 'three/tsl';
import { clipAABB, flickerReduction, sampleCurrentDepth } from 'three/addons/tsl/utils/TAAUtils.js';
import { haltonSequence } from 'three/addons/math/Halton.js';
import { Reprojection } from 'three/addons/utils/Reprojection.js';
import { Squares } from './smooth.js';

// Reads the previous picture with a Catmull-Rom curve instead of a plain average. A plain average softens the image a little on
// every frame of movement, and forty frames later the mountains are gone.
const crispSample = (tex, at) => {
  const size = vec2(tex.size()),
    p = at.mul(size),
    c = p.sub(0.5).floor().add(0.5).toVar(),
    f = p.sub(c).toVar();
  const w0 = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5)),
    w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1),
    w2 = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5)),
    w3 = f.mul(f).mul(f.mul(0.5).sub(0.5));
  const mid = w1.add(w2).toVar(),
    a = c.sub(1).div(size).toVar(),
    b = c.add(w2.div(mid)).div(size).toVar(),
    d = c.add(2).div(size).toVar();
  const parts = [
    [b.x, a.y, mid.x.mul(w0.y)],
    [a.x, b.y, w0.x.mul(mid.y)],
    [b.x, b.y, mid.x.mul(mid.y)],
    [d.x, b.y, w3.x.mul(mid.y)],
    [b.x, d.y, mid.x.mul(w3.y)],
  ];
  let sum = vec4(0),
    all = float(0);
  for (const [x, y, w] of parts) {
    sum = sum.add(tex.sample(vec2(x, y)).mul(w));
    all = all.add(w);
  }
  return sum.div(all).max(0);
};

const _quadMesh = /*@__PURE__*/ new QuadMesh();
const _size = /*@__PURE__*/ new Vector2();
const _jitterMatrix = /*@__PURE__*/ new Matrix4();

let _rendererState;

/**
 * A special node that performs Temporal Anti-Aliasing Upscaling (TAAU).
 *
 * Like TRAA, the node accumulates jittered samples over multiple frames and
 * reprojects history with motion vectors. Unlike TRAA, the input buffers
 * (beauty, depth, velocity) are expected to be rendered at a lower resolution
 * than the renderer's drawing buffer — typically by lowering the upstream
 * pass's resolution via {@link PassNode#setResolutionScale} — and the resolve
 * pass reconstructs an output-resolution image using a 9-tap Lanczos2
 * filter over the jittered input samples. The result
 * is an alternative to FSR2/3 that does anti-aliasing and upscaling in a
 * single pass.
 *
 * References:
 * - Karis, "High Quality Temporal Supersampling", SIGGRAPH 2014, {@link https://advances.realtimerendering.com/s2014/}
 * - Riley/Arcila, FidelityFX Super Resolution 2, GDC 2022, {@link https://gpuopen.com/download/GDC_FidelityFX_Super_Resolution_2_0.pdf}
 *
 * Note: MSAA must be disabled when TAAU is in use.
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
  inSquares = !/[?&]squares=0/.test(globalThis.location?.search ?? ''); // src/smooth.js: the same sums, a good third quicker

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
     * The history becomes invalid as the pixel length of the velocity approaches this value.
     *
     * @type {number}
     * @default 128
     */
    this.maxVelocityLength = 480; // a turning camera must not throw away everything already learned

    /**
     * Baseline weight applied to the current frame in the resolve. Lower
     * values produce smoother results with longer accumulation but slower
     * convergence on disoccluded regions; the motion factor is added on
     * top, so fast-moving pixels still respond quickly.
     *
     * @type {number}
     * @default 0.025
     */
    this.currentFrameWeight = 0.05;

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
    this._historyRenderTarget.texture.isStorageTexture = this._resolveRenderTarget.texture.isStorageTexture = true; // src/smooth.js writes to them

    /**
     * Material used for the resolve step.
     *
     * @private
     * @type {NodeMaterial}
     */
    this._resolveMaterial = new NodeMaterial();
    this._resolveMaterial.name = 'TAAU.resolve';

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

    const needsRestart =
      this._reprojection.needsHistoryReset() ||
      this._historyRenderTarget.width !== outputWidth ||
      this._historyRenderTarget.height !== outputHeight;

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

    if (this.inSquares && !this._squares && Squares.can(renderer, this.camera)) this._squares = new Squares(renderer);
    if (!this.inSquares || !this._squares?.run(this)) {
      renderer.setRenderTarget(this._resolveRenderTarget);
      _quadMesh.material = this._resolveMaterial;
      _quadMesh.name = 'TAAU';
      _quadMesh.render(renderer);
      renderer.setRenderTarget(null);
    }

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

    const historyNode = this._historyTextureNode;

    // --- TAAU resolve ---
    //
    // For each output pixel, we map its position into input-pixel space,
    // find the closest jittered input sample, and reconstruct the current
    // color as a weighted sum of the 3×3 neighborhood around that sample.
    // The same samples supply the moments for variance clipping and the
    // color bounds for deringing.

    // The same sums stand in src/smooth.js, which is what usually runs: change both together.
    const resolve = Fn(() => {
      const uvNode = uv();
      const inputSize = this.beautyNode.size(); // ivec2
      const inputSizeF = vec2(inputSize);

      // output pixel center in input-pixel coordinates

      const pIn = uvNode.mul(inputSizeF);

      // the input sample at integer texel (m, n) was rendered at world
      // position (m + 0.5 + jitter). Solving for the closest tap gives:

      const closestTapF = pIn.sub(vec2(0.5).add(this._jitterOffset)).round();
      const closestTap = ivec2(closestTapF);

      // depth dilation around the closest input tap

      const currentDepth = sampleCurrentDepth(this.depthNode, closestTapF, this._cameraNearFar);
      const closestDepth = currentDepth.get('closestDepth');
      const closestPositionTexel = currentDepth.get('closestPositionTexel');
      const farthestDepth = currentDepth.get('farthestDepth');

      // reproject using the velocity sampled at the dilated depth tap

      const historyUV = this._reprojection.getHistoryUV(uvNode, closestPositionTexel).toConst();
      const previousDepth = this._reprojection.getPreviousDepth(historyUV, this._cameraNearFar);

      // history validity

      const isValidUV = historyUV.greaterThanEqual(0).all().and(historyUV.lessThanEqual(1).all());
      const isEdge = farthestDepth.sub(closestDepth).greaterThan(this.edgeDepthDiff);
      // The depth before is worked out for a world that stands still. The rider keeps pace with the camera instead: at 20 m/s that made him a third of a metre
      // wrong in every frame, and he never had any history: hard steps all along his outline. So a point is also the same one when it kept its distance to
      // the camera. A limb may come or go by 4 % of the distance in a frame, 16 cm at 4 m.
      // Only for what really moves by itself: its way across the picture differs from what the camera alone gives. Still snow and rock never keep a false past.
      // Asked only where the plain depth says no: that is a few pixels in a hundred.
      const rawBefore = this._reprojection.previousDepthNode.sample(historyUV).r.toVar();
      const isDisocclusion = closestDepth.sub(previousDepth).greaterThan(this.depthThreshold).toVar();
      If(isDisocclusion, () => {
        const texelUV = vec2(closestPositionTexel).add(0.5).div(inputSizeF);
        const depthNow = projectionDepth(this.depthNode.load(closestPositionTexel).r, this._cameraNearFar.x, this._cameraNearFar.y);
        const placeNow = this._reprojection.cameraWorldMatrix.mul(vec4(getViewPosition(texelUV, depthNow, this._reprojection.cameraProjectionMatrixInverse), 1));
        const placeWas = this._reprojection.previousCameraProjectionMatrix.mul(this._reprojection.previousCameraViewMatrix.mul(vec4(placeNow.xyz, 1)));
        const stillUV = placeWas.xy.div(placeWas.w).mul(vec2(0.5, -0.5)).add(0.5);
        const ownMotion = texelUV.sub(stillUV).sub(uvNode.sub(historyUV)).mul(inputSizeF).length().greaterThan(1.5);
        const depthKept = builder.renderer.reversedDepthBuffer ? rawBefore.oneMinus() : rawBefore;
        isDisocclusion.assign(ownMotion.not().or(closestDepth.sub(depthKept).greaterThan(closestDepth.oneMinus().mul(0.04).max(this.depthThreshold))));
      });
      const still = uvNode.sub(historyUV).mul(inputSizeF).length().lessThan(0.35);
      const hasValidHistory = isValidUV.and(isEdge.and(still).or(isDisocclusion.not()));

      // 9-tap Lanczos2 reconstruction and moment accumulation.

      let centerColor, centerLive;
      const sampleMin = vec4(6e4).toVar(), sampleMax = vec4(-6e4).toVar(), taps = float(0).toVar(); // only taps that were painted count
      const sumColor = vec4(0).toVar();
      const sumWeight = float(0).toVar();
      const moment1 = vec4(0).toVar();
      const moment2 = vec4(0).toVar();

      // size the kernel in output pixels while the history is valid (FSR 2)

      const kernelScale = hasValidHistory.select(vec2(historyNode.size()).div(inputSizeF).min(1.99), vec2(1)).toConst();

      const offsets = [
        [0, 0],
        [-1, -1],
        [0, -1],
        [1, -1],
        [-1, 0],
        [1, 0],
        [-1, 1],
        [0, 1],
        [1, 1],
      ];

      for (const [x, y] of offsets) {
        const tap = closestTap.add(ivec2(x, y));
        const tapCenter = vec2(tap).add(vec2(0.5).add(this._jitterOffset));
        const delta = pIn.sub(tapCenter).mul(kernelScale);
        const d2 = delta.dot(delta);

        // FSR 2's Lanczos2ApproxSq, factored as (1 - d²) (1 - d² / 4)³.
        const taper = d2.mul(0.25).oneMinus().max(0);
        const w0 = d2.oneMinus().mul(taper.pow2()).mul(taper);

        // Use safeHalfFloat() to prevent NaN, negative and infinite values from propagating.
        // The tap keeps its position for the weight, the read is clamped to the image.
        const raw = this.beautyNode.load(tap.clamp(ivec2(0), ivec2(inputSize).sub(1))).toVar(), live = raw.a.greaterThan(-0.5).toVar(), c = safeHalfFloat(raw).toVar(), w = live.select(w0, 0).toVar();

        if (x === 0 && y === 0) { centerColor = c; centerLive = live; }
        If(live, () => {
          sampleMin.assign(sampleMin.min(c));
          sampleMax.assign(sampleMax.max(c));
          sumColor.addAssign(c.mul(w));
          sumWeight.addAssign(w);
          moment1.addAssign(c);
          moment2.addAssign(c.pow2());
          taps.addAssign(1);
        });
      }

      // Negative lobes can cancel the central lobe. Fall back to the closest
      // sample for motion blending and bound ringing by the local color range.

      const hasCoverage = sumWeight.greaterThan(1e-5);
      const filtered = sumColor.div(sumWeight.max(1e-5)).clamp(sampleMin, sampleMax);
      const currentColor = hasCoverage.select(filtered, centerLive.select(centerColor, moment1.div(taps.max(1))));

      // variance clipping using the moments we just gathered

      const N = taps.max(1);
      const mean = moment1.div(N);
      const motionFactor = uvNode.sub(historyUV).mul(inputSizeF).length().div(this.maxVelocityLength).saturate();
      const varianceGamma = mix(0.5, 1, motionFactor.oneMinus().pow2());
      const variance = moment2.div(N).sub(mean.pow2()).max(0).sqrt().mul(varianceGamma);
      const minColor = mean.sub(variance);
      const maxColor = mean.add(variance);

      const historyColor = safeHalfFloat(crispSample(historyNode, historyUV));
      const clippedHistoryColor = clipAABB(mean.clamp(minColor, maxColor), historyColor, minColor, maxColor);

      // Current weight. Under TAAU a single input frame covers less of
      // the output grid, so the baseline current weight is lower than
      // in standard TRAA to give the accumulator more frames to fill
      // in sub-pixel detail. Motion still biases toward the current
      // frame to keep disoccluded and fast-moving pixels responsive.

      const currentLuma = luminance(currentColor.rgb);
      const meanLuma = luminance(mean.rgb).toConst();
      const thinFeature = currentLuma.sub(meanLuma).abs().div(meanLuma).smoothstep(0, 0.2);

      // Gate the lock by a two-sided depth change check. The
      // existing `isDisocclusion` is one-sided (only fires when
      // the scene moves farther), but new geometry appearing
      // closer also makes the history stale.
      const isDepthChanged = closestDepth.sub(previousDepth).abs().greaterThan(this.depthThreshold);
      const canLock = isValidUV.and(isDepthChanged.not());
      // Only a nearly still picture may keep unclipped history: in a turn the lock smears old rock over new.
      const moved = uvNode.sub(historyUV).mul(inputSizeF).length().toConst();
      const lock = canLock.select(thinFeature.mul(0.4).mul(moved.smoothstep(0.3, 3).oneMinus()), float(0));
      const lockedHistoryColor = mix(clippedHistoryColor, historyColor, lock);

      // Scale coverage by the pixel area ratio and reject nonpositive sums.

      const sampleWeight = hasCoverage.select(sumWeight.mul(kernelScale.x.mul(kernelScale.y)), 0);

      const currentWeight = sampleWeight.mul(this.currentFrameWeight).toVar();
      // In a turn each frame resamples the past again and softens it, so moving pixels lean on the new frame.
      currentWeight.assign(
        hasValidHistory.select(currentWeight.add(motionFactor.add(moved.smoothstep(1, 16).mul(0.2)).mul(centerLive.select(1, 0.35))).saturate(), 1), // a resting point leans less on its neighbours: the next picture paints it
      );

      // How much fine detail lies here, kept in the fourth number: only even places may rest (`resting` in src/terrain-view.js). Something thinner than a point shows up only now and then, so it is remembered for a while.
      const uneven = moment2.g.div(N).sub(mean.g.pow2()).max(0).sqrt().div(mean.g.max(1e-4)).min(4);
      const known = historyNode.load(ivec2(historyUV.mul(vec2(historyNode.size())))).a.max(0).mul(0.94);
      return vec4(flickerReduction(currentColor, lockedHistoryColor, currentWeight).rgb, hasValidHistory.select(uneven.max(known), uneven));
    });

    // materials

    const sharedContext = context(builder.getSharedContext());

    this._resolveMaterial.contextNode = sharedContext;
    this._resolveMaterial.fragmentNode = resolve();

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

    this._resolveMaterial.dispose();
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
