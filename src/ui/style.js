// How the screens look: white words on the mountain itself, heavy names and light numbers, no boxes. Everything comes and goes by sliding a little and fading.
export const css = `
#ui{--snow:#fff;--ink:#0b1a2e;--sun:#ffb35c;--out:cubic-bezier(.16,1,.3,1);position:fixed;inset:0;pointer-events:none;color:var(--snow);font:500 14px/1.45 "Avenir Next",Avenir,system-ui,sans-serif;text-shadow:0 1px 14px rgba(8,20,38,.45),0 0 2px rgba(8,20,38,.25);-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none}
#ui>*{transition:opacity .55s ease,transform .9s var(--out),visibility 0s}
.off{opacity:0!important;pointer-events:none!important}
#ui>.off{visibility:hidden;transition:opacity .4s ease,transform .7s var(--out),visibility 0s .7s}
#ui>#tip.off,#map.off #keys{opacity:0;transition-duration:.15s}
#ui [hidden]{display:none}
#ui .off *{pointer-events:none!important}
#ui button{font:inherit;color:inherit;text-shadow:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer;pointer-events:auto}
#ui button:focus-visible{outline:2px solid var(--sun);outline-offset:6px;border-radius:2px}
kbd{display:inline-block;min-width:1.05em;text-align:center;font:600 11px/1 "Avenir Next",system-ui;color:var(--ink);background:rgba(255,255,255,.92);border-radius:3px;padding:.38em .5em .34em;margin-left:.3em;text-shadow:none;box-shadow:0 1px 8px rgba(8,20,38,.22)}
kbd.pad{display:inline-flex;align-items:center;justify-content:center;height:21px;min-width:21px;box-sizing:border-box;padding:0 .5em;border-radius:6px;vertical-align:middle}
kbd.pad.round{padding:0;border-radius:50%;font-size:12px;font-weight:700}
kbd.pad.drawn{padding:0 2.5px;border-radius:10.5px}
kbd.pad svg{display:block}
/* the focus of a pad: a fine white line round the word, held apart from snow by its own shade */
#ui[data-by=pad] :focus{outline:2px solid rgba(255,255,255,.92);outline-offset:7px;border-radius:4px;box-shadow:0 0 0 9px rgba(10,26,48,.2),0 0 22px 8px rgba(10,26,48,.24)}
#ui[data-by=pad] #glide{opacity:0}
#ui[data-by=pad] input[type=range]:focus{outline-offset:9px}
#ui[data-by=pad] #library .row:focus-within button:last-child{opacity:.8}

/* a little night at the edges, so that white words can be read on snow */
#shade{position:absolute;inset:0;opacity:0;--veil:1}
/* back to the ride the veil keeps its colours until it has faded, or the picture jumps lighter all at once */
#ui[data-mode=ride] #shade{transition:opacity .55s ease,background-image 0s .56s allow-discrete,background-color 0s .56s}
#ui[data-mode=title] #shade,#ui[data-mode=pause] #shade{pointer-events:auto;opacity:var(--veil);background:linear-gradient(to top,rgba(10,26,48,.66),rgba(10,26,48,.3) 24%,rgba(10,26,48,0) 52%),radial-gradient(ellipse 62% 60% at 8% 88%,rgba(10,26,48,.36),rgba(10,26,48,0))}
#ui[data-mode=pause] #shade{background:linear-gradient(to top,rgba(10,26,48,.78),rgba(10,26,48,.34) 34%,rgba(10,26,48,.08))}
#ui[data-mode=map] #shade{opacity:var(--veil);background:linear-gradient(to bottom,rgba(12,34,66,.42),rgba(12,34,66,.16) 22%,rgba(12,34,66,.16) 74%,rgba(12,34,66,.44)),radial-gradient(ellipse at 50% 50%,rgba(12,34,66,0) 42%,rgba(12,34,66,.34))}
#ui[data-mode=library] #shade{opacity:var(--veil);background:rgba(8,21,40,.4)}

/* title and pause: a word, and a row of words */
#title{position:absolute;left:5.2vw;right:5.2vw;bottom:6.4vh;display:flex;flex-wrap:wrap;align-items:baseline;gap:.4em clamp(22px,2.7vw,46px);pointer-events:none}
#title.off{transform:translateY(26px)}
#mast{flex:0 0 100%;margin-bottom:clamp(16px,3.4vh,40px)}
#mast h1{margin:0 0 0 -.055em;font-weight:800;font-size:clamp(54px,8.8vw,146px);line-height:.86;letter-spacing:-.035em;text-transform:uppercase;text-shadow:none;filter:drop-shadow(0 1px 9px rgba(8,20,38,.42))}
#mast h1 b{display:flex;font-weight:inherit;clip-path:inset(-.02em -40px -.02em);padding:.04em 0 .02em}
#mast h1 span{display:inline-block;animation:rise 1.5s var(--out) both;animation-delay:calc(var(--i)*55ms + .25s)}
@keyframes rise{from{transform:translateY(140%)}}
#mast p{margin:.9em 0 0;font-size:clamp(15px,1.25vw,19px);font-weight:400;letter-spacing:.01em;opacity:.94}
#mast p b{font-weight:700;letter-spacing:.09em;text-transform:uppercase;font-size:.86em;margin-right:.7em}
#title.paused #mast h1{font-size:clamp(34px,4.6vw,76px);line-height:.95}
#title.paused #mast p b{text-transform:none;letter-spacing:.02em;font-size:1em}
#title button{position:relative;order:1;font-size:clamp(15px,1.3vw,20px);font-weight:600;letter-spacing:.075em;text-transform:uppercase;padding:.75em 0 .8em;opacity:.7;transition:opacity .3s,transform .6s var(--out)}
#title button:hover,#title button.at{opacity:1}
#title button:active{transform:scale(.97)}
#title #replays{order:2}#title #choose{order:3}#title #weather,#title #hush,#title #leave{order:4}
#title #weather{margin-left:auto}
#title #weather,#title #hush,#title #leave{font-weight:500;font-size:clamp(13px,1vw,15px);letter-spacing:.03em;text-transform:none}
#title:not(.paused) #leave{display:none}
#mast p{transition:opacity .8s}
#glide{position:absolute;left:0;bottom:0;height:2.5px;width:1px;background:var(--snow);transform-origin:0 50%;transition:transform .55s var(--out);border-radius:2px;pointer-events:none}

/* while the mountain loads its own screen is there (src/opening/), with the word in the same place; then the picture comes up behind it and the rest slides in */
#mast.first h1 span{animation:none}
#ui:not(.ready) #mast h1,#ui:not(.ready) #title button,#ui:not(.ready) #mast p,#ui:not(.ready) #glide,#ui:not(.ready) #clock,#ui:not(.ready) #shade{opacity:0;pointer-events:none}
/* The browser makes small programs of its own for words and keys. It paints those of the ride, the dot of a run (src/ui.js) and the line of his legs once here, where the loading screen hides them: at their first showing it stood still for up to 130 ms. */
#ui:not(.ready)>:is(#hud,#where,#tip,#trick){visibility:visible;opacity:.004!important}#ui:not(.ready) #legs{opacity:1}
#ui.ready #title button,#ui.ready #mast p{animation:come 1.2s var(--out) backwards}
#ui.ready #title button{animation-delay:.25s}
@keyframes come{from{opacity:0;transform:translateY(18px)}}

/* the ride: a place, a speed, the sky. Nothing else until it is needed */
#where{position:absolute;left:32px;top:28px;font-weight:700;font-size:19px;letter-spacing:.075em;text-transform:uppercase;display:flex;align-items:center}
#where i{width:9px;height:9px;border-radius:50%;margin-right:.7em;box-shadow:0 0 0 2px rgba(255,255,255,.85)}
#where.new{animation:slip .9s var(--out)}
@keyframes slip{from{opacity:0;transform:translateX(-22px);letter-spacing:.2em}}
#hud{position:absolute;left:32px;bottom:26px;font-variant-numeric:tabular-nums;display:grid;grid-template-columns:auto auto;column-gap:22px;align-items:baseline}
#hud.off,#where.off{transform:translateX(-18px)}
#pace{position:relative;font-weight:500;font-size:13px;letter-spacing:.03em}
#hud b{font-weight:600}
#kmh{font-size:46px;line-height:1;letter-spacing:-.045em;margin-right:.12em}
#alt{font-size:19px;letter-spacing:-.01em}
#trip{grid-column:1/-1;font-size:13px;margin-top:7px;opacity:.85;min-height:1.45em}
#legs{position:absolute;left:0;bottom:-7px;width:100%;height:2px;border-radius:1px;background:#f4f1ea;transform-origin:0 50%;opacity:0;transition:opacity .6s ease,background .3s linear}
#clock{position:absolute;right:28px;top:22px;width:76px;height:76px}
#clock.off{transform:translateX(18px)}
#dial{width:76px;height:76px;display:block;background:radial-gradient(circle,rgba(10,26,48,.34) 40%,rgba(10,26,48,.2) 62%,rgba(10,26,48,0) 72%)}
#time{position:absolute;inset:0;display:grid;place-content:center;font-weight:600;font-size:15px;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
#trick{position:absolute;left:0;right:0;top:21vh;text-align:center;font-weight:800;font-size:clamp(26px,3vw,46px);letter-spacing:.03em;text-transform:uppercase;opacity:0;font-variant-numeric:tabular-nums}
#trick.now{animation:bloom 2.6s var(--out) both}
@keyframes bloom{0%{opacity:0;letter-spacing:.34em;transform:translateY(10px)}16%{opacity:1;letter-spacing:.05em;transform:none}74%{opacity:1;letter-spacing:.03em}100%{opacity:0;letter-spacing:.03em;transform:translateY(-10px)}}

/* what the keys do, at the lower right, one line each */
#tip,#keys{position:absolute;right:30px;bottom:26px;display:grid;justify-items:end;gap:7px;font-weight:600;font-size:13px;letter-spacing:.01em}
#tip span,#keys span{display:flex;align-items:center;white-space:nowrap;animation:tip .7s var(--out) both;animation-delay:calc(var(--i)*35ms)}
#tip kbd:first-of-type,#keys kbd:first-of-type{margin-left:.8em}
#keys{bottom:64px}
@keyframes tip{from{opacity:0;transform:translateX(16px)}}

/* the mountain from above */
#map{position:absolute;inset:0;pointer-events:auto;cursor:none;overflow:hidden;touch-action:none}
#map canvas{position:absolute;inset:0;width:100%;height:100%}
#map.turning{cursor:grabbing}
#head{position:absolute;left:32px;top:28px;pointer-events:none;transition:transform .9s var(--out)}
#ui>#head.off{transform:translateX(-18px)}
#ui #name{display:flex;align-items:center;gap:.6em;font-size:19px;padding:8px 8px 8px 0;margin:-8px 0}
#name i{display:grid;place-content:center;min-width:24px;height:24px;border-radius:50%;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.75),0 1px 12px rgba(8,20,38,.25);background:rgba(10,26,48,.16);transition:background .3s}
#name i svg{display:block;width:17px;height:17px}
#name:hover i{background:rgba(255,255,255,.26)}
#ui[data-by=pad] #name i{box-shadow:none;background:none}
#head strong{display:block;font-weight:700;font-size:19px;letter-spacing:.075em;text-transform:uppercase}
#head span{font-weight:500;opacity:.9}
/* its two quiet words: his old runs, and what the keys do */
#low{position:absolute;left:32px;right:30px;bottom:20px;display:flex;align-items:center}
#ui #low button{font-weight:600;font-size:14px;letter-spacing:.02em;opacity:.82;transition:opacity .3s}
#ui #low button:hover{opacity:1}
#ui #myruns{padding:8px 12px 8px 0}
#ui #ask{margin-left:auto;min-width:30px;height:30px;border-radius:15px;font-weight:700;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.75),0 1px 12px rgba(8,20,38,.25);background:rgba(10,26,48,.16)}
#ui[data-by=pad] #ask{box-shadow:none;background:none}
/* what stands beside it: his old runs (src/ghost/list.js), or the other mountains (src/ui/peaks.js) */
.beside{position:absolute;left:0;top:0;bottom:0;width:min(620px,100vw);box-sizing:border-box;display:flex;flex-direction:column;padding:12vh 110px 7vh 5.2vw;background:linear-gradient(to right,rgba(10,26,48,.9),rgba(10,26,48,.78) 50%,rgba(10,26,48,.4) 78%,rgba(10,26,48,0));pointer-events:auto}
#ui:not([data-mode=map]) .beside{opacity:0;visibility:hidden;transform:translateX(-46px)}
#ui[data-beside] .beside{animation:panel .8s var(--out)}
#others{background:linear-gradient(to right,rgba(10,26,48,.9),rgba(10,26,48,.8) 60%,rgba(10,26,48,.56) 82%,rgba(10,26,48,0))}
#others .pick{flex:1;width:min(100%,430px)}
#others .found{flex:1;min-height:0;margin:0 -12px;padding:12px 12px 34px!important;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:none;-webkit-mask-image:linear-gradient(transparent,#000 12px,#000 calc(100% - 34px),transparent);mask-image:linear-gradient(transparent,#000 12px,#000 calc(100% - 34px),transparent)}
/* a phone on its side: narrower, and as much of the list as there is room for */
@media(max-height:560px){.beside{width:min(400px,56vw);padding:max(16px,env(safe-area-inset-top)) 60px max(10px,env(safe-area-inset-bottom)) max(18px,env(safe-area-inset-left))}#others{width:min(540px,74vw);padding-right:110px}}
/* held upright: from below, the mountain stays above it, until somebody types there */
@media(max-width:760px) and (max-aspect-ratio:1/1){.beside{top:auto;width:100vw;height:58vh;padding:56px max(20px,5.2vw) max(18px,env(safe-area-inset-bottom));background:linear-gradient(rgba(10,26,48,0),rgba(10,26,48,.74) 60px,rgba(10,26,48,.9))}#others{padding-right:max(20px,5.2vw);background:linear-gradient(rgba(10,26,48,0),rgba(10,26,48,.74) 60px,rgba(10,26,48,.9))}#ui[data-beside] .beside{animation-name:sheet}#others:has(input:focus){height:100%}}
@keyframes sheet{from{opacity:0;transform:translateY(46px)}}
#ui[data-beside] :is(#head,#low,#keys){opacity:0;visibility:hidden;pointer-events:none}
#spot{position:absolute;left:0;top:0;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .3s}
#spot.on{opacity:1}
#spot strong{display:flex;align-items:center;font-weight:700;font-size:16px;letter-spacing:.06em;text-transform:uppercase}
#spot i{width:8px;height:8px;border-radius:50%;margin-right:.6em;box-shadow:0 0 0 2px rgba(255,255,255,.85)}
#spot small{display:block;font-size:13px;font-weight:500;opacity:.95;font-variant-numeric:tabular-nums}
#ui[data-fly] #hud,#ui[data-fly] #where,#ui[data-fly] #tip,#ui[data-fly=down] #clock{opacity:0!important}

/* the replays, in the same hand (src/replay/menu.js makes them) */
#ui #library:not([hidden]){background:none;display:block}
#ui #library section{position:absolute;left:0;top:0;bottom:0;width:min(860px,100vw);max-height:none;border-radius:0;padding:7vh max(3vw,min(330px,36vw)) 5vh 5.2vw;background:linear-gradient(to right,rgba(10,26,48,.9),rgba(10,26,48,.78) 45%,rgba(10,26,48,.36) 72%,rgba(10,26,48,0));animation:panel .8s var(--out);scrollbar-width:none}
@keyframes panel{from{opacity:0;transform:translateX(-46px)}}
#ui #library h2{font-weight:800;font-size:30px;letter-spacing:-.01em;text-transform:uppercase;margin:1em 0 .35em}
#ui #library .row{border-top:0;padding:0;gap:1em}
#ui #library .row button{padding:.62em 0;font-weight:600;transition:transform .5s var(--out),opacity .3s}
#ui #library .row button:first-child{font-size:16px}
#ui #library .row button:first-child:hover{background:none;transform:translateX(10px)}
#ui #library .row button:last-child{opacity:0;font-size:13px}
#ui #library .row:hover button:last-child,#ui #library .row button:last-child:focus-visible{opacity:.8;background:none}
#ui #library small{font-weight:500;font-size:12.5px;opacity:.72}
#ui #library form button,#ui #library footer button{font-weight:600;letter-spacing:.04em;padding:.6em .2em}
#ui #library form button:first-of-type{color:var(--ink);background:#fff;text-shadow:none;border-radius:3px;padding:.62em 1.1em}
#ui #library input[type=text]{border:0;border-bottom:2px solid rgba(255,255,255,.55);border-radius:0;font-weight:600;font-size:17px;padding:.4em 0;outline:0;user-select:text;-webkit-user-select:text}
#ui #library input[type=text]:focus{border-color:#fff}
#ui #library button:hover{background:none;opacity:1}
#ui #transport{background:none;width:min(62rem,92vw);bottom:3.4vh;transition:opacity .6s}
#ui #transport button{font-weight:600;padding:.55em .7em}
#ui #transport button:hover{background:none;opacity:.7}
#ui #transport input{accent-color:#fff}

/* the settings: words over the living mountain, dark only where they stand (src/ui/settings.js) */
#ui[data-page] #shade{opacity:0}
#settings{--size:clamp(16px,.62vw + .5vh,28px);position:absolute;inset:0;pointer-events:auto;font-size:var(--size);display:grid;grid-template-columns:max-content minmax(0,31em);column-gap:clamp(28px,5vw,120px);padding:0 5.2vw;background:linear-gradient(to right,rgba(10,26,48,.86),rgba(10,26,48,.76) 42%,rgba(10,26,48,.3) 68%,rgba(10,26,48,0) 88%);animation:panel .8s var(--out)}
#settings.gone{opacity:0;transform:translateX(-30px);pointer-events:none;transition:opacity .35s ease,transform .45s ease}
#ui #settings button:focus-visible,#settings input:focus-visible{outline:2px solid var(--sun);outline-offset:5px;border-radius:3px}
#settings .left{display:flex;flex-direction:column;justify-content:space-between;padding:12vh 0 7vh}
#settings nav{display:flex;flex-direction:column;align-items:flex-start;gap:.35em}
#settings nav button{position:relative;font-weight:800;font-size:1.75em;line-height:1.2;letter-spacing:-.01em;text-transform:uppercase;opacity:.5;transition:opacity .3s,transform .5s var(--out)}
#settings nav button:hover{opacity:.85}
#settings nav button[aria-selected=true]{opacity:1}
#settings .back,#settings .standard{font-weight:600;letter-spacing:.03em;opacity:.8;transition:opacity .3s;align-self:flex-start}
#settings .back:hover,#settings .standard:hover{opacity:1}
#settings .rows{overflow-y:auto;overscroll-behavior:contain;padding:12vh 1.2em 12vh .6em;scroll-padding:12vh 0;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.3) transparent;-webkit-mask-image:linear-gradient(transparent 2vh,#000 11vh,#000 89vh,transparent 98vh);mask-image:linear-gradient(transparent 2vh,#000 11vh,#000 89vh,transparent 98vh)}
#settings .line{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);align-items:center;column-gap:1.6em;min-height:3.1em;padding:.3em 0;animation:come .7s var(--out) backwards;animation-delay:calc(var(--i)*28ms)}
#settings .line.wide{grid-template-columns:minmax(0,1fr)}
#settings .line[hidden]{display:none}
#settings .said{font-weight:600}
#settings .said small{display:block;font-size:.8em;font-weight:500;opacity:.72;line-height:1.35}
#settings .said small:empty{display:none}
#settings .line:not(.wide) .ask{display:flex;align-items:center;justify-content:flex-end;gap:1em}
#settings output{flex:0 0 2.2em;text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
#settings input[type=range]{appearance:none;-webkit-appearance:none;flex:1;min-width:0;height:2em;margin:0;background:none;cursor:pointer;--at:1}
#settings input[type=range]::-webkit-slider-runnable-track{height:3px;border-radius:2px;background:linear-gradient(to right,#fff calc(var(--at)*100%),rgba(255,255,255,.32) calc(var(--at)*100%));box-shadow:0 1px 8px rgba(8,20,38,.3)}
#settings input[type=range]::-moz-range-track{height:3px;border-radius:2px;background:linear-gradient(to right,#fff calc(var(--at)*100%),rgba(255,255,255,.32) calc(var(--at)*100%))}
#settings input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:1.05em;height:1.05em;margin-top:calc(1.5px - .525em);border-radius:50%;background:#fff;box-shadow:0 2px 10px rgba(8,20,38,.45);transition:transform .25s var(--out)}
#settings input[type=range]::-moz-range-thumb{width:1.05em;height:1.05em;border:0;border-radius:50%;background:#fff;box-shadow:0 2px 10px rgba(8,20,38,.45)}
#settings input[type=range]:active::-webkit-slider-thumb{transform:scale(1.2)}
#settings .some{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:.2em 1.3em}
#settings .some label{position:relative;cursor:pointer;padding:.35em 0;font-weight:600}
#settings .some input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
#settings .some span{opacity:.62;padding-bottom:.18em;box-shadow:0 2px 0 transparent;transition:opacity .3s,box-shadow .3s}
#settings .some label:hover span{opacity:.9}
#settings .some :checked+span{opacity:1;box-shadow:0 2px 0 #fff}
#settings .some :focus-visible+span{outline:2px solid var(--sun);outline-offset:5px;border-radius:3px}
#settings .flip{display:flex;align-items:center;gap:.8em;font-weight:600;padding:.35em 0}
#settings .flip i{position:relative;width:2.5em;height:1.36em;border-radius:1em;background:rgba(255,255,255,.26);transition:background .3s}
#settings .flip i:after{content:"";position:absolute;left:.18em;top:.18em;width:1em;height:1em;border-radius:50%;background:#fff;box-shadow:0 1px 6px rgba(8,20,38,.4);transition:transform .45s var(--out),background .3s}
#settings .flip[aria-checked=true] i{background:#fff}
#settings .flip[aria-checked=true] i:after{transform:translateX(1.14em);background:var(--ink)}
#settings .standard{margin-top:1.6em;font-size:.88em;font-weight:500}
#settings .standard.done{opacity:.45}
@media(max-aspect-ratio:1/1){#settings{background:linear-gradient(to right,rgba(10,26,48,.86),rgba(10,26,48,.7) 66%,rgba(10,26,48,.4) 80%,rgba(10,26,48,0))}}
@media(max-width:760px){
#settings{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);padding:0 16px;background:linear-gradient(rgba(10,26,48,.84),rgba(10,26,48,.72))}
#settings .left{flex-direction:row;align-items:center;gap:1.2em;padding:22px 0 8px}
#settings nav{flex-direction:row;gap:1.1em;overflow-x:auto;scrollbar-width:none;padding:8px 6px}
#settings nav button{font-size:1.15em}
#settings .back{align-self:center}
#settings .rows{padding:12px 6px 32px;scroll-padding:30px 0;-webkit-mask-image:linear-gradient(transparent,#000 14px,#000 calc(100% - 30px),transparent);mask-image:linear-gradient(transparent,#000 14px,#000 calc(100% - 30px),transparent)}
#settings .line{column-gap:1em}
#settings .some{gap:.1em 1em}
#ui[data-page] #clock{opacity:0}
}

@media(max-height:560px),(max-width:760px){#mast h1{font-size:min(13vw,19vh)}#keys,#tip{font-size:12px;gap:5px}#title{row-gap:0}}
@media(prefers-reduced-motion:reduce){#ui *,#ui>*{animation-duration:.01s!important;transition-duration:.01s!important}}
`;
