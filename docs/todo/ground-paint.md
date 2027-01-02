# The paint of the ground, cheaper: written or measured, not proven

What the paint is made of stands in docs/SPEED.md. All numbers from a GTX 1070; measure on the M3 Pro first. None of this is in the game.

- **Blocks of the rock written out.** The loop over seven sizes of blocks in `surface` (`src/terrain-view.js`) works out turn, lean and stretch of each size at every dot, and they never change. Written out as seven pieces with these numbers
  put in, the scene at a hard stop took 11.0 % less (1.33 ms); only beyond 900 m, 1.5 %. Before the program was split the same change gave 1.2 %, so much of it hangs on the chip's room for numbers. Forest and slope not measured. The pictures were not
  compared: the turns come out a hair different, and small blocks could shift. Needs `same.mjs` on rock and `dry.mjs`. A table of the same numbers instead was 6 % slower.
- **A sheet of its own for dots that are sure to be snow.** A third sheet before the near one paints only dots the stored maps know as nothing but snow (no wall, road, film, falling line, thin snow or shaped snow), without the code for rock; it clears their
  stencil, and the full sheet paints the rest. It is written and has never been timed or compared. What speaks for it: with the rock taken out of the near program the scene was 15 to 20 % sooner done. That is the most it can win, and only where
  a chip keeps room for code that does not run. Newer chips may win nothing and pay for a third pass.
- **Smoothing.** Ideas only, nothing timed: in `compare` (`src/smooth.js`) read how wrong a neighbour was only if that neighbour does not rest; `frontAt` reads the depth eight times a dot.
