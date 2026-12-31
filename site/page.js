// The front page as text, out of the words of say.js and the lists beside it. The server puts it into home.html (plugin `front` in vite.config.js), so all of it stands there with the first byte, before any program and without one.
// No page in here: it runs in node (tests/lines.test.js). What moves on it: home.js, search.js, behind.js.
import { code, contact, say } from './say.js';
import { GAME, MAP } from './address.js';
import { far, high, land, LEVELS, SIGN, sign } from './show.js';
const words = say.front,
  safe = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt()};`),
  way = m => `${MAP}?m=${m.id}`,
  GO = sign('<path d="M4 12h15M13 6l6 6-6 6"/>'),
  /** From here on a screen is a tall one and takes the pictures made for it; home.css asks the same. */
  TALL = '(max-aspect-ratio:62/100)';
/** One mountain that can be opened: a picture as large as the page allows, its name on it. A new line in site/ready.json is a new one here. */
export const card = m => `<li><a class="card" href="${way(m)}"><picture><source media="(max-width:760px)" srcset="/maps/${m.id}/tall.webp"><img src="/maps/${m.id}/wide.webp" alt="" width="2560" height="1440" loading="lazy" decoding="async"></picture><span><b>${safe(m.name)}</b><small>${safe(land(m.land))}, ${high(m.top)}, ${far(m.long)}</small></span></a></li>`; // prettier-ignore
const film = (name, more = '') => `<figure class="film" data-film="${name}"${more}><img src="/site/film/${name}.webp" alt="" width="1600" height="900" loading="lazy" decoding="async"></figure>`, // prettier-ignore
  part = ({ title, text }) => `<h2>${title}</h2><p>${text}</p>`,
  letters = (w, k) => `<span>${[...w.toUpperCase()].map((l, i) => `<i style="--i:${k * 9 + i}">${l === ' ' ? '&nbsp;' : l}</i>`).join('')}</span>`;
/** What the head needs: the first picture before anything else, and the sky behind it, which is so small that it lies in the page. `fresh`: nothing below the first screen is fetched yet (home.js). */
export function head(front) {
  const at = `/maps/${front.id}/`, look = v => `--sky:url(${v.sky});--peak:${v.peak}`; // prettier-ignore
  return `<script>document.documentElement.className='fresh'</script><link rel="preload" as="image" fetchpriority="high" href="${at}fronttall.webp" media="${TALL}"><link rel="preload" as="image" fetchpriority="high" href="${at}front.webp" media="not all and ${TALL}"><style>:root{${look(front.wide)}}@media${TALL}{:root{${look(front.tall)}}}</style>`;
}
/** ready: site/ready.json; front: site/front.json; from: whose surveys the mountains are made of. */
export function page({ ready, front, from }) {
  const at = `/maps/${front.id}/`, first = ready.find(m => m.id === front.id) ?? ready[0]; // prettier-ignore
  return `<div id="behind"><div id="heaven" class="frame"></div><h1 aria-label="${say.name}">${say.sign.map(letters).join('')}</h1><picture id="land" class="frame"><source srcset="${at}fronttall.webp" media="${TALL}"><img src="${at}front.webp" alt="" fetchpriority="high" decoding="async"></picture><div id="living"></div><div id="veil"></div></div>
<header id="bar"><a href="#top">${say.name}</a><button type="button" id="seek">${SIGN.find}<span>${say.home.find}</span></button></header>
<main id="top">
<section id="hero"><div class="say"><p class="first">${words.first}</p><p class="under">${words.under}</p></div>
<div id="find"><form role="search" autocomplete="off">${SIGN.find}<input id="q" type="search" enterkeyhint="search" autocapitalize="off" autocorrect="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="list" aria-autocomplete="list" placeholder="${say.home.find}" aria-label="${say.home.find}"><button type="button" id="shut" aria-label="${say.home.close}">${SIGN.shut}</button></form><div id="list" role="listbox" aria-label="${say.home.find}"></div></div></section>
<section id="ready"><h2>${words.ready}</h2><ul>${ready.map(card).join('')}</ul></section>
<section id="map">
<div class="step" id="quick"><div class="say">${part(words.quick)}<ul>${ready.map(m => `<li><a href="${way(m)}" data-id="${m.id}"${m === first ? ' aria-current="true"' : ''}><span>${safe(m.name)}</span></a></li>`).join('')}</ul></div></div>
<div class="step" id="sun"><div class="say">${part(words.sun)}</div><div class="day"><output for="hour"></output><input id="hour" type="range" aria-label="${say.map.hour}"></div></div>
<div class="step" id="runs"><div class="say">${part(words.runs)}<div class="levels">${LEVELS.map(l => `<button type="button" aria-pressed="false" data-level="${l}"><i class="dot ${l}"></i>${say.colour[l]}</button>`).join('')}</div><div class="run" aria-live="polite"></div><a class="onward" href="${way(first)}"><span>${safe(first.name)}</span>${GO}</a></div></div>
</section>
<section id="game">${film('eyes')}<div class="say">${part(words.game)}<a class="go" href="${GAME}">${words.game.go}</a></div><div class="two">${film('carve')}${film('dusk')}</div></section>
<section id="free"><div class="lines" role="presentation"><img src="${at}lines.svg" alt="" width="2000" height="2000" loading="lazy" decoding="async"><b>${safe(front.summit)}</b></div><div class="say">${part(words.free)}
<div class="copy"><code>git clone ${code}</code><button type="button">${words.copy}</button></div><div class="ways"><a class="go" href="${code}">${words.free.code}</a><a class="also" href="${code}#contribute">${words.free.help}</a></div></div></section>
<section id="yours"><div class="say"><h2>${words.yours.title}</h2><p>${words.yours.text} ${words.yours.more}</p><a class="go" href="${safe(contact)}">${words.yours.go}</a></div>
<div class="site" data-id="${first.id}"><div class="top"><i></i><i></i><i></i><b></b></div><div class="page"><div class="menu"><b></b><i></i><i></i><i></i></div><div class="head"><b></b><i></i><i></i></div><div class="place"><picture><source media="(max-width:760px)" srcset="/maps/${first.id}/card.webp"><img src="/maps/${first.id}/wide.webp" alt="" width="2560" height="1440" loading="lazy" decoding="async"></picture></div><div class="foot"><i></i><i></i><i></i></div></div></div>
<div class="copy"><code></code><button type="button">${words.copy}</button></div></section>
</main>
<footer id="end"><p class="last">${words.end}</p><p class="whose"><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>, <a href="https://openskimap.org">OpenSkiMap</a>, ${Object.keys(say.owners).filter(k => from.includes(k)).map(k => say.owners[k].replace('© ', '©&nbsp;')).join(', ')}. <a href="${code}/blob/main/CREDITS.md">${words.credits}</a>, <a href="${code}">${say.home.code}</a></p></footer>`;
}
