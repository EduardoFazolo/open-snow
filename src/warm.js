// Shader programs for the first pictures, made while the loading screen is still up. Drawn cold, the first frame asks for about a hundred of them, one after
// the other, and the page stands still until the last is done. three.js can make them side by side (compileAsync), but wants to be told for which scene, camera
// and target. The game itself knows best: one frame is rehearsed, with every "draw" turned into "get ready to draw exactly this".
const STUCK = 15000; // milliseconds without a single program finished: something is broken

// Some hide themselves in every picture while they have nothing to show, or count none: `userData.held` asks them to stay for the rehearsal.
const hold = o => {
    o.visible = o.userData.held = true;
    if (o.count === undefined) return;
    let own = o.count; // what it counts meanwhile
    Object.defineProperty(o, 'count', { get: () => own || 2, set: v => (own = v), configurable: true, enumerable: true });
    o.userData.held = () => own;
  },
  free = (o, seen) => {
    const { held } = o.userData;
    if (held) o.visible = seen;
    if (held?.call) Object.defineProperty(o, 'count', { value: held(), writable: true, configurable: true, enumerable: true });
    delete o.userData.held;
  };
export { hold, free };

/** Get ready to draw exactly this, in place of drawing it: its programs are made side by side. */
export function rehearse(renderer, scene, camera) {
  // compileAsync takes these two from the renderer, a real drawing takes them from the target: made for the wrong one, a program is made twice
  const { depth, stencil } = renderer,
    target = renderer.getRenderTarget();
  if (target) Object.assign(renderer, { depth: target.depthBuffer, stencil: target.stencilBuffer });
  // One material for a whole scene borrows the shape of each object only while it draws. The programs are made later, so it keeps it that long.
  const over = scene.overrideMaterial,
    shape = over?.positionNode;
  if (over) scene.traverse(o => o.material?.positionNode && (over.positionNode = o.material.positionNode));
  try {
    const job = renderer.compileAsync(scene, camera);
    return over ? job.finally(() => (over.positionNode = shape)) : job;
  } finally {
    Object.assign(renderer, { depth, stencil });
  }
}

/** Everything the title and the first seconds of riding need. When it fails in any way, what it made is thrown away and the game starts as it did without it.
    place: puts the camera where the first picture is taken from. kernels: objects whose own compute passes are wanted.
    hidden: things that are not in the first picture, but in one of the next. */
export async function warm(game, place, kernels, hidden) {
  const { renderer, terrain, resort, cam, aa } = game,
    was = cam.clone(),
    device = renderer.backend.device,
    makers = ['createRenderPipelineAsync', 'createComputePipelineAsync'],
    passes = kernels.flatMap(o => Object.values(o ?? {})).filter(v => v?.isComputeNode),
    used = new Set(passes),
    jobs = [];
  let timer, give, fault;
  const stuck = new Promise((_, no) => (give = no)),
    alive = () => {
      if (fault) return;
      clearTimeout(timer);
      timer = setTimeout(() => give(Error('the graphics chip does not answer')), STUCK);
    },
    failed = e => {
      fault ??= e;
      clearTimeout(timer);
      timer = setTimeout(give, 1000, e); // a second for what is under way
    },
    picture = () => new Promise(done => (requestAnimationFrame(done), setTimeout(done, 200))); // a page in the background gets no frames
  const work = async () => {
    place();
    resort.update(0, cam.position);
    resort.forest.develop(renderer); // drawn once and never again: not to be rehearsed
    await renderer.compileComputeAsync(passes);
    if (fault) return;
    const well = terrain.wellAt.value.clone();
    renderer.render = (scene, camera) => {
      try {
        scene.traverse(o => [scene.overrideMaterial ?? o.material].flat().forEach(m => m && used.add(m)));
        jobs.push(rehearse(renderer, scene, camera));
      } catch (e) {
        failed(e); // the frame round it goes on: it has things of the mountain in its hands and must put them back
      }
    };
    hidden = hidden.map(o => [o, o.visible]);
    for (const [o] of hidden) hold(o);
    game.frame();
    for (const o of hidden.splice(0)) free(...o);
    for (const job of jobs) await job; // some ask for more on the way
    delete renderer.render;
    if (fault) return;
    // What the rehearsal believes it has drawn, it draws now: hollows round trunks, the sun's pictures, the history of the smoothing.
    terrain.wellAt.value.copy(well);
    aa.setSize?.(1, 1);
    await picture();
    resort.castShadows(renderer, game.sky.key, cam.position, true);
    game.frame();
    await device.queue.onSubmittedWorkDone();
  };
  try {
    for (const k of makers) {
      const make = device[k];
      // three.js only prints it when one fails
      device[k] = d => {
        try {
          const made = make.call(device, d);
          made.then(alive, failed);
          return made;
        } catch (e) {
          failed(e);
          throw e;
        }
      };
    }
    alive();
    await Promise.race([work(), stuck]);
  } catch (e) {
    fault ??= e;
  }
  clearTimeout(timer);
  for (const k of makers) delete device[k];
  delete renderer.render;
  for (const o of hidden) Array.isArray(o) && free(...o);
  cam.position.copy(was.position); // no trace of the rehearsal: the eye measures the light from where the camera was
  cam.quaternion.copy(was.quaternion);
  cam.updateMatrixWorld();
  if (!fault) return true;
  console.warn('No warm start:', fault);
  for (const o of used) o.dispose(); // three.js forgets their programs, also the broken ones, and makes them anew when it draws
  terrain.wellAt.value.set(1e6, 1e6);
  aa.setSize?.(1, 1);
  resort.castShadows(renderer, game.sky.key, cam.position, true);
  return false;
}
