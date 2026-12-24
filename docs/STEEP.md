# What makes riding in Steep feel right

Studied on 24 December 2026 from outside only: what players see and hear, and what people wrote. No game files were opened and nothing of theirs is in this
project. Two people studied it separately (Astra: load meter, camera, sound, crashes. Feel lane: turns, jumps, speed, and a second check of the meter).

**Measured** = read from video frames or sound. **Said** = a developer or player wrote it. **Guess** = our reading of it.

## The load meter

- **Said** by the creative director: one heavy shock or several small ones close together add up. Too much and the body is handed to the ragdoll.
  [Whitelines](https://whitelines.com/snowboard-culture/videos/ubisoft-steep-science-slams.html)
- **Measured**: it is a *reserve*. A thin arc left of the rider, hidden while full. At a hit the white part drops at once (within 1 to 6 frames), the lost
  part stays behind in red and shrinks away over 1.5 to 1.8 s. A small number shows the load in g.
- **Measured** cost of a landing (25 contacts, reading error 5 points): 3.3 g costs 29 % of the reserve, 3.9 g 37 %, 6.6 g 58 %, 6.8 g about 60 %, 10.2 to 10.6 g
  about 90 to 95 %, a tree at 27 g everything. One 4.2 g hit cost 49 %. About 9 % per g. Good landings on a falling slope after 2 to 2.5 s of air cost nothing.
- **Measured** refill: nothing for the first 1 to 4 s, then between 1 % per second (fast, rough riding) and 12 % per second (in the air). In a held deep turn
  it stands still. Two clips: [A](https://www.youtube.com/watch?v=Id_GIkZoCuM&t=37s), [B](https://www.youtube.com/watch?v=W7SqRPrPFig&t=38s).
- **Said** by many players: slowing down, or a short brake right after landing, brings it back fastest. Going straight helps too.
  [1](https://steamcommunity.com/app/460920/discussions/0/154642901286917576/), [2](https://steamcommunity.com/app/460920/discussions/0/154643085270191846/),
  [3](https://www.youtube.com/watch?v=CNQdLM-w65g)
- **Said** in [patch 1.04](https://store.steampowered.com/news/posts/?appids=460920&enddate=1486487636): players did not understand their falls, so the largest
  hits now first make you dizzy, and only the next one throws you. **Measured**: the picture loses all colour within 0.2 s and gets it back over 1 to 20 s.
- **Said**, the complaint that never went away: small bumps after a big drop throw you, the refill is slow, and it is hard to see why. We should do better here.

## Landings

- **Said** and seen everywhere: what counts is how the path meets the slope, not the height. The faster you are, the steeper the landing must be. Board across
  the path costs extra. Letting go of the spin early gives the rider time to line up. Keeping the grab until late does not hurt.
- **Measured**: 3.1 s of air onto a falling slope cost 31 %. 0.7 s onto uneven ground cost about 30 %.
- **Measured**: a bad landing is ridden out with the hips almost on the snow and a hand down, then knees under the body again in 0.5 to 1 s. Motion never stops.

## Jumps

- **Measured** on a very good player whose controller is on screen ([guide](https://www.youtube.com/watch?v=zpVnFgVUa3Y&t=716s), over 50 jumps): the jump is loaded
  for 0.2 s (0.13 to 0.27), released, and the grab button goes down 0.33 s after the release and stays down almost to the snow.
- **Said** ([official lesson](https://www.youtube.com/watch?v=FMfPBliBF5w)): release *before* the top of the bump. Then turn the stick at once for a spin. Holding
  longer jumps higher, up to a point. The game says "good timing" or "late".
- **Said**: the tuck flattens jumps and takes steering away. Let go of it before the lip.

## Turns

- **Measured** ([clip](https://www.youtube.com/watch?v=zpVnFgVUa3Y&t=772s), 60 pictures a second): stick thrown from one side to the other, the body goes from
  nearly lying on the snow, through upright at 0.5 to 0.6 s, to a deep lean on the other side at 0.9 s. A first turn from upright is deep after 0.6 s.
  It answers at once, but it takes its time. That is the weight.
- **Measured**: the picture turns about 0.7 s after the stick (3,459 frames, best match 0.6 to 0.8 s, weak but clear). The rider swings across the
  frame first, the view follows.
- **Said** by racers: start turning early, only turn as much as needed, bumps kill speed, forward on the stick for speed.
- A second stick slides the board sideways and brakes. So carving and sliding are two different things the player chooses.
- The [3DVF interview](https://3dvf.com/redaction/dossier-1326-ubisoft-annecy-retour-sur-le-jeu-steep-html/) says nothing on load or speed, only that leaving a track
  should be a pleasure of its own.
- **Not found**: any number for real speed. There is no speed on screen on the board.

## Camera

- **Measured**: rider about 23 % of the picture height (20 to 30), low behind the back, no steady zoom with speed that could be shown. Speed is told by streaking
  edges, near things rushing by and the ground close to the lens.
- **Measured**: in the air it follows the path and keeps the valley level while the body spins freely. The view tips down so that the landing is in sight.
- **Measured**: edges flash bright for about a quarter of a second at a hit.

## Sound

- **Measured** over eight jumps: the air is only 1.5 dB quieter than the ride before it. A landing brings +7.5 dB overall and **+15 dB below 150 Hz**, peak 0.06 to 0.24 s
  after contact. Not a crack: weight coming back.
- **Measured** in two falls: a loud hit, then the treble drops by 13 dB and more for one to two seconds while the low end stays. Hearing goes dull.
- **Said**: board on snow is the centre, breath and heartbeat grow with danger, music opens up when things go well, long quiet stretches.
  [Ubisoft](https://www.gematsu.com/2016/06/ubisoft-announces-open-world-action-sports-game-steep-ps4-xbox-one-pc)

## Falls

- **Measured**: 3.7 and 4.9 s from hit to standing. Any time on demand: start again, or go back to a point on the track.
- **Said**: they shortened falls that went on too long, because players stopped enjoying them.

## Why it flows, in eight rules we take over

1. The first big mistake is a warning, the second is a fall. The seconds in between are the best part of the game.
2. Shocks add up, calm riding pays back. The rider decides by slowing, floating or going straight.
3. Judge a landing by the path into the slope, and say so to eyes and ears at once.
4. A turn starts in the first frame and arrives after half a second. Lean is deep. The body crosses the picture, the camera follows later.
5. A jump is a quick squeeze of a fifth of a second, let go before the lip. A late press still counts.
6. The body lines itself up for the landing when the player lets go.
7. Low sound is weight. Air keeps its sound, contact brings the bass back.
8. A fall keeps its speed and direction, is short, and you are back at once.

## Where we go our own way

- The meter follows from physics: speed into the slope, taken up over the travel of the legs plus the give of the snow. So powder really is softer.
- Small bumps never throw you, whatever happened before. Only a real hit can.
- No arc beside the rider and no black-and-white picture. Breath, hearing, body, light and one quiet line tell it.
- No points and no words on the screen.
