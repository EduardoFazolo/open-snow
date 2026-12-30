// The other mountains, beside the one seen from above. Its name in the corner opens them (src/ui.js); whoever chooses one sees that one from above next, at the same hour.
// The list itself is the website's (site/pick.js) and comes when it is asked for.
import { id, mountain } from '../mountain.js';
import { say } from '../../site/say.js';
import { GAME, HOME, MAP } from '../../site/address.js';
export class Peaks {
  on = false; // is the screen there?
  constructor(ui) {
    this.ui = ui;
    this.el = Object.assign(document.createElement('div'), { id: 'others', className: 'beside', hidden: true });
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', say.game.mountains);
    ui.el.append(this.el);
  }
  /** Fetched while he looks at the mountain, so that it is there at once. */
  ready() {
    return (this.file ??= import('../../site/pick.js').catch(() => (this.file = null)));
  }
  /** Where another mountain is seen from above. One that has only the fast map leads to that. */
  way(m) {
    return m.play ? `${GAME}?mountain=${m.id}&map&hour=${this.ui.day.hour.toFixed(2)}` : `${MAP}?m=${m.id}`;
  }
  /** pad: he came with a pad, and goes on with it. */
  async open(pad) {
    const { ui } = this, file = await this.ready(); // prettier-ignore
    if (!file) return void (location.href = HOME);
    if (this.on || ui.mode !== 'map') return;
    this.list ??= new file.Picker({
      here: id,
      name: mountain.name,
      way: m => this.way(m),
      back: () => this.close(),
      go: href => {
        ui.voice?.play('choose');
        location.href = href; // what he rode and shaped is kept when the page goes
      },
    });
    this.on = true;
    ui.runs?.close(true);
    ui.voice?.play('open');
    ui.el.dataset.beside = '';
    this.el.replaceChildren(this.list.el);
    this.el.hidden = false;
    this.list.open(pad);
  }
  /** quiet: the map itself is going, and says so. */
  close(quiet) {
    if (!this.on) return;
    this.on = false;
    if (!quiet) this.ui.voice?.play('back');
    if (this.el.contains(document.activeElement)) document.activeElement.blur(); // or his keys go on writing where nobody sees it
    delete this.ui.el.dataset.beside;
    this.el.hidden = true;
  }
}
