import { mountain } from '../mountain.js';
import { sample } from './format.js';
import { long } from './long.js';
import { handheld } from '../graphics.js';
import { SnowAhead } from './snow-ahead.js';
import { Choice } from './choice.js';
import { everyday } from '../snow/everyday.js';
import { saveRidden, ridden, loadRide, listRides, exportRide, importRide } from './store.js';
const REST = 100; // ms the pointer stays on a film before it is loaded: who only crosses the list loads nothing
const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
const css = `
#ui .off *{pointer-events:none!important}
#library{position:absolute;inset:0;background:rgba(9,22,41,.56);pointer-events:auto;display:grid;align-content:center;justify-content:center}
#library section{width:min(38rem,90vw);max-height:85vh;overflow:auto;background:rgba(14,30,49,.93);border-radius:5px;padding:1.6rem;box-sizing:border-box}
#library h2{font-size:1.35rem;font-weight:500;margin:1.2em 0 .3em}
#library .row,#library form,#library footer,#transport{display:flex;align-items:center;gap:.6em}
#library .row{border-top:1px solid #ffffff30;padding:.45em 0}
#library .row button:first-child{flex:1;text-align:left;overflow-wrap:anywhere;padding-left:0}
#library button,#transport button{margin:0;padding:.55em .8em}
#library .row button,#transport button{color:inherit;background:transparent}
#library .row button:hover,#transport button:hover{background:#ffffff1c}
#library small{opacity:.76;display:block}
#library input[type=text]{min-width:0;flex:1;font:inherit;padding:.52em;border:1px solid #ffffff48;border-radius:3px;background:transparent;color:inherit}
#library footer{margin-top:1.8em;justify-content:space-between}
#transport{position:absolute;bottom:4vh;left:50%;transform:translateX(-50%);width:min(48rem,95vw);pointer-events:auto;background:rgba(13,27,45,.78);padding:.3em .5em;box-sizing:border-box;border-radius:4px;font-variant-numeric:tabular-nums;white-space:nowrap}
#transport input{min-width:0;flex:1;accent-color:#f4f1ea;height:4px;cursor:pointer}
#transport.rest{opacity:0;pointer-events:none}
#transport.rest *{pointer-events:none}
#transport[hidden],#library[hidden],#library form[hidden]{display:none}
@media(max-width:620px){#transport{gap:.1em;font-size:12px}#transport button{padding:.6em .35em}#transport .length{display:none}}
`;
export function menu(game, replay) {
  const { ui, play } = game;
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
  ui.$('title').insertAdjacentHTML('beforeend', '<button id="replays" class="ghost">Replays</button>');
  ui.el.insertAdjacentHTML(
    'beforeend',
    `<div id="library" hidden><section>
    <form hidden><input type="text" maxlength="90" aria-label="Ride name" placeholder="Ride name"><button>Save</button><button type="button" class="ghost" id="watch">Watch</button></form>
    <h2>Your rides</h2><div id="rides"></div><h2>Films</h2><div id="films"></div>
    <p role="status"></p><footer><button class="ghost" id="importRide">Import a file</button><input type="file" hidden accept=".firn"><button id="back">Back</button></footer>
    </section></div>
    <div id="transport" hidden><button id="pause">Pause</button><span id="elapsed"></span>
    <input id="scrub" aria-label="Time" type="range" min="0" step="any"><span class="length"></span>
    <button id="rate" aria-label="Speed">1×</button><button id="angle">View</button><button id="closeReplay">Done</button></div>`,
  );
  const $ = ui.$,
    library = $('library'),
    bar = $('transport'),
    range = $('scrub');
  const form = library.querySelector('form'),
    name = form.querySelector('input'),
    file = library.querySelector('[type=file]');
  const status = library.querySelector('p');
  const { snowDay } = game.terrain,
    { ground } = play;
  if (snowDay.clock) {
    // The marks of earlier riders where he stands, made while the rest is still loading: the title view comes down to him there.
    ground.ahead = new SnowAhead(ground, snowDay.lanes.numbers, snowDay.lifts, undefined, handheld ? 1 : undefined);
    ground.ahead.prepare({ x: play.at.x, z: play.at.z, traffic: snowDay.traffic, until: everyday(snowDay.clock.hour).tracked });
  }
  let previous,
    timer,
    run,
    dragging = false;
  const attempt = fn => async e => {
    e?.preventDefault();
    try {
      await fn(e);
    } catch (error) {
      status.textContent = error.message;
    }
  };
  let fetching = 0; // only the newest wish is made ready: the workers do one place at a time
  /** A ride, with the marks of earlier riders at its first place: worked out while the list still stands there, not while the picture waits for them. */
  const fetched = async load => {
    const id = ++fetching,
      ride = await load(),
      { film, tracks, props } = ride;
    if (id === fetching && ground.ahead && tracks.position) {
      const [x, , z] = sample(tracks, 'position', 0),
        crowd = film ? { until: 1 } : { until: ride.snowDay?.tracked ?? snowDay.state.tracked, traffic: snowDay.traffic };
      if (film || !snowDay.history?.paths.knows(x, z)) await ground.ahead.prepare({ x, z, ...crowd, things: props?.things });
    }
    return ride;
  };
  const choice = new Choice(
    () => ui.mode === 'library' && !library.hidden,
    ride => replay.start(ride),
  );
  let next, resting; // the film on which the pointer rests is made ready before it is clicked
  let built; // the film that comes along, and whatever lies in public/films/own/ (its own index.json, never in git): the folders stand in mountain.json
  const listed = at => fetch(`${at}/index.json`).then(r => (r.ok ? r.json() : [])).then(l => l.map(f => ({ ...f, at }))).catch(() => []); // prettier-ignore
  const refresh = async () => {
    const rows = await listRides();
    built ??= (await Promise.all((mountain.films ?? []).map(listed))).flat();
    rows.push(...built.map(f => ({ ...f, film: true, built: true })));
    for (const film of [false, true]) {
      const list = $(film ? 'films' : 'rides');
      list.replaceChildren();
      for (const row of rows.filter(r => !!r.film === film)) {
        const item = document.createElement('div');
        item.className = 'row';
        const button = document.createElement('button'),
          detail = document.createElement('small');
        button.textContent = row.name;
        detail.textContent = [row.run !== row.name && row.run, new Date(row.date).toLocaleDateString(), clock(row.duration)]
          .filter(Boolean)
          .join('  ·  ');
        button.append(detail);
        const raw = async () => (await fetch(`${row.at}/${row.id}.firn`)).arrayBuffer(),
          load = row.built ? async () => long('read', await raw()) : () => loadRide(row.id);
        if (film) {
          button.onpointerenter = () => {
            clearTimeout(resting);
            resting = setTimeout(() => {
              if (choice.waiting || !choice.open() || next?.row === row) return;
              next = { row, ride: fetched(load) };
              next.ride.catch(() => {}); // the click will say so
            }, REST);
          };
          button.onpointerleave = () => clearTimeout(resting);
        }
        button.onclick = attempt(() => {
          clearTimeout(resting);
          return choice.pick(row.id, () => {
            const { ride } = next?.row === row ? next : {};
            next = null;
            return fetched(ride ? () => ride : load); // what is ready is not made twice
          });
        });
        const download = document.createElement('button');
        download.textContent = 'Export';
        download.onclick = attempt(async () => exportRide(row.built ? await raw() : row.id));
        item.append(button, download);
        list.append(item);
      }
      if (!list.childElementCount) list.textContent = film ? 'Import a film to watch it here.' : 'Saved rides will appear here.';
    }
  };
  const open = attempt(async () => {
    if (['title', 'ride', 'pause'].includes(ui.mode)) previous = ui.mode;
    choice.drop();
    ui.show('library');
    play.paused = true;
    play.keys.clear();
    document.exitPointerLock?.();
    library.hidden = false;
    bar.hidden = true;
    status.textContent = late || (saving ? 'Saving…' : '');
    late = '';
    run = ui.piste(play.at.x, play.at.z)?.name || '';
    form.hidden = !replay.recorder.duration;
    name.value = run || mountain.name;
    await refresh();
  });
  $('replays').onclick = open;
  $('back').onclick = () => {
    choice.drop();
    library.hidden = true;
    ui.show(previous || 'title');
  };
  $('watch').onclick = attempt(() =>
    choice.pick('own', () => fetched(() => ridden(replay.recorder, { name: name.value, run }))),
  );
  let saving, // the ride that is being saved: a second press on Save is not a second ride
    late = ''; // it could not be saved, and he had left the list
  form.onsubmit = attempt(async () => {
    const as = name.value.trim() || run || mountain.name,
      what = as + '\n' + replay.recorder.frames;
    if (saving === what) return;
    saving = what;
    status.textContent = 'Saving…';
    try {
      await saveRidden(replay.recorder, { name: as, run });
    } catch (error) {
      if (library.hidden) late = error.message;
      throw error;
    } finally {
      if (saving === what) saving = null;
    }
    await refresh();
    status.textContent = 'Ride saved.';
  });
  $('importRide').onclick = () => file.click();
  file.onchange = attempt(async () => {
    const selected = file.files[0];
    file.value = '';
    if (selected) {
      await importRide(selected);
      await refresh();
      status.textContent = 'Imported.';
    }
  });
  function reveal() {
    if (bar.hidden) return;
    bar.classList.remove('rest');
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!dragging) bar.classList.add('rest');
    }, 2500);
  }
  addEventListener('pointermove', reveal);
  addEventListener('pointerdown', reveal);
  addEventListener('padmove', reveal); // src/ui/focus.js
  addEventListener('pointerup', () => {
    dragging = false;
    reveal();
  });
  range.onpointerdown = () => (dragging = true);
  range.oninput = () => replay.player.seek(range.valueAsNumber);
  $('pause').onclick = () => {
    const p = replay.player;
    if (p.paused && p.time >= p.ride.duration) p.seek(0);
    p.paused = !p.paused;
  };
  $('rate').onclick = () => {
    const p = replay.player;
    p.speed = p.speed === 0.125 ? 1 : p.speed / 2;
  };
  $('angle').onclick = () => replay.player.toggleView();
  $('closeReplay').onclick = () => replay.stop();
  addEventListener(
    'keydown',
    e => {
      if (ui.page.on) return; // the settings are open
      if (!['library', 'replay'].includes(ui.mode) && (e.code !== 'KeyP' || ui.mode === 'map')) return;
      e.stopImmediatePropagation();
      if (ui.mode === 'library' && e.target === name && e.code !== 'Escape') return;
      if (e.code === 'Enter' && e.target.tagName === 'BUTTON') return;
      const p = replay.player;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        if (!e.repeat) p ? replay.stop() : library.hidden ? open() : $('back').click();
      } else if (p) {
        e.preventDefault();
        reveal();
        if (e.code === 'Space' && !e.repeat) $('pause').click();
        if (e.code === 'KeyV' && !e.repeat) p.toggleView();
        if (e.code === 'ArrowLeft' || e.code === 'ArrowRight')
          p.seek(p.time + (e.code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 / 60 : 5));
      }
    },
    true,
  );
  return {
    open,
    show(p) {
      if (['title', 'ride', 'pause'].includes(ui.mode)) previous = ui.mode;
      library.hidden = true;
      ui.show('replay');
      range.max = p.ride.duration;
      bar.querySelector('.length').textContent = clock(p.ride.duration);
      bar.hidden = false;
      reveal();
      window.dispatchEvent(new Event('open-snow-start'));
    },
    hide() {
      ui.show('library');
      open();
    },
    update(p) {
      if (!dragging) range.value = p.time;
      $('elapsed').textContent = clock(p.time);
      $('pause').textContent = p.paused ? 'Play' : 'Pause';
      $('rate').textContent = p.speed === 1 ? '1×' : '1/' + 1 / p.speed + '×';
      $('angle').textContent = play.first ? 'Follow' : 'First person';
    },
  };
}
